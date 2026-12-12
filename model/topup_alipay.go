package model

import (
	"errors"
	"fmt"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/logger"
	"github.com/QuantumNous/new-api/setting"

	"github.com/shopspring/decimal"
	"gorm.io/gorm"
)

const (
	PaymentMethodAlipay   = "alipay"
	PaymentProviderAlipay = "alipay"
)

// ErrTopUpAmountMismatch means Alipay reported a paid amount different from
// the order. The order stays pending so an admin can look at it.
var ErrTopUpAmountMismatch = errors.New("topup paid amount mismatch")

// TopUpBonus is the extra credit a paid top-up (Alipay, USDT) may add, in quota units
// (1 unit = common.QuotaPerUnit quota, the same unit as a top-up amount).
// Every part is paid only on the user's first successful money top-up; 0 turns
// a part off.
type TopUpBonus struct {
	FirstTopUp float64
	// ReferralInviter goes to the inviter's referral rewards (aff_quota) and
	// ReferralInvitee to the invited user's balance, when the user was invited
	// and the top-up Amount is at least ReferralMinTopUp.
	ReferralInviter  float64
	ReferralInvitee  float64
	ReferralMinTopUp int64
	// When the inviter is an active partner, the invitee gets the highest
	// reached PartnerTiers bonus (if the partner has tiers on) instead of
	// the referral rewards and FirstTopUp, unless PartnerReferral or
	// PartnerFirstTopUp keeps that reward as well.
	PartnerTiers      []setting.PartnerFirstTopUpTier
	PartnerReferral   bool
	PartnerFirstTopUp bool
}

func (b TopUpBonus) enabled() bool {
	return b.FirstTopUp > 0 || b.ReferralInviter > 0 || b.ReferralInvitee > 0 || len(b.PartnerTiers) > 0
}

// forPartnerInvitee is the bonus a partner's invitee gets on the first
// top-up of amount; tiersApply comes from firstTopUpEligibility.
func (b TopUpBonus) forPartnerInvitee(tiersApply bool, amount int64) (rest TopUpBonus, partnerUnits float64) {
	rest = b
	if !b.PartnerFirstTopUp {
		rest.FirstTopUp = 0
	}
	if !b.PartnerReferral {
		rest.ReferralInviter, rest.ReferralInvitee = 0, 0
	}
	if tiersApply {
		partnerUnits = PartnerTierBonus(b.PartnerTiers, amount)
	}
	return rest, partnerUnits
}

// firstTopUpEligibility is who a user's next paid top-up counts as.
type firstTopUpEligibility struct {
	// First: the user has no successful money top-up yet.
	First bool
	// Partner is the active partner who invited the user, nil otherwise.
	Partner *Partner
	// PartnerTiers: the partner first top-up tier bonus applies — invited by
	// an active partner with tiers on, tiers configured, and First.
	PartnerTiers bool
}

// checkFirstTopUpEligibility is the single rule for first top-up bonuses,
// used both by settlePaidTopUp when it pays them and by the wallet when it
// promises the partner tiers, so the two cannot disagree. exceptTopUpId is
// the order being settled (0 when none).
func checkFirstTopUpEligibility(tx *gorm.DB, user *User, exceptTopUpId int, tiers []setting.PartnerFirstTopUpTier) (firstTopUpEligibility, error) {
	var previous int64
	// Balance-paid subscriptions move no money, so they do not use up the
	// first top-up.
	if err := tx.Model(&TopUp{}).
		Where("user_id = ? AND status = ? AND payment_provider <> ? AND id <> ?",
			user.Id, common.TopUpStatusSuccess, PaymentProviderBalance, exceptTopUpId).
		Count(&previous).Error; err != nil {
		return firstTopUpEligibility{}, err
	}
	if previous > 0 {
		return firstTopUpEligibility{}, nil
	}
	partner, err := inviterPartner(tx, user)
	if err != nil {
		return firstTopUpEligibility{}, err
	}
	return firstTopUpEligibility{
		First:        true,
		Partner:      partner,
		PartnerTiers: partner != nil && partner.TierBonusEnabled && len(tiers) > 0,
	}, nil
}

// quotaFromUnits converts a bonus in quota units to stored quota.
func quotaFromUnits(units float64) (int, error) {
	if units <= 0 {
		return 0, nil
	}
	quota, err := common.WalletQuotaFromDecimalStrict(
		decimal.NewFromFloat(units).Mul(decimal.NewFromFloat(common.QuotaPerUnit)),
	)
	if err != nil {
		return 0, ErrInvalidTopUpQuota
	}
	return quota, nil
}

// RechargeAlipay completes an Alipay order. paidAmount is Alipay's
// total_amount in CNY.
func RechargeAlipay(tradeNo string, paidAmount string, bonus TopUpBonus, callerIp string) (alreadyDone bool, err error) {
	paid, err := decimal.NewFromString(paidAmount)
	if err != nil {
		return false, ErrTopUpAmountMismatch
	}
	return settlePaidTopUp(tradeNo, paidTopUp{Provider: PaymentProviderAlipay, ProviderName: "支付宝", Paid: paid}, bonus, callerIp)
}

// paidTopUp is a gateway's confirmed payment for one of our orders.
type paidTopUp struct {
	Provider string
	// ProviderName names the gateway in the user's top-up log.
	ProviderName string
	// Paid is the CNY amount the gateway confirmed; it must equal the
	// order's Money to the fen.
	Paid decimal.Decimal
	// BeforeCredit, when set, runs inside the transaction once the order is
	// known to be pending and paid in full, so a gateway can store its own
	// details with the same commit (or refuse the payment).
	BeforeCredit func(tx *gorm.DB, topUp *TopUp) error
}

// settlePaidTopUp completes a money top-up of any provider that pays the
// first top-up, referral and partner bonuses: row lock, status and amount
// check and quota credit in one transaction, so duplicate notifications and
// active queries credit at most once, bonuses included.
func settlePaidTopUp(tradeNo string, payment paidTopUp, bonus TopUpBonus, callerIp string) (alreadyDone bool, err error) {
	if tradeNo == "" {
		return false, errors.New("payment order number not provided")
	}

	refCol := "`trade_no`"
	if common.UsingMainDatabase(common.DatabaseTypePostgreSQL) {
		refCol = `"trade_no"`
	}

	var quotaToAdd, bonusQuota, partnerQuota int
	var referral referralReward
	topUp := &TopUp{}
	err = DB.Transaction(func(tx *gorm.DB) error {
		if err := lockForUpdate(tx).Where(refCol+" = ?", tradeNo).First(topUp).Error; err != nil {
			return ErrTopUpNotFound
		}
		if topUp.PaymentProvider != payment.Provider {
			return ErrPaymentMethodMismatch
		}
		if topUp.Status == common.TopUpStatusSuccess {
			alreadyDone = true
			return nil
		}
		if topUp.Status != common.TopUpStatusPending {
			return ErrTopUpStatusInvalid
		}
		if !payment.Paid.Round(2).Equal(decimal.NewFromFloat(topUp.Money).Round(2)) {
			return ErrTopUpAmountMismatch
		}
		if payment.BeforeCredit != nil {
			if err := payment.BeforeCredit(tx, topUp); err != nil {
				return err
			}
		}

		credit := decimal.NewFromInt(topUp.Amount)
		if bonus.enabled() {
			// Locking the user first makes two first orders settling at the
			// same time take turns, so only one of them sees no earlier top-up.
			var user User
			if err := lockForUpdate(tx).Select("id", "inviter_id").Where("id = ?", topUp.UserId).First(&user).Error; err != nil {
				return err
			}
			eligibility, err := checkFirstTopUpEligibility(tx, &user, topUp.Id, bonus.PartnerTiers)
			if err != nil {
				return err
			}
			if eligibility.First {
				firstBonus := bonus
				if eligibility.Partner != nil {
					var partnerUnits float64
					firstBonus, partnerUnits = bonus.forPartnerInvitee(eligibility.PartnerTiers, topUp.Amount)
					if partnerQuota, err = quotaFromUnits(partnerUnits); err != nil {
						return err
					}
				}
				if bonusQuota, err = quotaFromUnits(firstBonus.FirstTopUp); err != nil {
					return err
				}
				if referral, err = applyReferralBonus(tx, &user, topUp.Amount, firstBonus); err != nil {
					return err
				}
			}
		}

		var quotaErr error
		quotaToAdd, quotaErr = common.WalletQuotaFromDecimalStrict(
			credit.Mul(decimal.NewFromFloat(common.QuotaPerUnit)),
		)
		if quotaErr != nil || quotaToAdd <= 0 {
			return ErrInvalidTopUpQuota
		}
		topUp.BonusQuota = bonusQuota + referral.InviteeQuota + partnerQuota
		quotaToAdd += topUp.BonusQuota
		topUp.CompleteTime = common.GetTimestamp()
		topUp.Status = common.TopUpStatusSuccess
		if err := tx.Save(topUp).Error; err != nil {
			return err
		}
		return creditTopUpQuota(tx, topUp.UserId, quotaToAdd, nil)
	})
	if err != nil {
		if !errors.Is(err, ErrTopUpNotFound) && !errors.Is(err, ErrPaymentMethodMismatch) &&
			!errors.Is(err, ErrTopUpStatusInvalid) && !errors.Is(err, ErrTopUpAmountMismatch) {
			common.SysError(common.LogText("%s topup failed: %s", payment.Provider, err.Error()))
		}
		return false, err
	}
	if alreadyDone {
		return true, nil
	}
	syncCreditUserQuotaCache(topUp.UserId, quotaToAdd, common.LogText("%s topup", payment.Provider))

	common.SysLog(common.LogText("Paid top-up succeeded provider=%s trade_no=%s user_id=%d quota_to_add=%d bonus_quota=%d referral_invitee_quota=%d inviter_id=%d referral_inviter_quota=%d partner_bonus_quota=%d money=%.2f", payment.Provider, topUp.TradeNo, topUp.UserId, quotaToAdd, bonusQuota, referral.InviteeQuota, referral.InviterId, referral.InviterQuota, partnerQuota, topUp.Money))
	params := map[string]any{"provider": payment.ProviderName, "quota": logger.FormatQuota(quotaToAdd), "bonus": logger.FormatQuota(bonusQuota), "referral": logger.FormatQuota(referral.InviteeQuota), "partner": logger.FormatQuota(partnerQuota), "extra": logger.FormatQuota(bonusQuota + referral.InviteeQuota), "amount": fmt.Sprintf("¥%.2f", topUp.Money)}
	var message *common.Message
	switch {
	case partnerQuota > 0 && bonusQuota+referral.InviteeQuota > 0:
		message = common.NewMessage("{{provider}} top-up succeeded, amount added: {{quota}} including partner first top-up bonus {{partner}} and other bonuses {{extra}}, payment amount: {{amount}}", params).WithLogText("{{provider}}充值成功，到账 {{quota}}（含合作方首充福利 {{partner}}、其他赠送 {{extra}}），支付金额 {{amount}}")
	case partnerQuota > 0:
		message = common.NewMessage("{{provider}} top-up succeeded, amount added: {{quota}} including partner first top-up bonus {{partner}}, payment amount: {{amount}}", params).WithLogText("{{provider}}充值成功，到账 {{quota}}（含合作方首充福利 {{partner}}），支付金额 {{amount}}")
	case bonusQuota > 0 && referral.InviteeQuota > 0:
		message = common.NewMessage("{{provider}} top-up succeeded, amount added: {{quota}} including first top-up bonus {{bonus}} and referral bonus {{referral}}, payment amount: {{amount}}", params).WithLogText("{{provider}}充值成功，到账 {{quota}}（含首充赠送 {{bonus}}、邀请奖励 {{referral}}），支付金额 {{amount}}")
	case bonusQuota > 0:
		message = common.NewMessage("{{provider}} top-up succeeded, amount added: {{quota}} including first top-up bonus {{bonus}}, payment amount: {{amount}}", params).WithLogText("{{provider}}充值成功，到账 {{quota}}（含首充赠送 {{bonus}}），支付金额 {{amount}}")
	case referral.InviteeQuota > 0:
		message = common.NewMessage("{{provider}} top-up succeeded, amount added: {{quota}} including referral bonus {{referral}}, payment amount: {{amount}}", params).WithLogText("{{provider}}充值成功，到账 {{quota}}（含邀请奖励 {{referral}}），支付金额 {{amount}}")
	default:
		message = common.NewMessage("{{provider}} top-up succeeded, amount added: {{quota}}, payment amount: {{amount}}", params).WithLogText("{{provider}}充值成功，到账 {{quota}}，支付金额 {{amount}}")
	}
	RecordTopupLog(topUp.UserId, message, callerIp, topUp.PaymentMethod, payment.Provider)
	if referral.InviterQuota > 0 {
		RecordLog(referral.InviterId, LogTypeSystem, common.NewMessage("Bonus for an invited user's first top-up {{quota}}", map[string]any{"quota": logger.FormatQuota(referral.InviterQuota)}).
			WithLogText("邀请的用户完成首次充值，获得邀请奖励 {{quota}}"))
	}
	return false, nil
}

type referralReward struct {
	InviterId    int
	InviteeQuota int
	InviterQuota int
}

// applyReferralBonus works out the referral rewards for a first top-up of
// amount by user and credits the inviter's share to their referral rewards
// inside tx. The invitee's share is left for the caller to add to the top-up
// credit.
func applyReferralBonus(tx *gorm.DB, user *User, amount int64, bonus TopUpBonus) (referralReward, error) {
	if bonus.ReferralInviter <= 0 && bonus.ReferralInvitee <= 0 {
		return referralReward{}, nil
	}
	if user.InviterId == 0 || user.InviterId == user.Id || amount < bonus.ReferralMinTopUp {
		return referralReward{}, nil
	}
	var inviter User
	if err := tx.Select("id").Where("id = ?", user.InviterId).First(&inviter).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return referralReward{}, nil
		}
		return referralReward{}, err
	}
	inviteeQuota, err := quotaFromUnits(bonus.ReferralInvitee)
	if err != nil {
		return referralReward{}, err
	}
	inviterQuota, err := quotaFromUnits(bonus.ReferralInviter)
	if err != nil {
		return referralReward{}, err
	}
	if inviterQuota > 0 {
		if err := tx.Model(&User{}).Where("id = ?", inviter.Id).Updates(map[string]any{
			"aff_quota":   gorm.Expr("aff_quota + ?", inviterQuota),
			"aff_history": gorm.Expr("aff_history + ?", inviterQuota),
		}).Error; err != nil {
			return referralReward{}, err
		}
	}
	return referralReward{InviterId: inviter.Id, InviteeQuota: inviteeQuota, InviterQuota: inviterQuota}, nil
}

// inviterPartner returns the user's inviter when that inviter is an active
// partner, read inside the top-up transaction.
func inviterPartner(tx *gorm.DB, user *User) (*Partner, error) {
	if user.InviterId == 0 || user.InviterId == user.Id {
		return nil, nil
	}
	partner, err := activePartner(tx, user.InviterId)
	if errors.Is(err, ErrPartnerNotFound) {
		return nil, nil
	}
	return partner, err
}

// PartnerFirstTopUpOffer is the partner tier bonus a user will get on their
// next paid top-up. PartnerName is the partner's public name or, when unset,
// invite code; nothing else about the partner is exposed.
type PartnerFirstTopUpOffer struct {
	PartnerName string                          `json:"partner_name"`
	Tiers       []setting.PartnerFirstTopUpTier `json:"tiers"`
}

// GetPartnerFirstTopUpOffer returns the offer settlePaidTopUp would honour on
// the user's next paid top-up, or nil when the user does not qualify.
func GetPartnerFirstTopUpOffer(userId int, tiers []setting.PartnerFirstTopUpTier) (*PartnerFirstTopUpOffer, error) {
	var user User
	if err := DB.Select("id", "inviter_id").Where("id = ?", userId).First(&user).Error; err != nil {
		return nil, err
	}
	eligibility, err := checkFirstTopUpEligibility(DB, &user, 0, tiers)
	if err != nil || !eligibility.PartnerTiers {
		return nil, err
	}
	name, err := eligibility.Partner.inviteeFacingName(DB)
	if err != nil {
		return nil, err
	}
	return &PartnerFirstTopUpOffer{PartnerName: name, Tiers: tiers}, nil
}

// inviteeFacingName is how invitees see the partner: PublicName, else the
// partner's invite code. Never the username, email or display_name.
func (p *Partner) inviteeFacingName(db *gorm.DB) (string, error) {
	if p.PublicName != "" {
		return p.PublicName, nil
	}
	var partnerUser User
	if err := db.Unscoped().Select("id", "aff_code").Where("id = ?", p.UserId).First(&partnerUser).Error; err != nil {
		return "", err
	}
	return partnerUser.AffCode, nil
}

// Order states as the wallet's payment-return notice reads them.
const (
	TopUpResultSuccess  = "success"
	TopUpResultPending  = "pending"
	TopUpResultFailed   = "failed"
	TopUpResultNotFound = "not_found"
)

// TopUpResult is one of the user's own orders as the payment-return notice
// shows it. Amount is in quota units, BonusQuota in stored quota.
// PartnerName is set when the bonus came with a partner's first top-up offer.
type TopUpResult struct {
	TradeNo     string  `json:"trade_no"`
	Status      string  `json:"status"`
	Amount      int64   `json:"amount"`
	Money       float64 `json:"money"`
	BonusQuota  int     `json:"bonus_quota"`
	PartnerName string  `json:"partner_name,omitempty"`
}

// GetSelfTopUpResult looks an order up by trade number among the user's own
// orders only; another user's order reads as not found.
func GetSelfTopUpResult(userId int, tradeNo string) (*TopUpResult, error) {
	refCol := "`trade_no`"
	if common.UsingMainDatabase(common.DatabaseTypePostgreSQL) {
		refCol = `"trade_no"`
	}
	result := &TopUpResult{TradeNo: tradeNo, Status: TopUpResultNotFound}
	if userId <= 0 || tradeNo == "" {
		return result, nil
	}
	var topUp TopUp
	err := DB.Where(refCol+" = ? AND user_id = ?", tradeNo, userId).First(&topUp).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return result, nil
	}
	if err != nil {
		return nil, err
	}
	result.Amount, result.Money = topUp.Amount, topUp.Money
	switch topUp.Status {
	case common.TopUpStatusSuccess:
		result.Status = TopUpResultSuccess
	case common.TopUpStatusPending:
		result.Status = TopUpResultPending
		return result, nil
	default:
		result.Status = TopUpResultFailed
		return result, nil
	}
	result.BonusQuota = topUp.BonusQuota
	if topUp.BonusQuota <= 0 {
		return result, nil
	}
	var user User
	if err := DB.Select("id", "inviter_id").Where("id = ?", userId).First(&user).Error; err != nil {
		return nil, err
	}
	partner, err := inviterPartner(DB, &user)
	if err != nil || partner == nil || !partner.TierBonusEnabled {
		return result, err
	}
	if result.PartnerName, err = partner.inviteeFacingName(DB); err != nil {
		return nil, err
	}
	return result, nil
}

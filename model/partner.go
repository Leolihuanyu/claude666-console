package model

import (
	"errors"
	"regexp"
	"sort"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting"

	"github.com/shopspring/decimal"
	"gorm.io/gorm"
)

// Claude服务站 partner program (博主分成): an admin marks a user as a
// partner; users who sign up through the partner's link (users.inviter_id)
// earn the partner a share of what they pay during their first months.

const (
	DefaultPartnerCommissionRate   = 8.0
	DefaultPartnerCommissionMonths = 6

	PartnerSettlementUnpaid = "unpaid"
	PartnerSettlementPaid   = "paid"
)

// PartnerZone fixes the natural month of a payment to China time, where the
// partners are paid. A fixed offset avoids depending on tzdata in the image.
var PartnerZone = time.FixedZone("UTC+8", 8*3600)

// partnerCommissionProviders are the providers whose top_ups.money is the CNY
// the user actually paid. Balance-paid orders move no money, and Stripe-like
// providers record other currencies, so they never earn a commission.
var partnerCommissionProviders = []string{PaymentProviderAlipay, PaymentProviderEpay, PaymentProviderUsdt}

// Partner is keyed by the partner's user id. CommissionRate is a percentage of
// the CNY paid; CommissionMonths counts from each invitee's registration.
type Partner struct {
	UserId           int     `json:"user_id" gorm:"primaryKey;autoIncrement:false"`
	CommissionRate   float64 `json:"commission_rate"`
	CommissionMonths int     `json:"commission_months"`
	TierBonusEnabled bool    `json:"tier_bonus_enabled"`
	Enabled          bool    `json:"enabled"`
	// PublicName is the name invitees see on the first top-up offer ("<name>
	// 专属首充福利"); empty falls back to the partner's invite code. It is
	// the only partner detail shown to invitees, never the username, email
	// or display_name.
	PublicName string `json:"public_name" gorm:"type:varchar(32);default:''"`
	CreatedAt  int64  `json:"created_at" gorm:"autoCreateTime"`
	UpdatedAt  int64  `json:"updated_at" gorm:"autoUpdateTime"`
}

// PartnerPublicNameMaxLength counts characters, not bytes.
const PartnerPublicNameMaxLength = 32

// PartnerSettlement holds what an admin records for one partner month:
// Adjustment (CNY, negative for refunds and chargebacks) is added to the
// month's commission base, and PaidBase / PaidCommission freeze the amounts
// once the month is paid, so a later rate change cannot rewrite a payout.
type PartnerSettlement struct {
	Id             int     `json:"id"`
	PartnerUserId  int     `json:"partner_user_id" gorm:"uniqueIndex:idx_partner_settlement_month"`
	Month          string  `json:"month" gorm:"type:varchar(7);uniqueIndex:idx_partner_settlement_month"`
	Adjustment     float64 `json:"adjustment"`
	Remark         string  `json:"remark" gorm:"type:varchar(255)"`
	Status         string  `json:"status" gorm:"type:varchar(16)"`
	PaidAt         int64   `json:"paid_at"`
	PaidBase       float64 `json:"paid_base"`
	PaidCommission float64 `json:"paid_commission"`
	CreatedAt      int64   `json:"created_at" gorm:"autoCreateTime"`
	UpdatedAt      int64   `json:"updated_at" gorm:"autoUpdateTime"`
}

var (
	ErrPartnerNotFound       = common.NewMessage("Partner not found")
	ErrPartnerUserNotFound   = common.NewMessage("User not found")
	ErrPartnerInvalidRate    = common.NewMessage("Commission rate must be between 0 and 100")
	ErrPartnerInvalidMonths  = common.NewMessage("Commission months must be between 1 and 120")
	ErrAffCodeInvalid        = common.NewMessage("Invite code must be 3 to 32 letters, digits, underscores or hyphens")
	ErrAffCodeTaken          = common.NewMessage("Invite code is already in use")
	ErrSettlementMonthFormat = common.NewMessage("Month must look like 2026-01")
	ErrSettlementMonthOpen   = common.NewMessage("Only a month that has ended can be paid")
	ErrSettlementPaid        = common.NewMessage("This month is already paid; mark it unpaid first")
	ErrSettlementRemarkLong  = common.NewMessage("Remark is too long")
	ErrPartnerPublicNameLong = common.NewMessage("Display name must be at most 32 characters")
)

// GetActivePartner returns the user's partner record when it is enabled.
func GetActivePartner(userId int) (*Partner, error) {
	return activePartner(DB, userId)
}

func activePartner(db *gorm.DB, userId int) (*Partner, error) {
	if userId <= 0 {
		return nil, ErrPartnerNotFound
	}
	var partner Partner
	err := db.Where("user_id = ? AND enabled = ?", userId, true).First(&partner).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, ErrPartnerNotFound
	}
	if err != nil {
		return nil, err
	}
	return &partner, nil
}

// IsActivePartner reports whether the user may see the partner center.
func IsActivePartner(userId int) bool {
	partner, err := GetActivePartner(userId)
	return err == nil && partner != nil
}

// SavePartner creates or updates the partner record of an existing user.
func SavePartner(input Partner) (*Partner, error) {
	if !(input.CommissionRate >= 0 && input.CommissionRate <= 100) {
		return nil, ErrPartnerInvalidRate
	}
	if input.CommissionMonths < 1 || input.CommissionMonths > 120 {
		return nil, ErrPartnerInvalidMonths
	}
	input.PublicName = strings.TrimSpace(input.PublicName)
	if utf8.RuneCountInString(input.PublicName) > PartnerPublicNameMaxLength {
		return nil, ErrPartnerPublicNameLong
	}
	var saved Partner
	err := DB.Transaction(func(tx *gorm.DB) error {
		var user User
		if err := tx.Select("id").Where("id = ?", input.UserId).First(&user).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return ErrPartnerUserNotFound
			}
			return err
		}
		var existing Partner
		err := lockForUpdate(tx).Where("user_id = ?", input.UserId).First(&existing).Error
		switch {
		case errors.Is(err, gorm.ErrRecordNotFound):
			saved = input
			return tx.Create(&saved).Error
		case err != nil:
			return err
		}
		if err := tx.Model(&existing).Select("commission_rate", "commission_months", "tier_bonus_enabled", "enabled", "public_name").Updates(&Partner{
			CommissionRate:   input.CommissionRate,
			CommissionMonths: input.CommissionMonths,
			TierBonusEnabled: input.TierBonusEnabled,
			Enabled:          input.Enabled,
			PublicName:       input.PublicName,
		}).Error; err != nil {
			return err
		}
		return tx.Where("user_id = ?", input.UserId).First(&saved).Error
	})
	if err != nil {
		return nil, err
	}
	return &saved, nil
}

var affCodePattern = regexp.MustCompile(`^[a-z0-9_-]{3,32}$`)

// NormalizeAffCode validates a custom invite code. Codes are
// case-insensitive: they are stored in lower case, and GetUserIdByAffCode
// also tries the lower-case form, so ?aff=XiaoMing reaches xiaoming.
func NormalizeAffCode(code string) (string, error) {
	normalized := strings.ToLower(strings.TrimSpace(code))
	if !affCodePattern.MatchString(normalized) {
		return "", ErrAffCodeInvalid
	}
	return normalized, nil
}

// SetPartnerAffCode replaces a partner's invite code. The old code stops
// working at once; users already invited keep their inviter_id.
func SetPartnerAffCode(userId int, code string) (string, error) {
	normalized, err := NormalizeAffCode(code)
	if err != nil {
		return "", err
	}
	err = DB.Transaction(func(tx *gorm.DB) error {
		var partner Partner
		if err := tx.Where("user_id = ?", userId).First(&partner).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return ErrPartnerNotFound
			}
			return err
		}
		// Compared in lower case on every database (MySQL's collation already
		// ignores case, PostgreSQL and SQLite do not), and deleted users
		// included, because the unique index covers them too.
		var taken int64
		if err := tx.Unscoped().Model(&User{}).
			Where("LOWER(aff_code) = ? AND id <> ?", normalized, userId).
			Count(&taken).Error; err != nil {
			return err
		}
		if taken > 0 {
			return ErrAffCodeTaken
		}
		return tx.Model(&User{}).Where("id = ?", userId).Update("aff_code", normalized).Error
	})
	if err != nil {
		return "", err
	}
	return normalized, nil
}

// PartnerTierBonus returns the bonus units of the highest tier amount reaches.
func PartnerTierBonus(tiers []setting.PartnerFirstTopUpTier, amount int64) float64 {
	bonus := 0.0
	for _, tier := range tiers {
		if amount >= tier.MinAmount {
			bonus = tier.Bonus
		}
	}
	return bonus
}

// MaskInviteeName keeps the first two characters of a username, so a
// partner can tell invitees apart without learning who they are.
func MaskInviteeName(name string) string {
	runes := []rune(strings.TrimSpace(name))
	switch {
	case len(runes) == 0:
		return "***"
	case len(runes) <= 2:
		return string(runes[:1]) + "***"
	default:
		return string(runes[:2]) + "***"
	}
}

// PartnerMonthOf returns the settlement month ("2006-01") of a Unix time.
func PartnerMonthOf(ts int64) string {
	return time.Unix(ts, 0).In(PartnerZone).Format("2006-01")
}

// PartnerWindowEnd is the first second after an invitee's commission window.
func PartnerWindowEnd(registeredAt int64, months int) int64 {
	return time.Unix(registeredAt, 0).In(PartnerZone).AddDate(0, months, 0).Unix()
}

func parsePartnerMonth(month string) (time.Time, error) {
	start, err := time.ParseInLocation("2006-01", month, PartnerZone)
	if err != nil || start.Format("2006-01") != month {
		return time.Time{}, ErrSettlementMonthFormat
	}
	return start, nil
}

// PartnerTopUpRow is one invitee payment as the partner sees it; it carries
// no user id, email or full username.
type PartnerTopUpRow struct {
	CompleteTime   int64   `json:"complete_time"`
	Month          string  `json:"month"`
	MaskedUsername string  `json:"masked_username"`
	Money          float64 `json:"money"`
	Commission     float64 `json:"commission"`
	InWindow       bool    `json:"in_window"`
}

type PartnerMonth struct {
	Month      string  `json:"month"`
	Base       float64 `json:"base"`
	Adjustment float64 `json:"adjustment"`
	Commission float64 `json:"commission"`
	Status     string  `json:"status"`
	PaidAt     int64   `json:"paid_at"`
	Remark     string  `json:"remark"`
}

type PartnerSummary struct {
	InviteeCount    int64   `json:"invitee_count"`
	PayingCount     int     `json:"paying_count"`
	MonthRecharge   float64 `json:"month_recharge"`
	TotalRecharge   float64 `json:"total_recharge"`
	MonthCommission float64 `json:"month_commission"`
	TotalCommission float64 `json:"total_commission"`
	PaidAmount      float64 `json:"paid_amount"`
	UnpaidAmount    float64 `json:"unpaid_amount"`
}

type PartnerReport struct {
	Partner Partner           `json:"partner"`
	AffCode string            `json:"aff_code"`
	Summary PartnerSummary    `json:"summary"`
	Months  []PartnerMonth    `json:"months"`
	TopUps  []PartnerTopUpRow `json:"topups"`
}

type partnerInvitee struct {
	Id        int
	Username  string
	CreatedAt int64
}

func roundCNY(value decimal.Decimal) float64 {
	return value.Round(2).InexactFloat64()
}

// GetPartnerReport builds the partner center for userId as of now. It reads
// top_ups directly, so every completed payment counts whichever path
// credited it.
func GetPartnerReport(userId int, now time.Time) (*PartnerReport, error) {
	var partner Partner
	if err := DB.Where("user_id = ?", userId).First(&partner).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrPartnerNotFound
		}
		return nil, err
	}
	var owner User
	if err := DB.Unscoped().Select("id", "aff_code").Where("id = ?", userId).First(&owner).Error; err != nil {
		return nil, err
	}

	var invitees []partnerInvitee
	// Deleted invitees still paid, so their payments keep counting.
	if err := DB.Unscoped().Model(&User{}).Select("id", "username", "created_at").
		Where("inviter_id = ? AND id <> ?", userId, userId).Find(&invitees).Error; err != nil {
		return nil, err
	}
	inviteeById := make(map[int]partnerInvitee, len(invitees))
	for _, invitee := range invitees {
		inviteeById[invitee.Id] = invitee
	}

	var topUps []TopUp
	if len(invitees) > 0 {
		if err := DB.Select("user_id", "money", "complete_time").
			Where("user_id IN (?) AND status = ? AND payment_provider IN ? AND money > 0",
				DB.Unscoped().Model(&User{}).Select("id").Where("inviter_id = ? AND id <> ?", userId, userId),
				common.TopUpStatusSuccess, partnerCommissionProviders).
			Find(&topUps).Error; err != nil {
			return nil, err
		}
	}

	var settlements []PartnerSettlement
	if err := DB.Where("partner_user_id = ?", userId).Find(&settlements).Error; err != nil {
		return nil, err
	}

	report := buildPartnerReport(partner, inviteeById, topUps, settlements, now)
	report.AffCode = owner.AffCode
	return report, nil
}

// buildPartnerReport does the arithmetic of GetPartnerReport. Each payment's
// commission is rounded to the fen first and a month is the sum of its rows
// plus the rounded share of its adjustment, so the rows add up to the month.
func buildPartnerReport(partner Partner, invitees map[int]partnerInvitee, topUps []TopUp, settlements []PartnerSettlement, now time.Time) *PartnerReport {
	rate := decimal.NewFromFloat(partner.CommissionRate).Div(decimal.NewFromInt(100))
	currentMonth := now.In(PartnerZone).Format("2006-01")

	type monthTotals struct {
		base       decimal.Decimal
		commission decimal.Decimal
	}
	months := map[string]*monthTotals{}
	monthOf := func(month string) *monthTotals {
		totals, ok := months[month]
		if !ok {
			totals = &monthTotals{base: decimal.Zero, commission: decimal.Zero}
			months[month] = totals
		}
		return totals
	}

	summary := PartnerSummary{InviteeCount: int64(len(invitees))}
	totalRecharge, monthRecharge := decimal.Zero, decimal.Zero
	paying := map[int]bool{}
	rows := make([]PartnerTopUpRow, 0, len(topUps))
	for _, topUp := range topUps {
		invitee, ok := invitees[topUp.UserId]
		if !ok {
			continue
		}
		money := decimal.NewFromFloat(topUp.Money).Round(2)
		month := PartnerMonthOf(topUp.CompleteTime)
		inWindow := invitee.CreatedAt > 0 && topUp.CompleteTime >= invitee.CreatedAt &&
			topUp.CompleteTime < PartnerWindowEnd(invitee.CreatedAt, partner.CommissionMonths)
		commission := decimal.Zero
		if inWindow {
			commission = money.Mul(rate).Round(2)
			totals := monthOf(month)
			totals.base = totals.base.Add(money)
			totals.commission = totals.commission.Add(commission)
		}
		paying[topUp.UserId] = true
		totalRecharge = totalRecharge.Add(money)
		if month == currentMonth {
			monthRecharge = monthRecharge.Add(money)
		}
		rows = append(rows, PartnerTopUpRow{
			CompleteTime:   topUp.CompleteTime,
			Month:          month,
			MaskedUsername: MaskInviteeName(invitee.Username),
			Money:          roundCNY(money),
			Commission:     roundCNY(commission),
			InWindow:       inWindow,
		})
	}
	sort.SliceStable(rows, func(i, j int) bool { return rows[i].CompleteTime > rows[j].CompleteTime })

	settlementByMonth := make(map[string]PartnerSettlement, len(settlements))
	for _, settlement := range settlements {
		settlementByMonth[settlement.Month] = settlement
		monthOf(settlement.Month)
	}

	monthList := make([]PartnerMonth, 0, len(months))
	totalCommission, paid, unpaid, monthCommission := decimal.Zero, decimal.Zero, decimal.Zero, decimal.Zero
	for month, totals := range months {
		settlement := settlementByMonth[month]
		adjustment := decimal.NewFromFloat(settlement.Adjustment).Round(2)
		entry := PartnerMonth{
			Month:      month,
			Base:       roundCNY(totals.base),
			Adjustment: roundCNY(adjustment),
			Status:     PartnerSettlementUnpaid,
			Remark:     settlement.Remark,
		}
		commission := totals.commission.Add(adjustment.Mul(rate).Round(2))
		if settlement.Status == PartnerSettlementPaid {
			entry.Status = PartnerSettlementPaid
			entry.PaidAt = settlement.PaidAt
			entry.Base = settlement.PaidBase
			commission = decimal.NewFromFloat(settlement.PaidCommission).Round(2)
			paid = paid.Add(commission)
		} else {
			unpaid = unpaid.Add(commission)
		}
		entry.Commission = roundCNY(commission)
		totalCommission = totalCommission.Add(commission)
		if month == currentMonth {
			monthCommission = commission
		}
		monthList = append(monthList, entry)
	}
	sort.Slice(monthList, func(i, j int) bool { return monthList[i].Month > monthList[j].Month })

	summary.PayingCount = len(paying)
	summary.TotalRecharge = roundCNY(totalRecharge)
	summary.MonthRecharge = roundCNY(monthRecharge)
	summary.TotalCommission = roundCNY(totalCommission)
	summary.MonthCommission = roundCNY(monthCommission)
	summary.PaidAmount = roundCNY(paid)
	summary.UnpaidAmount = roundCNY(unpaid)
	return &PartnerReport{Partner: partner, Summary: summary, Months: monthList, TopUps: rows}
}

// SetPartnerAdjustment records a month's adjustment (CNY added to the
// commission base; negative for refunds) and its remark.
func SetPartnerAdjustment(partnerUserId int, month string, adjustment float64, remark string) error {
	if _, err := parsePartnerMonth(month); err != nil {
		return err
	}
	remark = strings.TrimSpace(remark)
	if len([]rune(remark)) > 255 {
		return ErrSettlementRemarkLong
	}
	return DB.Transaction(func(tx *gorm.DB) error {
		settlement, err := lockPartnerSettlement(tx, partnerUserId, month)
		if err != nil {
			return err
		}
		if settlement.Status == PartnerSettlementPaid {
			return ErrSettlementPaid
		}
		settlement.Adjustment = decimal.NewFromFloat(adjustment).Round(2).InexactFloat64()
		settlement.Remark = remark
		return tx.Save(settlement).Error
	})
}

// MarkPartnerMonthPaid freezes a finished month's amounts and records the
// payment date.
func MarkPartnerMonthPaid(partnerUserId int, month string, paidAt int64, now time.Time) error {
	start, err := parsePartnerMonth(month)
	if err != nil {
		return err
	}
	if now.Before(start.AddDate(0, 1, 0)) {
		return ErrSettlementMonthOpen
	}
	report, err := GetPartnerReport(partnerUserId, now)
	if err != nil {
		return err
	}
	var base, commission float64
	for _, entry := range report.Months {
		if entry.Month == month {
			base, commission = entry.Base, entry.Commission
		}
	}
	return DB.Transaction(func(tx *gorm.DB) error {
		settlement, err := lockPartnerSettlement(tx, partnerUserId, month)
		if err != nil {
			return err
		}
		if settlement.Status == PartnerSettlementPaid {
			return ErrSettlementPaid
		}
		settlement.Status = PartnerSettlementPaid
		settlement.PaidAt = paidAt
		settlement.PaidBase = base
		settlement.PaidCommission = commission
		return tx.Save(settlement).Error
	})
}

// MarkPartnerMonthUnpaid undoes MarkPartnerMonthPaid, e.g. after a wrong click.
func MarkPartnerMonthUnpaid(partnerUserId int, month string) error {
	if _, err := parsePartnerMonth(month); err != nil {
		return err
	}
	return DB.Transaction(func(tx *gorm.DB) error {
		settlement, err := lockPartnerSettlement(tx, partnerUserId, month)
		if err != nil {
			return err
		}
		settlement.Status = PartnerSettlementUnpaid
		settlement.PaidAt = 0
		settlement.PaidBase = 0
		settlement.PaidCommission = 0
		return tx.Save(settlement).Error
	})
}

// lockPartnerSettlement returns the month's row, creating it when missing.
func lockPartnerSettlement(tx *gorm.DB, partnerUserId int, month string) (*PartnerSettlement, error) {
	var partner Partner
	if err := tx.Where("user_id = ?", partnerUserId).First(&partner).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrPartnerNotFound
		}
		return nil, err
	}
	var settlement PartnerSettlement
	err := lockForUpdate(tx).Where("partner_user_id = ? AND month = ?", partnerUserId, month).First(&settlement).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		settlement = PartnerSettlement{PartnerUserId: partnerUserId, Month: month, Status: PartnerSettlementUnpaid}
		if err := tx.Create(&settlement).Error; err != nil {
			return nil, err
		}
		return &settlement, nil
	}
	if err != nil {
		return nil, err
	}
	return &settlement, nil
}

// PartnerListItem is a row of the admin partner list.
type PartnerListItem struct {
	Partner
	Username     string  `json:"username"`
	DisplayName  string  `json:"display_name"`
	AffCode      string  `json:"aff_code"`
	InviteeCount int64   `json:"invitee_count"`
	UnpaidAmount float64 `json:"unpaid_amount"`
}

func ListPartners(now time.Time) ([]PartnerListItem, error) {
	var partners []Partner
	if err := DB.Order("created_at desc").Find(&partners).Error; err != nil {
		return nil, err
	}
	items := make([]PartnerListItem, 0, len(partners))
	for _, partner := range partners {
		var user User
		if err := DB.Unscoped().Select("id", "username", "display_name", "aff_code").Where("id = ?", partner.UserId).First(&user).Error; err != nil {
			return nil, err
		}
		report, err := GetPartnerReport(partner.UserId, now)
		if err != nil {
			return nil, err
		}
		items = append(items, PartnerListItem{
			Partner:      partner,
			Username:     user.Username,
			DisplayName:  user.DisplayName,
			AffCode:      user.AffCode,
			InviteeCount: report.Summary.InviteeCount,
			UnpaidAmount: report.Summary.UnpaidAmount,
		})
	}
	return items, nil
}

package model

import (
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func partnerTestTime(t *testing.T, value string) time.Time {
	t.Helper()
	parsed, err := time.ParseInLocation("2006-01-02 15:04:05", value, PartnerZone)
	require.NoError(t, err)
	return parsed
}

func insertPartnerTestUser(t *testing.T, id int, username string, inviterID int, createdAt time.Time) *User {
	t.Helper()
	user := &User{
		Id:        id,
		Username:  username,
		AffCode:   fmt.Sprintf("P%d", id),
		Status:    common.UserStatusEnabled,
		InviterId: inviterID,
		CreatedAt: createdAt.Unix(),
	}
	require.NoError(t, DB.Create(user).Error)
	return user
}

func insertPartnerTestPartner(t *testing.T, userID int, tierBonus bool) {
	t.Helper()
	_, err := SavePartner(Partner{UserId: userID, CommissionRate: 8, CommissionMonths: 6, TierBonusEnabled: tierBonus, Enabled: true})
	require.NoError(t, err)
}

func insertPaidTopUp(t *testing.T, userID int, tradeNo string, money float64, completedAt time.Time, provider string) {
	t.Helper()
	require.NoError(t, DB.Create(&TopUp{
		UserId:          userID,
		Amount:          int64(money),
		Money:           money,
		TradeNo:         tradeNo,
		PaymentMethod:   PaymentMethodAlipay,
		PaymentProvider: provider,
		Status:          common.TopUpStatusSuccess,
		CreateTime:      completedAt.Unix(),
		CompleteTime:    completedAt.Unix(),
	}).Error)
}

func findPartnerMonth(t *testing.T, report *PartnerReport, month string) PartnerMonth {
	t.Helper()
	for _, entry := range report.Months {
		if entry.Month == month {
			return entry
		}
	}
	require.Failf(t, "month missing", "month %s not in report", month)
	return PartnerMonth{}
}

func TestPartnerReportCommissionWindowAndAdjustment(t *testing.T) {
	truncateTables(t)

	registered := partnerTestTime(t, "2026-01-15 10:00:00")
	windowEnd := partnerTestTime(t, "2026-07-15 10:00:00")
	partner := insertPartnerTestUser(t, 801, "partner_owner", 0, registered)
	insertPartnerTestPartner(t, partner.Id, true)
	invitee := insertPartnerTestUser(t, 802, "zhangsan_invitee", partner.Id, registered)
	other := insertPartnerTestUser(t, 803, "outsider", 0, registered)

	insertPaidTopUp(t, invitee.Id, "PT-JAN", 100, partnerTestTime(t, "2026-01-20 12:00:00"), PaymentProviderAlipay)
	// 33.33 × 8% = 2.6664, rounded per payment to 2.67.
	insertPaidTopUp(t, invitee.Id, "PT-JAN2", 33.33, partnerTestTime(t, "2026-01-31 23:59:59"), PaymentProviderAlipay)
	insertPaidTopUp(t, invitee.Id, "PT-LAST", 50, windowEnd.Add(-time.Second), PaymentProviderAlipay)
	insertPaidTopUp(t, invitee.Id, "PT-OUT", 1000, windowEnd, PaymentProviderAlipay)
	insertPaidTopUp(t, invitee.Id, "PT-BAL", 500, partnerTestTime(t, "2026-02-01 00:00:00"), PaymentProviderBalance)
	insertPaidTopUp(t, other.Id, "PT-OTHER", 300, partnerTestTime(t, "2026-01-21 00:00:00"), PaymentProviderAlipay)

	require.NoError(t, SetPartnerAdjustment(partner.Id, "2026-01", -100, "退款"))

	report, err := GetPartnerReport(partner.Id, partnerTestTime(t, "2026-07-20 00:00:00"))
	require.NoError(t, err)

	jan := findPartnerMonth(t, report, "2026-01")
	assert.Equal(t, 133.33, jan.Base)
	assert.Equal(t, -100.0, jan.Adjustment)
	assert.Equal(t, 8.0+2.67-8.0, jan.Commission)
	assert.Equal(t, "退款", jan.Remark)

	jul := findPartnerMonth(t, report, "2026-07")
	assert.Equal(t, 50.0, jul.Base, "the last second of the window still counts, the window end does not")
	assert.Equal(t, 4.0, jul.Commission)

	assert.Equal(t, int64(1), report.Summary.InviteeCount)
	assert.Equal(t, 1, report.Summary.PayingCount)
	assert.Equal(t, 1183.33, report.Summary.TotalRecharge, "balance payments and other users' payments are left out")
	assert.Equal(t, 1050.0, report.Summary.MonthRecharge)
	assert.Equal(t, 4.0, report.Summary.MonthCommission)
	assert.Equal(t, 6.67, report.Summary.TotalCommission)
	assert.Equal(t, 6.67, report.Summary.UnpaidAmount)

	require.Len(t, report.TopUps, 4)
	assert.Equal(t, PartnerTopUpRow{
		CompleteTime:   windowEnd.Unix(),
		Month:          "2026-07",
		MaskedUsername: "zh***",
		Money:          1000,
		Commission:     0,
		InWindow:       false,
	}, report.TopUps[0])
	assert.True(t, report.TopUps[1].InWindow)
	assert.Equal(t, 4.0, report.TopUps[1].Commission)
}

func TestPartnerMonthPaidFreezesAmounts(t *testing.T) {
	truncateTables(t)

	registered := partnerTestTime(t, "2026-03-01 00:00:00")
	partner := insertPartnerTestUser(t, 811, "partner_owner", 0, registered)
	insertPartnerTestPartner(t, partner.Id, true)
	invitee := insertPartnerTestUser(t, 812, "lisi", partner.Id, registered)
	insertPaidTopUp(t, invitee.Id, "PP-MAR", 3000, partnerTestTime(t, "2026-03-10 00:00:00"), PaymentProviderAlipay)
	now := partnerTestTime(t, "2026-04-02 00:00:00")

	assert.ErrorIs(t, MarkPartnerMonthPaid(partner.Id, "2026-04", now.Unix(), now), ErrSettlementMonthOpen)
	assert.ErrorIs(t, MarkPartnerMonthPaid(partner.Id, "2026-3", now.Unix(), now), ErrSettlementMonthFormat)

	paidOn := partnerTestTime(t, "2026-04-15 00:00:00").Unix()
	require.NoError(t, MarkPartnerMonthPaid(partner.Id, "2026-03", paidOn, now))
	assert.ErrorIs(t, SetPartnerAdjustment(partner.Id, "2026-03", -10, ""), ErrSettlementPaid)

	_, err := SavePartner(Partner{UserId: partner.Id, CommissionRate: 20, CommissionMonths: 6, TierBonusEnabled: true, Enabled: true})
	require.NoError(t, err)

	report, err := GetPartnerReport(partner.Id, now)
	require.NoError(t, err)
	mar := findPartnerMonth(t, report, "2026-03")
	assert.Equal(t, PartnerSettlementPaid, mar.Status)
	assert.Equal(t, paidOn, mar.PaidAt)
	assert.Equal(t, 240.0, mar.Commission, "a paid month keeps the rate it was paid at")
	assert.Equal(t, 240.0, report.Summary.PaidAmount)
	assert.Zero(t, report.Summary.UnpaidAmount)

	require.NoError(t, MarkPartnerMonthUnpaid(partner.Id, "2026-03"))
	report, err = GetPartnerReport(partner.Id, now)
	require.NoError(t, err)
	assert.Equal(t, 600.0, report.Summary.UnpaidAmount)
}

func TestPartnerAccessAndAffCode(t *testing.T) {
	truncateTables(t)

	now := time.Now()
	partner := insertPartnerTestUser(t, 821, "partner_owner", 0, now)
	plain := insertPartnerTestUser(t, 822, "plain_user", 0, now)
	insertPartnerTestUser(t, 823, "code_holder", 0, now)
	require.NoError(t, DB.Model(&User{}).Where("id = ?", 823).Update("aff_code", "TakenCode").Error)

	assert.False(t, IsActivePartner(plain.Id))
	_, err := GetPartnerReport(plain.Id, now)
	assert.ErrorIs(t, err, ErrPartnerNotFound)
	_, err = SetPartnerAffCode(plain.Id, "plaincode")
	assert.ErrorIs(t, err, ErrPartnerNotFound, "only partners get a custom code")

	insertPartnerTestPartner(t, partner.Id, true)
	assert.True(t, IsActivePartner(partner.Id))

	for _, code := range []string{"ab", "has space", "中文码", "semi;colon", "a234567890123456789012345678901234"} {
		_, err := SetPartnerAffCode(partner.Id, code)
		assert.ErrorIs(t, err, ErrAffCodeInvalid, code)
	}
	_, err = SetPartnerAffCode(partner.Id, "takencode")
	assert.ErrorIs(t, err, ErrAffCodeTaken, "uniqueness ignores case")

	code, err := SetPartnerAffCode(partner.Id, " XiaoMing_01 ")
	require.NoError(t, err)
	assert.Equal(t, "xiaoming_01", code)
	id, err := GetUserIdByAffCode("XIAOMING_01")
	require.NoError(t, err)
	assert.Equal(t, partner.Id, id)
	_, err = GetUserIdByAffCode("P821")
	assert.Error(t, err, "the old code stops working")

	_, err = SavePartner(Partner{UserId: partner.Id, CommissionRate: 8, CommissionMonths: 6, Enabled: false})
	require.NoError(t, err)
	assert.False(t, IsActivePartner(partner.Id), "a disabled partner loses the partner center")
}

func TestMaskInviteeName(t *testing.T) {
	assert.Equal(t, "zh***", MaskInviteeName("zhangsan"))
	assert.Equal(t, "张三***", MaskInviteeName("张三丰"))
	assert.Equal(t, "a***", MaskInviteeName("ab"))
	assert.Equal(t, "***", MaskInviteeName(""))
}

var partnerTestBonus = AlipayBonus{
	FirstTopUp:       10,
	ReferralInviter:  20,
	ReferralInvitee:  10,
	ReferralMinTopUp: 0,
	PartnerTiers: []setting.PartnerFirstTopUpTier{
		{MinAmount: 100, Bonus: 30},
		{MinAmount: 1000, Bonus: 300},
	},
}

func TestRechargeAlipayPartnerTierBonus(t *testing.T) {
	useQuotaPerUnitForAlipayTest(t)
	cases := []struct {
		amount int64
		bonus  int64
	}{{99, 0}, {100, 30}, {999, 30}, {1000, 300}}
	for i, tc := range cases {
		t.Run(fmt.Sprint(tc.amount), func(t *testing.T) {
			truncateTables(t)
			partner := insertPartnerTestUser(t, 830+i*10, "partner_owner", 0, time.Now())
			insertPartnerTestPartner(t, partner.Id, true)
			invitee := insertPartnerTestUser(t, 831+i*10, "invitee", partner.Id, time.Now())
			money := float64(tc.amount)
			first := createAlipayTestOrder(t, invitee.Id, fmt.Sprintf("TIER%d", tc.amount), tc.amount, money, PaymentProviderAlipay, common.TopUpStatusPending)
			second := createAlipayTestOrder(t, invitee.Id, fmt.Sprintf("TIER%d-2", tc.amount), 1000, 1000, PaymentProviderAlipay, common.TopUpStatusPending)

			_, err := RechargeAlipay(first.TradeNo, fmt.Sprintf("%.2f", money), partnerTestBonus, "127.0.0.1")
			require.NoError(t, err)
			assert.Equal(t, int((tc.amount+tc.bonus)*500000), getUserQuotaForPaymentGuardTest(t, invitee.Id),
				"partner invitees get the tier instead of the 10 first top-up and 10 referral bonus")

			_, err = RechargeAlipay(second.TradeNo, "1000.00", partnerTestBonus, "127.0.0.1")
			require.NoError(t, err)
			assert.Equal(t, int((tc.amount+tc.bonus+1000)*500000), getUserQuotaForPaymentGuardTest(t, invitee.Id),
				"a second top-up gets no tier bonus")
			var settled TopUp
			require.NoError(t, DB.Where("trade_no = ?", second.TradeNo).First(&settled).Error)
			assert.Zero(t, settled.BonusQuota)

			affQuota, _ := getAffQuotaForReferralTest(t, partner.Id)
			assert.Zero(t, affQuota, "the partner earns a commission, not the inviter bonus")
		})
	}
}

func TestRechargeAlipayPartnerStackingSwitches(t *testing.T) {
	truncateTables(t)
	useQuotaPerUnitForAlipayTest(t)

	partner := insertPartnerTestUser(t, 881, "partner_owner", 0, time.Now())
	insertPartnerTestPartner(t, partner.Id, true)
	stacked := insertPartnerTestUser(t, 882, "stacked", partner.Id, time.Now())
	order := createAlipayTestOrder(t, stacked.Id, "STACK", 100, 100, PaymentProviderAlipay, common.TopUpStatusPending)

	bonus := partnerTestBonus
	bonus.PartnerReferral = true
	bonus.PartnerFirstTopUp = true
	_, err := RechargeAlipay(order.TradeNo, "100.00", bonus, "127.0.0.1")
	require.NoError(t, err)
	assert.Equal(t, (100+30+10+10)*500000, getUserQuotaForPaymentGuardTest(t, stacked.Id))
	var settled TopUp
	require.NoError(t, DB.Where("trade_no = ?", "STACK").First(&settled).Error)
	assert.Equal(t, (30+10+10)*500000, settled.BonusQuota, "the order records the bonus credited with it")
	affQuota, _ := getAffQuotaForReferralTest(t, partner.Id)
	assert.Equal(t, 20*500000, affQuota)

	// Tier bonus off for this partner: the invitee still loses the generic
	// rewards by default, and gets nothing extra.
	noTier := insertPartnerTestUser(t, 883, "partner_no_tier", 0, time.Now())
	insertPartnerTestPartner(t, noTier.Id, false)
	invitee := insertPartnerTestUser(t, 884, "no_tier_invitee", noTier.Id, time.Now())
	order = createAlipayTestOrder(t, invitee.Id, "NOTIER", 100, 100, PaymentProviderAlipay, common.TopUpStatusPending)
	_, err = RechargeAlipay(order.TradeNo, "100.00", partnerTestBonus, "127.0.0.1")
	require.NoError(t, err)
	assert.Equal(t, 100*500000, getUserQuotaForPaymentGuardTest(t, invitee.Id))

	// A disabled partner invites like everyone else.
	former := insertPartnerTestUser(t, 885, "former_partner", 0, time.Now())
	_, err = SavePartner(Partner{UserId: former.Id, CommissionRate: 8, CommissionMonths: 6, TierBonusEnabled: true, Enabled: false})
	require.NoError(t, err)
	regular := insertPartnerTestUser(t, 886, "regular_invitee", former.Id, time.Now())
	order = createAlipayTestOrder(t, regular.Id, "FORMER", 100, 100, PaymentProviderAlipay, common.TopUpStatusPending)
	_, err = RechargeAlipay(order.TradeNo, "100.00", partnerTestBonus, "127.0.0.1")
	require.NoError(t, err)
	assert.Equal(t, (100+10+10)*500000, getUserQuotaForPaymentGuardTest(t, regular.Id))
	affQuota, _ = getAffQuotaForReferralTest(t, former.Id)
	assert.Equal(t, 20*500000, affQuota)
}

func TestPartnerFirstTopUpTiersOption(t *testing.T) {
	assert.Error(t, validateOptionValue("PartnerFirstTopUpTiers", `{"min_amount":100,"bonus":30}`))
	assert.Error(t, validateOptionValue("PartnerFirstTopUpTiers", `[{"min_amount":100,"bonus":0}]`))
	assert.Error(t, validateOptionValue("PartnerFirstTopUpTiers", `[{"min_amount":100,"bonus":30},{"min_amount":100,"bonus":40}]`))
	assert.NoError(t, validateOptionValue("PartnerFirstTopUpTiers", `[]`))

	tiers, err := setting.ParsePartnerFirstTopUpTiers(setting.PartnerFirstTopUpTiers)
	require.NoError(t, err)
	assert.Equal(t, 0.0, PartnerTierBonus(tiers, 99))
	assert.Equal(t, 300.0, PartnerTierBonus(tiers, 5000), "only the highest reached tier applies")
}

// The wallet's offer and RechargeAlipay's payout share one eligibility rule:
// whenever the offer is shown, the first top-up pays the tier, and never
// otherwise.
func TestPartnerFirstTopUpOfferMatchesPayout(t *testing.T) {
	useQuotaPerUnitForAlipayTest(t)
	tiers := partnerTestBonus.PartnerTiers
	cases := []struct {
		name      string
		setup     func(t *testing.T, partnerID, inviteeID int)
		tiers     []setting.PartnerFirstTopUpTier
		wantOffer bool
	}{
		{name: "partner invitee", tiers: tiers, wantOffer: true},
		{name: "not invited", tiers: tiers, setup: func(t *testing.T, _, inviteeID int) {
			require.NoError(t, DB.Model(&User{}).Where("id = ?", inviteeID).Update("inviter_id", 0).Error)
		}},
		{name: "already topped up", tiers: tiers, setup: func(t *testing.T, _, inviteeID int) {
			insertPaidTopUp(t, inviteeID, fmt.Sprintf("EARLIER%d", inviteeID), 20, time.Now(), PaymentProviderEpay)
		}},
		{name: "partner disabled", tiers: tiers, setup: func(t *testing.T, partnerID, _ int) {
			_, err := SavePartner(Partner{UserId: partnerID, CommissionRate: 8, CommissionMonths: 6, TierBonusEnabled: true, Enabled: false})
			require.NoError(t, err)
		}},
		{name: "partner tiers off", tiers: tiers, setup: func(t *testing.T, partnerID, _ int) {
			_, err := SavePartner(Partner{UserId: partnerID, CommissionRate: 8, CommissionMonths: 6, TierBonusEnabled: false, Enabled: true})
			require.NoError(t, err)
		}},
		{name: "no tiers configured", tiers: []setting.PartnerFirstTopUpTier{}},
	}
	for i, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			truncateTables(t)
			partner := insertPartnerTestUser(t, 900+i*10, "partner_owner", 0, time.Now())
			insertPartnerTestPartner(t, partner.Id, true)
			invitee := insertPartnerTestUser(t, 901+i*10, "invitee", partner.Id, time.Now())
			if tc.setup != nil {
				tc.setup(t, partner.Id, invitee.Id)
			}

			offer, err := GetPartnerFirstTopUpOffer(invitee.Id, tc.tiers)
			require.NoError(t, err)
			bonus := partnerTestBonus
			bonus.FirstTopUp, bonus.ReferralInviter, bonus.ReferralInvitee = 0, 0, 0
			bonus.PartnerTiers = tc.tiers
			order := createAlipayTestOrder(t, invitee.Id, fmt.Sprintf("OFFER%d", i), 100, 100, PaymentProviderAlipay, common.TopUpStatusPending)
			_, err = RechargeAlipay(order.TradeNo, "100.00", bonus, "127.0.0.1")
			require.NoError(t, err)
			var settled TopUp
			require.NoError(t, DB.Where("trade_no = ?", order.TradeNo).First(&settled).Error)

			if !tc.wantOffer {
				assert.Nil(t, offer)
				assert.Zero(t, settled.BonusQuota)
				return
			}
			require.NotNil(t, offer)
			assert.Equal(t, tc.tiers, offer.Tiers)
			assert.Equal(t, 30*500000, settled.BonusQuota)
		})
	}
}

func TestPartnerFirstTopUpOfferName(t *testing.T) {
	truncateTables(t)
	tiers := partnerTestBonus.PartnerTiers
	partner := insertPartnerTestUser(t, 951, "partner_login", 0, time.Now())
	require.NoError(t, DB.Model(&User{}).Where("id = ?", partner.Id).Updates(map[string]any{"display_name": "Real Name", "email": "p@example.com"}).Error)
	insertPartnerTestPartner(t, partner.Id, true)
	invitee := insertPartnerTestUser(t, 952, "invitee", partner.Id, time.Now())

	offer, err := GetPartnerFirstTopUpOffer(invitee.Id, tiers)
	require.NoError(t, err)
	assert.Equal(t, "P951", offer.PartnerName, "without a public name the invite code is shown, never the username or display name")

	_, err = SavePartner(Partner{UserId: partner.Id, CommissionRate: 8, CommissionMonths: 6, TierBonusEnabled: true, Enabled: true, PublicName: "  小明AI  "})
	require.NoError(t, err)
	offer, err = GetPartnerFirstTopUpOffer(invitee.Id, tiers)
	require.NoError(t, err)
	assert.Equal(t, "小明AI", offer.PartnerName)

	_, err = SavePartner(Partner{UserId: partner.Id, CommissionRate: 8, CommissionMonths: 6, TierBonusEnabled: true, Enabled: true, PublicName: strings.Repeat("名", 33)})
	assert.ErrorIs(t, err, ErrPartnerPublicNameLong)
	_, err = SavePartner(Partner{UserId: partner.Id, CommissionRate: 8, CommissionMonths: 6, TierBonusEnabled: true, Enabled: true, PublicName: strings.Repeat("名", 32)})
	assert.NoError(t, err, "the limit counts characters, not bytes")
}

func TestGetSelfTopUpResultOnlyOwnOrders(t *testing.T) {
	truncateTables(t)
	useQuotaPerUnitForAlipayTest(t)
	partner := insertPartnerTestUser(t, 961, "partner_owner", 0, time.Now())
	_, err := SavePartner(Partner{UserId: partner.Id, CommissionRate: 8, CommissionMonths: 6, TierBonusEnabled: true, Enabled: true, PublicName: "小明AI"})
	require.NoError(t, err)
	invitee := insertPartnerTestUser(t, 962, "invitee", partner.Id, time.Now())
	stranger := insertPartnerTestUser(t, 963, "stranger", 0, time.Now())

	paid := createAlipayTestOrder(t, invitee.Id, "RESULT-PAID", 100, 100, PaymentProviderAlipay, common.TopUpStatusPending)
	_, err = RechargeAlipay(paid.TradeNo, "100.00", partnerTestBonus, "127.0.0.1")
	require.NoError(t, err)
	createAlipayTestOrder(t, invitee.Id, "RESULT-PENDING", 50, 50, PaymentProviderAlipay, common.TopUpStatusPending)
	createAlipayTestOrder(t, invitee.Id, "RESULT-EXPIRED", 50, 50, PaymentProviderAlipay, common.TopUpStatusExpired)
	plain := createAlipayTestOrder(t, stranger.Id, "RESULT-PLAIN", 100, 100, PaymentProviderAlipay, common.TopUpStatusPending)
	_, err = RechargeAlipay(plain.TradeNo, "100.00", AlipayBonus{}, "127.0.0.1")
	require.NoError(t, err)

	result, err := GetSelfTopUpResult(invitee.Id, "RESULT-PAID")
	require.NoError(t, err)
	assert.Equal(t, TopUpResult{TradeNo: "RESULT-PAID", Status: TopUpResultSuccess, Amount: 100, Money: 100, BonusQuota: 30 * 500000, PartnerName: "小明AI"}, *result)

	for tradeNo, want := range map[string]string{"RESULT-PENDING": TopUpResultPending, "RESULT-EXPIRED": TopUpResultFailed, "NO-SUCH-ORDER": TopUpResultNotFound} {
		result, err = GetSelfTopUpResult(invitee.Id, tradeNo)
		require.NoError(t, err)
		assert.Equal(t, want, result.Status, tradeNo)
		assert.Zero(t, result.BonusQuota, tradeNo)
	}

	result, err = GetSelfTopUpResult(stranger.Id, "RESULT-PAID")
	require.NoError(t, err)
	assert.Equal(t, TopUpResult{TradeNo: "RESULT-PAID", Status: TopUpResultNotFound}, *result, "another user's order reads as not found and reveals nothing")

	result, err = GetSelfTopUpResult(stranger.Id, "RESULT-PLAIN")
	require.NoError(t, err)
	assert.Equal(t, TopUpResult{TradeNo: "RESULT-PLAIN", Status: TopUpResultSuccess, Amount: 100, Money: 100}, *result)
}

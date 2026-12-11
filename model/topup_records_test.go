package model

import (
	"fmt"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/logger"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

// insertRedeemedCode stores a code that userID redeemed at redeemedAt.
func insertRedeemedCode(t *testing.T, id int, name string, quota int, userID int, redeemedAt int64) *Redemption {
	t.Helper()
	code := &Redemption{
		Id:           id,
		Name:         name,
		Key:          fmt.Sprintf("%06dabcdefabcdefabcdefabcdefab", id),
		Status:       common.RedemptionCodeStatusUsed,
		Quota:        quota,
		CreatedTime:  redeemedAt - 60,
		RedeemedTime: redeemedAt,
		UsedUserId:   userID,
	}
	require.NoError(t, DB.Create(code).Error)
	return code
}

func cleanRedemptions(t *testing.T) {
	t.Helper()
	require.NoError(t, DB.AutoMigrate(&Redemption{}))
	clean := func() {
		DB.Session(&gorm.Session{AllowGlobalUpdate: true}).Unscoped().Delete(&Redemption{})
	}
	clean()
	t.Cleanup(clean)
}

func TestUserTopUpRecordsMergeOrdersAndRedeemedCodes(t *testing.T) {
	truncateTables(t)
	cleanRedemptions(t)
	useQuotaPerUnitForAlipayTest(t)

	user := insertUserForPaymentGuardTest(t, 901, 0)
	other := insertPartnerTestUser(t, 902, "other_user", 0, time.Now())
	now := time.Now().Unix()

	paid := &TopUp{UserId: user.Id, Amount: 100, Money: 100, TradeNo: "ALI-PAID", PaymentMethod: PaymentMethodAlipay,
		PaymentProvider: PaymentProviderAlipay, Status: common.TopUpStatusSuccess, CreateTime: now - 500, CompleteTime: now - 100, BonusQuota: 15_000_000}
	pending := &TopUp{UserId: user.Id, Amount: 20, Money: 20, TradeNo: "ALI-PENDING", PaymentMethod: PaymentMethodAlipay,
		PaymentProvider: PaymentProviderAlipay, Status: common.TopUpStatusPending, CreateTime: now - 300}
	for _, order := range []*TopUp{paid, pending} {
		require.NoError(t, order.Insert())
	}
	card := insertRedeemedCode(t, 11, "catfk-50-20261211", 50*500_000, user.Id, now-200)
	gift := insertRedeemedCode(t, 12, "compensation", 5*500_000, user.Id, now-50)
	deleted := insertRedeemedCode(t, 13, "catfk-20-20261211", 20*500_000, user.Id, now-400)
	require.NoError(t, DB.Delete(deleted).Error)
	insertRedeemedCode(t, 14, "catfk-100-20261211", 100*500_000, other.Id, now-10)
	require.NoError(t, DB.Create(&Redemption{Id: 15, Name: "catfk-30-20261211", Key: "15abcdefabcdefabcdefabcdefabcdef",
		Status: common.RedemptionCodeStatusEnabled, Quota: 30 * 500_000, UsedUserId: 0}).Error)

	records, total, err := GetUserTopUpRecords(user.Id, &common.PageInfo{Page: 1, PageSize: 3})
	require.NoError(t, err)
	assert.EqualValues(t, 5, total, "two orders and three redeemed codes; other users' and unused codes are left out")
	require.Len(t, records, 3)
	assert.Equal(t, "r12", records[0].Id, "newest first")
	assert.Equal(t, "t"+fmt.Sprint(paid.Id), records[1].Id, "an order sorts by completion time")
	assert.Equal(t, "r11", records[2].Id)

	giftRecord := records[0]
	assert.Equal(t, TopUpRecordMethodRedemption, giftRecord.PaymentMethod)
	assert.Nil(t, giftRecord.Money, "a code that is not a card paid no known money")
	assert.Equal(t, 5.0, giftRecord.Amount)
	assert.Equal(t, common.TopUpStatusSuccess, giftRecord.Status)
	assert.Equal(t, gift.RedeemedTime, giftRecord.CompleteTime)

	assert.Equal(t, 15_000_000, records[1].BonusQuota)
	require.NotNil(t, records[1].Money)
	assert.Equal(t, 100.0, *records[1].Money)

	cardRecord := records[2]
	assert.Equal(t, TopUpRecordMethodCard, cardRecord.PaymentMethod)
	require.NotNil(t, cardRecord.Money)
	assert.Equal(t, 50.0, *cardRecord.Money, "a card is paid at its face value, 1 CNY per unit")
	assert.Equal(t, 50.0, cardRecord.Amount)
	assert.Equal(t, card.Key[:6]+"******", cardRecord.TradeNo, "the key is masked")
	assert.NotContains(t, cardRecord.TradeNo, card.Key)

	records, total, err = GetUserTopUpRecords(user.Id, &common.PageInfo{Page: 2, PageSize: 3})
	require.NoError(t, err)
	assert.EqualValues(t, 5, total)
	require.Len(t, records, 2)
	assert.Equal(t, "t"+fmt.Sprint(pending.Id), records[0].Id)
	assert.Equal(t, "r13", records[1].Id, "a code deleted after it was used still shows")

	records, _, err = GetUserTopUpRecords(user.Id, &common.PageInfo{Page: 3, PageSize: 3})
	require.NoError(t, err)
	assert.Empty(t, records)
}

func TestRedeemedCodesCountInTotalsOnlyApart(t *testing.T) {
	truncateTables(t)
	cleanRedemptions(t)
	useQuotaPerUnitForAlipayTest(t)

	user := insertUserForPaymentGuardTest(t, 911, 0)
	now := time.Now().Unix()
	require.NoError(t, (&TopUp{UserId: user.Id, Amount: 100, Money: 100, TradeNo: "ALI-TOTAL", PaymentMethod: PaymentMethodAlipay,
		PaymentProvider: PaymentProviderAlipay, Status: common.TopUpStatusSuccess, CreateTime: now}).Insert())
	insertRedeemedCode(t, 21, "catfk-50-20261211", 50*500_000, user.Id, now)
	insertRedeemedCode(t, 22, "catfk-20-20261211", 20*500_000, user.Id, now)
	insertRedeemedCode(t, 23, "gift", 7*500_000, user.Id, now)

	paid, err := GetUserTotalPaid(user.Id)
	require.NoError(t, err)
	assert.Equal(t, 100.0, paid, "total_paid keeps counting money top-ups only")

	totals, err := GetUserRedeemedTotals(user.Id)
	require.NoError(t, err)
	assert.Equal(t, UserRedeemedTotals{CardPaid: 70, OtherCredits: 7}, totals)

	none, err := GetUserRedeemedTotals(user.Id + 1)
	require.NoError(t, err)
	assert.Zero(t, none)
}

// A redeemed card is not a money top-up: the first Alipay top-up after it
// still gets the first top-up bonus, the referral rewards and the partner
// tier, and the partner offer is still promised.
func TestRedeemedCardKeepsFirstTopUpEligibility(t *testing.T) {
	truncateTables(t)
	cleanRedemptions(t)
	useQuotaPerUnitForAlipayTest(t)

	inviter := insertPartnerTestUser(t, 921, "inviter", 0, time.Now())
	invited := insertPartnerTestUser(t, 922, "invited", inviter.Id, time.Now())
	partner := insertPartnerTestUser(t, 923, "partner_owner", 0, time.Now())
	insertPartnerTestPartner(t, partner.Id, true)
	partnerInvitee := insertPartnerTestUser(t, 924, "partner_invitee", partner.Id, time.Now())

	for i, userID := range []int{invited.Id, partnerInvitee.Id} {
		require.NoError(t, DB.Create(&Redemption{Id: 31 + i, Name: "catfk-50-20261211", Key: fmt.Sprintf("%02dbcdefabcdefabcdefabcdefabcdef", 31+i),
			Status: common.RedemptionCodeStatusEnabled, Quota: 50 * 500_000, CreatedTime: common.GetTimestamp()}).Error)
		var code Redemption
		require.NoError(t, DB.First(&code, 31+i).Error)
		_, err := Redeem(code.Key, userID)
		require.NoError(t, err)
	}

	offer, err := GetPartnerFirstTopUpOffer(partnerInvitee.Id, partnerTestBonus.PartnerTiers)
	require.NoError(t, err)
	require.NotNil(t, offer, "the partner first top-up offer is still shown after a card")

	order := createAlipayTestOrder(t, invited.Id, "AFTER-CARD", 100, 100, PaymentProviderAlipay, common.TopUpStatusPending)
	_, err = RechargeAlipay(order.TradeNo, "100.00", partnerTestBonus, "127.0.0.1")
	require.NoError(t, err)
	assert.Equal(t, (50+100+10+10)*500_000, getUserQuotaForPaymentGuardTest(t, invited.Id),
		"card, top-up, first top-up bonus and referral invitee bonus")
	affQuota, _ := getAffQuotaForReferralTest(t, inviter.Id)
	assert.Equal(t, 20*500_000, affQuota, "the inviter still earns the first top-up referral reward")

	partnerOrder := createAlipayTestOrder(t, partnerInvitee.Id, "PARTNER-AFTER-CARD", 100, 100, PaymentProviderAlipay, common.TopUpStatusPending)
	_, err = RechargeAlipay(partnerOrder.TradeNo, "100.00", partnerTestBonus, "127.0.0.1")
	require.NoError(t, err)
	assert.Equal(t, (50+100+30)*500_000, getUserQuotaForPaymentGuardTest(t, partnerInvitee.Id), "the partner tier is still paid")

	var count int64
	require.NoError(t, DB.Model(&TopUp{}).Count(&count).Error)
	assert.EqualValues(t, 2, count, "redeeming writes no top_ups row")
}

func TestRedeemLogIsChineseWithMaskedCode(t *testing.T) {
	userID, key := setupRedeemFixture(t, 500)
	require.NoError(t, DB.Model(&Redemption{}).Where("1 = 1").Update("name", "catfk-50-20261211").Error)

	_, err := Redeem(key, userID)
	require.NoError(t, err)

	var log Log
	require.NoError(t, LOG_DB.Where("user_id = ? AND type = ?", userID, LogTypeTopup).First(&log).Error)
	assert.Equal(t, "使用云猫充值卡充值 "+logger.FormatQuota(500)+"，卡密 "+key[:6]+"******", log.Content)
	assert.NotContains(t, log.Content, key)
	assert.NotContains(t, log.Other, key)
	assert.Contains(t, log.Other, `"key":"Topped up {{quota}} with a Yunmao top-up card, code {{code}}"`,
		"the console still translates the English key")
}

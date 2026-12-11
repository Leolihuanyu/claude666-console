package model

import (
	"cmp"
	"slices"
	"strconv"
	"strings"

	"github.com/QuantumNous/new-api/common"

	"github.com/shopspring/decimal"
	"gorm.io/gorm"
)

// CardRedemptionPrefix marks redemption codes sold in the 云猫 card shop
// (named catfk-<face value>-<date>). Their face value is money the customer
// paid, at 1 CNY per quota unit, so they count as paid top-ups on the
// billing page; other codes are gifts or compensation and only add credit.
const CardRedemptionPrefix = "catfk-"

// Payment methods of redeemed codes in the console's top-up records. They
// never reach top_ups, so no top_ups rule (first top-up bonus, referral,
// partner commission) can mistake a code for a money top-up.
const (
	TopUpRecordMethodCard       = "card"
	TopUpRecordMethodRedemption = "redemption"
)

// TopUpRecord is one line of a customer's top-up records: a top-up order or
// a redeemed code, merged at read time.
type TopUpRecord struct {
	// Id is unique across both sources ("t<top-up id>" / "r<redemption id>").
	Id            string `json:"id"`
	TradeNo       string `json:"trade_no"`
	PaymentMethod string `json:"payment_method"`
	// Money is the CNY paid; nil when the line moved no known money (a
	// redemption code that is not a card).
	Money *float64 `json:"money"`
	// Amount is the credit in quota units, without BonusQuota.
	Amount       float64 `json:"amount"`
	BonusQuota   int     `json:"bonus_quota"`
	Status       string  `json:"status"`
	CreateTime   int64   `json:"create_time"`
	CompleteTime int64   `json:"complete_time"`
}

func (r *TopUpRecord) time() int64 {
	if r.CompleteTime > 0 {
		return r.CompleteTime
	}
	return r.CreateTime
}

// maskRedemptionKey keeps the first characters of a code so the customer can
// match a line with the code they bought, without showing the whole key.
func maskRedemptionKey(key string) string {
	const shown = 6
	if len(key) <= shown {
		return strings.Repeat("*", len(key))
	}
	return key[:shown] + "******"
}

// quotaUnits converts stored quota to quota units (1 unit = 1 积分 = ¥1 for
// cards), rounded to the fen.
func quotaUnits(quota int64) float64 {
	if common.QuotaPerUnit <= 0 {
		return 0
	}
	units, _ := decimal.NewFromInt(quota).Div(decimal.NewFromFloat(common.QuotaPerUnit)).Round(2).Float64()
	return units
}

func redemptionRecord(r *Redemption) *TopUpRecord {
	units := quotaUnits(int64(r.Quota))
	record := &TopUpRecord{
		Id:            "r" + strconv.Itoa(r.Id),
		TradeNo:       maskRedemptionKey(r.Key),
		PaymentMethod: TopUpRecordMethodRedemption,
		Amount:        units,
		Status:        common.TopUpStatusSuccess,
		CreateTime:    r.RedeemedTime,
		CompleteTime:  r.RedeemedTime,
	}
	if strings.HasPrefix(r.Name, CardRedemptionPrefix) {
		record.PaymentMethod = TopUpRecordMethodCard
		record.Money = &units
	}
	return record
}

func topUpRecord(t *TopUp) *TopUpRecord {
	money := t.Money
	return &TopUpRecord{
		Id:            "t" + strconv.Itoa(t.Id),
		TradeNo:       t.TradeNo,
		PaymentMethod: t.PaymentMethod,
		Money:         &money,
		Amount:        float64(t.Amount),
		BonusQuota:    t.BonusQuota,
		Status:        t.Status,
		CreateTime:    t.CreateTime,
		CompleteTime:  t.CompleteTime,
	}
}

// GetUserTopUpRecords lists a user's top-up orders and redeemed codes of the
// top-up query window, newest first (completion time, else creation time),
// paginated over both together. Each source is read up to the end of the
// requested page and the two lists are merged; the window keeps that small.
// Codes are read with Unscoped so a code an admin deleted after it was used
// still shows.
func GetUserTopUpRecords(userId int, pageInfo *common.PageInfo) ([]*TopUpRecord, int64, error) {
	cutoff := topUpQueryCutoff()
	need := pageInfo.GetStartIdx() + pageInfo.GetPageSize()

	// Session makes each query below start from these conditions alone.
	topUps := DB.Model(&TopUp{}).Where("user_id = ? AND create_time >= ?", userId, cutoff).Session(&gorm.Session{})
	redemptions := DB.Unscoped().Model(&Redemption{}).
		Where("used_user_id = ? AND status = ? AND redeemed_time >= ?", userId, common.RedemptionCodeStatusUsed, cutoff).
		Session(&gorm.Session{})

	var topUpTotal, redemptionTotal int64
	if err := topUps.Count(&topUpTotal).Error; err != nil {
		return nil, 0, err
	}
	if err := redemptions.Count(&redemptionTotal).Error; err != nil {
		return nil, 0, err
	}

	var orders []*TopUp
	if err := topUps.Order("CASE WHEN complete_time > 0 THEN complete_time ELSE create_time END DESC, id DESC").
		Limit(need).Find(&orders).Error; err != nil {
		return nil, 0, err
	}
	var codes []*Redemption
	if err := redemptions.Order("redeemed_time DESC, id DESC").Limit(need).Find(&codes).Error; err != nil {
		return nil, 0, err
	}

	records := make([]*TopUpRecord, 0, len(orders)+len(codes))
	for _, order := range orders {
		records = append(records, topUpRecord(order))
	}
	for _, code := range codes {
		records = append(records, redemptionRecord(code))
	}
	// Stable, so equal times keep orders before codes and each source's order.
	slices.SortStableFunc(records, func(a, b *TopUpRecord) int {
		return cmp.Compare(b.time(), a.time())
	})

	start := min(pageInfo.GetStartIdx(), len(records))
	end := min(start+pageInfo.GetPageSize(), len(records))
	return records[start:end], topUpTotal + redemptionTotal, nil
}

// UserRedeemedTotals is what a user's redeemed codes added, all time, in quota
// units: CardPaid is card face value (CNY), OtherCredits the other codes.
type UserRedeemedTotals struct {
	CardPaid     float64
	OtherCredits float64
}

// GetUserRedeemedTotals sums a user's redeemed codes for the billing page's
// totals. It is display only: commission, referral and first top-up rules
// read top_ups and never this.
func GetUserRedeemedTotals(userId int) (UserRedeemedTotals, error) {
	base := DB.Unscoped().Model(&Redemption{}).
		Where("used_user_id = ? AND status = ?", userId, common.RedemptionCodeStatusUsed).
		Session(&gorm.Session{})
	var cardQuota, allQuota int64
	if err := base.Where("name LIKE ?", CardRedemptionPrefix+"%").
		Select("COALESCE(SUM(quota), 0)").Scan(&cardQuota).Error; err != nil {
		return UserRedeemedTotals{}, err
	}
	if err := base.Select("COALESCE(SUM(quota), 0)").Scan(&allQuota).Error; err != nil {
		return UserRedeemedTotals{}, err
	}
	totals := UserRedeemedTotals{
		CardPaid:     quotaUnits(cardQuota),
		OtherCredits: quotaUnits(allQuota - cardQuota),
	}
	return totals, nil
}

package model

import (
	"errors"
	"time"

	"github.com/QuantumNous/new-api/common"

	"github.com/shopspring/decimal"
	"gorm.io/gorm"
)

// Claude服务站: USDT top-up through a self-hosted epusdt. The top_ups row
// stays the order of record (CNY Money, bonuses, partner commission); this
// table keeps what epusdt said about it, for the crypto top-up page, the
// active status query and reconciliation against the chain. Rolling back to
// a version without USDT leaves the table unused.

const (
	PaymentProviderUsdt = "usdt"
	// PaymentMethodUsdtPrefix + network (tron, binance, polygon, plasma) is
	// the payment method; the records show it as "USDT（TRON）".
	PaymentMethodUsdtPrefix = "usdt_"
)

// ErrUsdtOrderMismatch means a signed epusdt callback names a different
// epusdt trade than the one created for our order.
var ErrUsdtOrderMismatch = errors.New("usdt order does not match")

// UsdtOrder is epusdt's side of a USDT top-up, one per top_ups.trade_no.
type UsdtOrder struct {
	Id      int    `json:"id"`
	TradeNo string `json:"trade_no" gorm:"type:varchar(64);uniqueIndex"`
	UserId  int    `json:"user_id" gorm:"index"`
	// EpusdtTradeId is epusdt's trade_id, the key of its cashier and status.
	EpusdtTradeId string `json:"epusdt_trade_id" gorm:"type:varchar(64);index"`
	// Network is the one the customer chose; PaidNetwork the one the callback
	// reports (the cashier lets the customer switch).
	Network     string `json:"network" gorm:"type:varchar(32)"`
	PaidNetwork string `json:"paid_network" gorm:"type:varchar(32)"`
	// ActualAmount is the USDT to pay as epusdt fixed it, decimal text so no
	// float rounding creeps into reconciliation.
	ActualAmount       string `json:"actual_amount" gorm:"type:varchar(32)"`
	ReceiveAddress     string `json:"receive_address" gorm:"type:varchar(128)"`
	PaymentUrl         string `json:"payment_url" gorm:"type:varchar(512)"`
	BlockTransactionId string `json:"block_transaction_id" gorm:"type:varchar(128)"`
	ExpirationTime     int64  `json:"expiration_time"`
	// LastQueryTime is when the console last asked epusdt for the status.
	LastQueryTime int64 `json:"-"`
	CreateTime    int64 `json:"create_time"`
}

func (UsdtOrder) TableName() string {
	return "usdt_orders"
}

// CreateUsdtTopUp stores the pending top-up and its epusdt order together.
func CreateUsdtTopUp(topUp *TopUp, order *UsdtOrder) error {
	return DB.Transaction(func(tx *gorm.DB) error {
		if err := tx.Create(topUp).Error; err != nil {
			return err
		}
		return tx.Create(order).Error
	})
}

// UsdtPayment is a signed epusdt callback (or a trusted status query) saying
// the order is paid. Amount is the CNY order amount epusdt holds.
type UsdtPayment struct {
	TradeNo            string
	EpusdtTradeId      string
	Amount             decimal.Decimal
	ActualAmount       string
	Network            string
	BlockTransactionId string
}

// RechargeUsdt credits a paid USDT order with the same bonuses as Alipay. It
// is safe to call again for the same payment: the second call reports
// alreadyDone and credits nothing.
//
// A pending order whose cashier has expired is still credited: epusdt only
// reports it paid after an admin verified a late transfer by hash.
func RechargeUsdt(payment UsdtPayment, bonus TopUpBonus, callerIp string) (alreadyDone bool, err error) {
	return settlePaidTopUp(payment.TradeNo, paidTopUp{
		Provider:     PaymentProviderUsdt,
		ProviderName: "USDT",
		Paid:         payment.Amount,
		BeforeCredit: func(tx *gorm.DB, topUp *TopUp) error {
			var order UsdtOrder
			if err := tx.Where("trade_no = ?", topUp.TradeNo).First(&order).Error; err != nil {
				if errors.Is(err, gorm.ErrRecordNotFound) {
					return ErrUsdtOrderMismatch
				}
				return err
			}
			if order.EpusdtTradeId != payment.EpusdtTradeId {
				return ErrUsdtOrderMismatch
			}
			network := payment.Network
			if network == "" {
				network = order.Network
			}
			updates := map[string]any{"paid_network": network, "block_transaction_id": payment.BlockTransactionId}
			if payment.ActualAmount != "" {
				updates["actual_amount"] = payment.ActualAmount
			}
			if err := tx.Model(&order).Updates(updates).Error; err != nil {
				return err
			}
			topUp.PaymentMethod = PaymentMethodUsdtPrefix + network
			return nil
		},
	}, bonus, callerIp)
}

// UsdtOrderView is one of a user's USDT orders as the crypto top-up page
// shows it. Status is success, pending, expired (the cashier closed without
// payment; a late verified payment can still complete it) or failed.
type UsdtOrderView struct {
	TradeNo        string  `json:"trade_no"`
	Status         string  `json:"status"`
	Amount         int64   `json:"amount"`
	Money          float64 `json:"money"`
	BonusQuota     int     `json:"bonus_quota"`
	Network        string  `json:"network"`
	ActualAmount   string  `json:"actual_amount"`
	PaymentUrl     string  `json:"payment_url,omitempty"`
	BlockTxId      string  `json:"block_transaction_id,omitempty"`
	ExpirationTime int64   `json:"expiration_time"`
	CreateTime     int64   `json:"create_time"`
	CompleteTime   int64   `json:"complete_time"`
}

// Status values of UsdtOrderView besides the TopUpResult ones.
const TopUpResultExpired = "expired"

func usdtOrderView(topUp *TopUp, order *UsdtOrder, now int64) *UsdtOrderView {
	view := &UsdtOrderView{
		TradeNo:        topUp.TradeNo,
		Amount:         topUp.Amount,
		Money:          topUp.Money,
		BonusQuota:     topUp.BonusQuota,
		Network:        order.Network,
		ActualAmount:   order.ActualAmount,
		BlockTxId:      order.BlockTransactionId,
		ExpirationTime: order.ExpirationTime,
		CreateTime:     topUp.CreateTime,
		CompleteTime:   topUp.CompleteTime,
	}
	if order.PaidNetwork != "" {
		view.Network = order.PaidNetwork
	}
	switch topUp.Status {
	case common.TopUpStatusSuccess:
		view.Status = TopUpResultSuccess
	case common.TopUpStatusPending:
		view.Status = TopUpResultPending
		if order.ExpirationTime > 0 && now >= order.ExpirationTime {
			view.Status = TopUpResultExpired
		} else {
			view.PaymentUrl = order.PaymentUrl
		}
	default:
		view.Status = TopUpResultFailed
	}
	return view
}

// GetUserUsdtOrders lists a user's USDT orders, newest first.
func GetUserUsdtOrders(userId int, pageInfo *common.PageInfo) ([]*UsdtOrderView, int64, error) {
	base := DB.Model(&TopUp{}).Where("user_id = ? AND payment_provider = ?", userId, PaymentProviderUsdt).Session(&gorm.Session{})
	var total int64
	if err := base.Count(&total).Error; err != nil {
		return nil, 0, err
	}
	var topUps []*TopUp
	if err := base.Order("id DESC").Offset(pageInfo.GetStartIdx()).Limit(pageInfo.GetPageSize()).Find(&topUps).Error; err != nil {
		return nil, 0, err
	}
	tradeNos := make([]string, 0, len(topUps))
	for _, topUp := range topUps {
		tradeNos = append(tradeNos, topUp.TradeNo)
	}
	var orders []*UsdtOrder
	if len(tradeNos) > 0 {
		if err := DB.Where("trade_no IN ?", tradeNos).Find(&orders).Error; err != nil {
			return nil, 0, err
		}
	}
	byTradeNo := make(map[string]*UsdtOrder, len(orders))
	for _, order := range orders {
		byTradeNo[order.TradeNo] = order
	}
	now := time.Now().Unix()
	views := make([]*UsdtOrderView, 0, len(topUps))
	for _, topUp := range topUps {
		order, ok := byTradeNo[topUp.TradeNo]
		if !ok {
			order = &UsdtOrder{}
		}
		views = append(views, usdtOrderView(topUp, order, now))
	}
	return views, total, nil
}

// GetUserUsdtOrder returns one of the user's own USDT orders with its
// epusdt details; another user's order reads as not found (nil, nil).
func GetUserUsdtOrder(userId int, tradeNo string) (*TopUp, *UsdtOrder, error) {
	var topUp TopUp
	err := DB.Where("trade_no = ? AND user_id = ? AND payment_provider = ?", tradeNo, userId, PaymentProviderUsdt).First(&topUp).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, nil, nil
	}
	if err != nil {
		return nil, nil, err
	}
	var order UsdtOrder
	if err := DB.Where("trade_no = ?", tradeNo).First(&order).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return &topUp, &UsdtOrder{}, nil
		}
		return nil, nil, err
	}
	return &topUp, &order, nil
}

// UsdtOrderViewOf builds the page's view of an order loaded by
// GetUserUsdtOrder.
func UsdtOrderViewOf(topUp *TopUp, order *UsdtOrder) *UsdtOrderView {
	return usdtOrderView(topUp, order, time.Now().Unix())
}

// ClaimUsdtStatusQuery marks the order as queried now unless it was queried
// less than minInterval seconds ago, so page polls and the background sweep
// together ask epusdt at most once per interval per order.
func ClaimUsdtStatusQuery(tradeNo string, minInterval int64) (bool, error) {
	now := time.Now().Unix()
	result := DB.Model(&UsdtOrder{}).
		Where("trade_no = ? AND last_query_time <= ?", tradeNo, now-minInterval).
		Update("last_query_time", now)
	return result.RowsAffected == 1, result.Error
}

// PendingUsdtTradeNos lists pending USDT orders created between since and
// until (unix seconds), oldest first, for the background status sweep.
func PendingUsdtTradeNos(since int64, until int64, limit int) ([]string, error) {
	var tradeNos []string
	err := DB.Model(&TopUp{}).
		Where("payment_provider = ? AND status = ? AND create_time >= ? AND create_time <= ?",
			PaymentProviderUsdt, common.TopUpStatusPending, since, until).
		Order("id ASC").Limit(limit).Pluck("trade_no", &tradeNos).Error
	return tradeNos, err
}

// GetUsdtOrderByTradeNo loads the epusdt details of an order of any user.
func GetUsdtOrderByTradeNo(tradeNo string) (*UsdtOrder, error) {
	var order UsdtOrder
	if err := DB.Where("trade_no = ?", tradeNo).First(&order).Error; err != nil {
		return nil, err
	}
	return &order, nil
}

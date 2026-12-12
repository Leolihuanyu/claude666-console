package controller

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"slices"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/logger"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting"
	"github.com/QuantumNous/new-api/setting/operation_setting"

	"github.com/bytedance/gopkg/util/gopool"
	"github.com/gin-gonic/gin"
	"github.com/shopspring/decimal"
)

// Claude服务站: USDT top-up through a self-hosted epusdt, GMPay API v1
// (create-transaction + signed JSON callback, callback_version 2 so the
// callback names the network actually paid on). Customers order credits in
// CNY like Alipay; epusdt converts with its fixed rate and shows the exact
// USDT amount in its cashier.

// epusdt order states (src/model/mdb/orders_mdb.go).
const (
	epusdtStatusWaitPay = 1
	epusdtStatusPaid    = 2
)

const (
	// usdtQueryInterval is the shortest gap between two status queries of
	// one order (page polls and the sweep share it).
	usdtQueryInterval        = 20
	usdtExpiredQueryInterval = 600
	// usdtSweepWindow is how far back the sweep looks for pending orders. It
	// covers the 15-minute cashier plus late transfers an admin verifies.
	usdtSweepWindow = 24 * time.Hour
	usdtSweepTick   = 2 * time.Minute
)

var usdtHTTPClient = &http.Client{Timeout: 15 * time.Second}

// isUsdtTopUpEnabled gates ordering, the callback and the page, like the
// other gateways: nothing works until compliance is confirmed.
func isUsdtTopUpEnabled() bool {
	if !isPaymentComplianceConfirmed() || !setting.UsdtEnabled {
		return false
	}
	return strings.TrimSpace(setting.UsdtGatewayAddress) != "" &&
		strings.TrimSpace(setting.UsdtPid) != "" &&
		strings.TrimSpace(setting.UsdtSecret) != "" &&
		len(setting.GetUsdtNetworks()) > 0
}

// epusdtSignature is epusdt's GMPay signature (src/util/sign/sign.go): the
// fields go through JSON, so numbers are float64 printed without trailing
// zeros; empty values and "signature" are left out; the rest is sorted
// k=v joined by & and signed with HMAC-SHA256, lowercase hex.
func epusdtSignature(fields map[string]any, secret string) (string, error) {
	encoded, err := common.Marshal(fields)
	if err != nil {
		return "", err
	}
	var normalized map[string]any
	if err := common.Unmarshal(encoded, &normalized); err != nil {
		return "", err
	}
	pairs := make([]string, 0, len(normalized))
	for key, value := range normalized {
		if key == "signature" || value == nil {
			continue
		}
		var text string
		switch v := value.(type) {
		case string:
			text = v
		case float64:
			text = strconv.FormatFloat(v, 'f', -1, 64)
		default:
			return "", fmt.Errorf("epusdt signature: unsupported field %s", key)
		}
		if text == "" {
			continue
		}
		pairs = append(pairs, key+"="+text)
	}
	sort.Strings(pairs)
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte(strings.Join(pairs, "&")))
	return hex.EncodeToString(mac.Sum(nil)), nil
}

type epusdtResponse[T any] struct {
	StatusCode int    `json:"status_code"`
	Message    string `json:"message"`
	Data       T      `json:"data"`
}

type epusdtCreatedOrder struct {
	TradeId        string  `json:"trade_id"`
	OrderId        string  `json:"order_id"`
	Amount         float64 `json:"amount"`
	ActualAmount   float64 `json:"actual_amount"`
	ReceiveAddress string  `json:"receive_address"`
	Token          string  `json:"token"`
	Status         int     `json:"status"`
	ExpirationTime int64   `json:"expiration_time"`
	PaymentUrl     string  `json:"payment_url"`
}

// epusdtCheckout is GET /pay/checkout-counter-resp/{trade_id}, the cashier's
// own view of an order: status plus the CNY amount it was created for.
type epusdtCheckout struct {
	TradeId      string  `json:"trade_id"`
	Amount       float64 `json:"amount"`
	ActualAmount float64 `json:"actual_amount"`
	Network      string  `json:"network"`
	Token        string  `json:"token"`
	Status       int     `json:"status"`
}

// isUsdtToken guards against the cashier's "change network or asset": an
// order paid in another token (USDC, TRX) is left for an admin, since only
// USDT has the fixed rate the order was priced at.
func isUsdtToken(token string) bool {
	return strings.EqualFold(strings.TrimSpace(token), "usdt")
}

func usdtGatewayURL(path string) string {
	return strings.TrimRight(strings.TrimSpace(setting.UsdtGatewayAddress), "/") + path
}

func callEpusdt[T any](ctx context.Context, method string, endpoint string, body []byte) (T, error) {
	var zero T
	req, err := http.NewRequestWithContext(ctx, method, endpoint, bytes.NewReader(body))
	if err != nil {
		return zero, err
	}
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	resp, err := usdtHTTPClient.Do(req)
	if err != nil {
		return zero, err
	}
	defer resp.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return zero, err
	}
	var parsed epusdtResponse[T]
	if err := common.Unmarshal(raw, &parsed); err != nil {
		return zero, fmt.Errorf("epusdt http %d: unreadable response", resp.StatusCode)
	}
	if parsed.StatusCode != http.StatusOK {
		return zero, fmt.Errorf("epusdt status_code=%d message=%q", parsed.StatusCode, parsed.Message)
	}
	return parsed.Data, nil
}

// usdtGatewayIsTrusted tells whether a status read from epusdt can settle an
// order without a signature: only over loopback or TLS can nobody else
// answer in epusdt's name.
func usdtGatewayIsTrusted() bool {
	parsed, err := url.Parse(strings.TrimSpace(setting.UsdtGatewayAddress))
	if err != nil {
		return false
	}
	if parsed.Scheme == "https" {
		return true
	}
	host := parsed.Hostname()
	if host == "localhost" {
		return true
	}
	ip := net.ParseIP(host)
	return ip != nil && ip.IsLoopback()
}

// usdtNetworkLabel is how customers know a network: epusdt calls BSC
// "binance".
func usdtNetworkLabel(network string) string {
	switch network {
	case "tron":
		return "TRON"
	case "binance":
		return "BSC"
	case "polygon":
		return "Polygon"
	case "plasma":
		return "Plasma"
	}
	return network
}

type usdtPayRequest struct {
	Amount  int64  `json:"amount"`
	Network string `json:"network"`
}

// usdtPayMoney validates a USDT top-up of amount credits for the user and
// returns the CNY to charge, answering the request itself when it fails.
func usdtPayMoney(c *gin.Context, amount int64) (float64, bool) {
	if !isUsdtTopUpEnabled() {
		paymentError(c, common.NewMessage("USDT top-up is not available"))
		return 0, false
	}
	if amount < int64(setting.UsdtMinTopUp) {
		paymentError(c, common.NewMessage("Top-up amount cannot be less than {{min}}", map[string]any{"min": setting.UsdtMinTopUp}))
		return 0, false
	}
	id := c.GetInt("id")
	if rejectInvalidTopUpQuota(c, id, amount) {
		return 0, false
	}
	group, err := model.GetUserGroup(id, true)
	if err != nil {
		paymentError(c, common.NewMessage("Failed to get the user group"))
		return 0, false
	}
	payMoney := decimal.NewFromFloat(getPayMoney(amount, group)).Round(2)
	if payMoney.LessThan(decimal.NewFromFloat(0.01)) {
		paymentError(c, common.NewMessage("Payment amount is too low"))
		return 0, false
	}
	return payMoney.InexactFloat64(), true
}

func usdtEstimate(payMoney float64) string {
	if setting.UsdtCnyRate <= 0 {
		return ""
	}
	return decimal.NewFromFloat(payMoney).Div(decimal.NewFromFloat(setting.UsdtCnyRate)).StringFixed(2)
}

// RequestUsdtAmount prices a USDT top-up: CNY with tiers and discounts, and
// the USDT estimate at the displayed rate.
func RequestUsdtAmount(c *gin.Context) {
	var req usdtPayRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		paymentError(c, common.NewMessage("Invalid parameters"))
		return
	}
	payMoney, ok := usdtPayMoney(c, req.Amount)
	if !ok {
		return
	}
	c.JSON(http.StatusOK, gin.H{"message": "success", "data": gin.H{
		"money": strconv.FormatFloat(payMoney, 'f', 2, 64),
		"usdt":  usdtEstimate(payMoney),
	}})
}

// RequestUsdtPay creates the order in epusdt and returns its cashier link.
func RequestUsdtPay(c *gin.Context) {
	var req usdtPayRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		paymentError(c, common.NewMessage("Invalid parameters"))
		return
	}
	payMoney, ok := usdtPayMoney(c, req.Amount)
	if !ok {
		return
	}
	network := strings.ToLower(strings.TrimSpace(req.Network))
	if !slices.Contains(setting.GetUsdtNetworks(), network) {
		paymentError(c, common.NewMessage("Unsupported USDT network"))
		return
	}

	ctx := c.Request.Context()
	userId := c.GetInt("id")
	// epusdt keeps order_id to 32 characters.
	tradeNo := fmt.Sprintf("USR%dNO%s%d", userId, common.GetRandomString(6), time.Now().Unix())
	callback := strings.TrimRight(service.GetCallbackAddress(), "/")
	fields := map[string]any{
		"pid":              strings.TrimSpace(setting.UsdtPid),
		"order_id":         tradeNo,
		"currency":         "cny",
		"token":            "usdt",
		"network":          network,
		"amount":           payMoney,
		"notify_url":       callback + "/api/usdt/notify",
		"redirect_url":     paymentReturnPath("/crypto-topup?order=" + url.QueryEscape(tradeNo)),
		"name":             "狮子API 充值 " + operation_setting.FormatQuotaUnits(float64(req.Amount), 0),
		"callback_version": 2,
	}
	signature, err := epusdtSignature(fields, setting.UsdtSecret)
	if err != nil {
		paymentError(c, common.NewMessage("Failed to start payment"))
		return
	}
	fields["signature"] = signature
	body, err := common.Marshal(fields)
	if err != nil {
		paymentError(c, common.NewMessage("Failed to start payment"))
		return
	}
	created, err := callEpusdt[epusdtCreatedOrder](ctx, http.MethodPost, usdtGatewayURL("/payments/gmpay/v1/order/create-transaction"), body)
	if err != nil || created.TradeId == "" || created.PaymentUrl == "" {
		reason := "empty trade_id"
		if err != nil {
			reason = err.Error()
		}
		logger.LogError(ctx, common.LogText("USDT order creation failed user_id=%d trade_no=%s network=%s error=%q", userId, tradeNo, network, reason))
		paymentError(c, common.NewMessage("Failed to start payment"))
		return
	}

	now := time.Now().Unix()
	topUp := &model.TopUp{
		UserId:          userId,
		Amount:          req.Amount,
		Money:           payMoney,
		TradeNo:         tradeNo,
		PaymentMethod:   model.PaymentMethodUsdtPrefix + network,
		PaymentProvider: model.PaymentProviderUsdt,
		CreateTime:      now,
		Status:          common.TopUpStatusPending,
	}
	order := &model.UsdtOrder{
		TradeNo:        tradeNo,
		UserId:         userId,
		EpusdtTradeId:  created.TradeId,
		Network:        network,
		ActualAmount:   decimal.NewFromFloat(created.ActualAmount).String(),
		ReceiveAddress: created.ReceiveAddress,
		PaymentUrl:     created.PaymentUrl,
		ExpirationTime: created.ExpirationTime,
		CreateTime:     now,
	}
	if err := model.CreateUsdtTopUp(topUp, order); err != nil {
		logger.LogError(ctx, common.LogText("USDT failed to save order user_id=%d trade_no=%s epusdt_trade_id=%s error=%q", userId, tradeNo, created.TradeId, err.Error()))
		paymentError(c, common.NewMessage("Failed to create order"))
		return
	}
	logger.LogInfo(ctx, common.LogText("USDT top-up order created user_id=%d trade_no=%s epusdt_trade_id=%s network=%s amount=%d money=%.2f usdt=%s", userId, tradeNo, created.TradeId, network, req.Amount, payMoney, order.ActualAmount))
	common.ApiSuccess(c, model.UsdtOrderViewOf(topUp, order))
}

// usdtNotification is epusdt's GMPay callback body.
type usdtNotification struct {
	Pid                string  `json:"pid"`
	TradeId            string  `json:"trade_id"`
	OrderId            string  `json:"order_id"`
	Amount             float64 `json:"amount"`
	ActualAmount       float64 `json:"actual_amount"`
	Network            string  `json:"network"`
	Token              string  `json:"token"`
	BlockTransactionId string  `json:"block_transaction_id"`
	Status             int     `json:"status"`
	Signature          string  `json:"signature"`
}

// settleUsdtPayment credits a payment epusdt vouched for and reports whether
// the order is now credited (by this call or an earlier one). Anything else
// leaves the order pending: a wrong amount or trade for an admin, a database
// error for epusdt's next retry.
func settleUsdtPayment(ctx context.Context, payment model.UsdtPayment, source string, callerIp string) (settled bool) {
	LockOrder(payment.TradeNo)
	defer UnlockOrder(payment.TradeNo)
	alreadyDone, err := model.RechargeUsdt(payment, topUpBonusFromSettings(), callerIp)
	switch {
	case err == nil && alreadyDone:
		logger.LogInfo(ctx, common.LogText("USDT duplicate settlement ignored trade_no=%s source=%s", payment.TradeNo, source))
		return true
	case err == nil:
		logger.LogInfo(ctx, common.LogText("USDT top-up succeeded trade_no=%s source=%s network=%s tx=%s", payment.TradeNo, source, payment.Network, payment.BlockTransactionId))
		return true
	case errors.Is(err, model.ErrTopUpAmountMismatch), errors.Is(err, model.ErrUsdtOrderMismatch):
		logger.LogError(ctx, common.LogText("USDT settlement rejected trade_no=%s source=%s amount=%s epusdt_trade_id=%s error=%q", payment.TradeNo, source, payment.Amount.String(), payment.EpusdtTradeId, err.Error()))
	case errors.Is(err, model.ErrTopUpNotFound), errors.Is(err, model.ErrPaymentMethodMismatch), errors.Is(err, model.ErrTopUpStatusInvalid):
		logger.LogWarn(ctx, common.LogText("USDT settlement rejected trade_no=%s source=%s error=%q", payment.TradeNo, source, err.Error()))
	default:
		logger.LogError(ctx, common.LogText("USDT settlement failed trade_no=%s source=%s error=%q", payment.TradeNo, source, err.Error()))
	}
	return false
}

// UsdtNotify handles epusdt's signed callback. It answers "ok" only once the
// order is credited, so a callback we did not accept shows as failed in
// epusdt and is retried there (order_notice_max_retry).
func UsdtNotify(c *gin.Context) {
	ctx := c.Request.Context()
	if !isUsdtTopUpEnabled() {
		logger.LogWarn(ctx, common.LogText("USDT notify rejected reason=disabled client_ip=%s", c.ClientIP()))
		c.String(http.StatusOK, "fail")
		return
	}
	raw, err := io.ReadAll(io.LimitReader(c.Request.Body, 64<<10))
	if err != nil {
		c.String(http.StatusOK, "fail")
		return
	}
	var fields map[string]any
	var notice usdtNotification
	if common.Unmarshal(raw, &fields) != nil || common.Unmarshal(raw, &notice) != nil {
		logger.LogWarn(ctx, common.LogText("USDT notify unreadable body client_ip=%s", c.ClientIP()))
		c.String(http.StatusOK, "fail")
		return
	}
	expected, err := epusdtSignature(fields, setting.UsdtSecret)
	if err != nil || !hmac.Equal([]byte(expected), []byte(notice.Signature)) {
		logger.LogWarn(ctx, common.LogText("USDT notify signature verification failed client_ip=%s order_id=%s", c.ClientIP(), notice.OrderId))
		c.String(http.StatusOK, "fail")
		return
	}
	if notice.Pid != strings.TrimSpace(setting.UsdtPid) {
		logger.LogWarn(ctx, common.LogText("USDT notify pid mismatch order_id=%s pid=%s", notice.OrderId, notice.Pid))
		c.String(http.StatusOK, "fail")
		return
	}
	if !isUsdtToken(notice.Token) {
		logger.LogError(ctx, common.LogText("USDT notify rejected reason=token order_id=%s token=%s tx=%s", notice.OrderId, notice.Token, notice.BlockTransactionId))
		c.String(http.StatusOK, "fail")
		return
	}
	if notice.Status != epusdtStatusPaid {
		// epusdt only calls back for paid orders; anything else is ignored.
		c.String(http.StatusOK, "ok")
		return
	}
	payment := model.UsdtPayment{
		TradeNo:            notice.OrderId,
		EpusdtTradeId:      notice.TradeId,
		Amount:             decimal.NewFromFloat(notice.Amount),
		ActualAmount:       decimal.NewFromFloat(notice.ActualAmount).String(),
		Network:            strings.ToLower(notice.Network),
		BlockTransactionId: notice.BlockTransactionId,
	}
	if !settleUsdtPayment(ctx, payment, "notify", c.ClientIP()) {
		c.String(http.StatusOK, "fail")
		return
	}
	c.String(http.StatusOK, "ok")
}

// queryUsdtOrder asks epusdt about a pending order whose callback may have
// been lost and settles it when epusdt says it is paid. The answer is not
// signed, so it is trusted only from a loopback or TLS address.
func queryUsdtOrder(ctx context.Context, tradeNo string) {
	if !isUsdtTopUpEnabled() || !usdtGatewayIsTrusted() {
		return
	}
	order, err := model.GetUsdtOrderByTradeNo(tradeNo)
	if err != nil || order.EpusdtTradeId == "" {
		return
	}
	// After the cashier closes only an admin's late verification can pay
	// the order, so it is asked about less often.
	interval := int64(usdtQueryInterval)
	if order.ExpirationTime > 0 && time.Now().Unix() > order.ExpirationTime {
		interval = usdtExpiredQueryInterval
	}
	claimed, err := model.ClaimUsdtStatusQuery(tradeNo, interval)
	if err != nil || !claimed {
		return
	}
	checkout, err := callEpusdt[epusdtCheckout](ctx, http.MethodGet, usdtGatewayURL("/pay/checkout-counter-resp/"+url.PathEscape(order.EpusdtTradeId)), nil)
	if err != nil {
		logger.LogWarn(ctx, common.LogText("USDT status query failed trade_no=%s error=%q", tradeNo, err.Error()))
		return
	}
	if checkout.Status != epusdtStatusPaid || checkout.TradeId != order.EpusdtTradeId || !isUsdtToken(checkout.Token) {
		return
	}
	settleUsdtPayment(ctx, model.UsdtPayment{
		TradeNo:       tradeNo,
		EpusdtTradeId: checkout.TradeId,
		Amount:        decimal.NewFromFloat(checkout.Amount),
		Network:       strings.ToLower(checkout.Network),
	}, "query", "")
}

// GetUsdtOrders lists the caller's USDT orders for the crypto top-up page.
func GetUsdtOrders(c *gin.Context) {
	pageInfo := common.GetPageQuery(c)
	orders, total, err := model.GetUserUsdtOrders(c.GetInt("id"), pageInfo)
	if err != nil {
		common.ApiErrorT(c, "Failed to load the order")
		return
	}
	pageInfo.SetTotal(int(total))
	pageInfo.SetItems(orders)
	common.ApiSuccess(c, pageInfo)
}

// GetUsdtOrder returns one of the caller's USDT orders. While it is pending,
// epusdt is asked first, so the page sees a payment whose callback was lost.
func GetUsdtOrder(c *gin.Context) {
	tradeNo := strings.TrimSpace(c.Param("trade_no"))
	if tradeNo == "" || len(tradeNo) > 64 {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	userId := c.GetInt("id")
	topUp, order, err := model.GetUserUsdtOrder(userId, tradeNo)
	if err == nil && topUp != nil && topUp.Status == common.TopUpStatusPending {
		queryUsdtOrder(c.Request.Context(), tradeNo)
		topUp, order, err = model.GetUserUsdtOrder(userId, tradeNo)
	}
	if err != nil {
		common.ApiErrorT(c, "Failed to load the order")
		return
	}
	if topUp == nil {
		common.ApiErrorT(c, "Order not found")
		return
	}
	common.ApiSuccess(c, model.UsdtOrderViewOf(topUp, order))
}

var usdtSweepOnce sync.Once

// StartUsdtStatusSweep queries epusdt about recent pending USDT orders every
// few minutes on the master node, so a lost callback is recovered even when
// the customer never comes back to the page.
func StartUsdtStatusSweep() {
	usdtSweepOnce.Do(func() {
		if !common.IsMasterNode {
			return
		}
		gopool.Go(func() {
			ticker := time.NewTicker(usdtSweepTick)
			defer ticker.Stop()
			for range ticker.C {
				if !isUsdtTopUpEnabled() || !usdtGatewayIsTrusted() {
					continue
				}
				now := time.Now()
				// Orders younger than a minute are still being paid.
				tradeNos, err := model.PendingUsdtTradeNos(now.Add(-usdtSweepWindow).Unix(), now.Add(-time.Minute).Unix(), 200)
				if err != nil {
					common.SysError(common.LogText("USDT status sweep failed: %s", err.Error()))
					continue
				}
				for _, tradeNo := range tradeNos {
					queryUsdtOrder(context.Background(), tradeNo)
				}
			}
		})
	})
}

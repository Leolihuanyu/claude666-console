package controller

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

const usdtTestSecret = "epusdt-secret"

func setupUsdtTest(t *testing.T, gateway string) {
	t.Helper()
	confirmPaymentComplianceForTest(t)

	original := []any{setting.UsdtEnabled, setting.UsdtGatewayAddress, setting.UsdtPid, setting.UsdtSecret, setting.UsdtMinTopUp, setting.UsdtNetworks, setting.AlipayFirstTopUpBonus}
	t.Cleanup(func() {
		setting.UsdtEnabled = original[0].(bool)
		setting.UsdtGatewayAddress = original[1].(string)
		setting.UsdtPid = original[2].(string)
		setting.UsdtSecret = original[3].(string)
		setting.UsdtMinTopUp = original[4].(int)
		setting.UsdtNetworks = original[5].(string)
		setting.AlipayFirstTopUpBonus = original[6].(float64)
	})
	setting.UsdtEnabled = true
	setting.UsdtGatewayAddress = gateway
	setting.UsdtPid = "1000"
	setting.UsdtSecret = usdtTestSecret
	setting.UsdtMinTopUp = 50
	setting.UsdtNetworks = "tron,binance,polygon,plasma"
	setting.AlipayFirstTopUpBonus = 4

	// The full startup migration, so the pay request can read the user's
	// group like in production: a fresh SQLite file, or the MySQL /
	// PostgreSQL database in USDT_TEST_SQL_DSN (emptied first).
	previousDB, previousLogDB, previousRedis, previousQuotaPerUnit, previousPath, previousMaster := model.DB, model.LOG_DB, common.RedisEnabled, common.QuotaPerUnit, common.SQLitePath, common.IsMasterNode
	dsn := os.Getenv("USDT_TEST_SQL_DSN")
	t.Setenv("SQL_DSN", dsn)
	common.SQLitePath = filepath.Join(t.TempDir(), "usdt.db")
	common.IsMasterNode = true
	require.NoError(t, model.InitDB())
	common.IsMasterNode = previousMaster
	if dsn != "" {
		for _, table := range []string{"usdt_orders", "top_ups", "logs", "users"} {
			require.NoError(t, model.DB.Exec("DELETE FROM "+table).Error)
		}
	}
	model.LOG_DB, common.RedisEnabled, common.QuotaPerUnit = model.DB, false, 500000
	t.Cleanup(func() {
		if sqlDB, err := model.DB.DB(); err == nil {
			_ = sqlDB.Close()
		}
		model.DB, model.LOG_DB, common.RedisEnabled, common.QuotaPerUnit, common.SQLitePath = previousDB, previousLogDB, previousRedis, previousQuotaPerUnit, previousPath
	})
}

// createUsdtOrderForTest stores a pending 50-credit order of ¥50 whose
// epusdt trade is "EP-<tradeNo>".
func createUsdtOrderForTest(t *testing.T, userId int, tradeNo string, expiresAt int64) {
	t.Helper()
	require.NoError(t, model.CreateUsdtTopUp(&model.TopUp{
		UserId: userId, Amount: 50, Money: 50, TradeNo: tradeNo,
		PaymentMethod: model.PaymentMethodUsdtPrefix + "tron", PaymentProvider: model.PaymentProviderUsdt,
		CreateTime: time.Now().Unix(), Status: common.TopUpStatusPending,
	}, &model.UsdtOrder{
		TradeNo: tradeNo, UserId: userId, EpusdtTradeId: "EP-" + tradeNo, Network: "tron",
		ActualAmount: "7.14", ExpirationTime: expiresAt, CreateTime: time.Now().Unix(),
	}))
}

func createUsdtTestUser(t *testing.T, name string) *model.User {
	t.Helper()
	user := &model.User{Username: name, Password: "unused", Status: common.UserStatusEnabled, Group: "default", AffCode: name}
	require.NoError(t, model.DB.Create(user).Error)
	return user
}

func signedUsdtNotification(t *testing.T, secret string, fields map[string]any) string {
	t.Helper()
	signature, err := epusdtSignature(fields, secret)
	require.NoError(t, err)
	fields["signature"] = signature
	body, err := common.Marshal(fields)
	require.NoError(t, err)
	return string(body)
}

func paidUsdtNotification(tradeNo string, amount float64) map[string]any {
	return map[string]any{
		"pid": "1000", "trade_id": "EP-" + tradeNo, "order_id": tradeNo,
		"amount": amount, "actual_amount": 7.14, "receive_address": "TTestAddress",
		"token": "USDT", "block_transaction_id": "0xhash-" + tradeNo, "status": 2, "network": "binance",
	}
}

func postUsdtNotify(body string) string {
	gin.SetMode(gin.TestMode)
	recorder := httptest.NewRecorder()
	ctx, _ := gin.CreateTestContext(recorder)
	ctx.Request = httptest.NewRequest(http.MethodPost, "/api/usdt/notify", strings.NewReader(body))
	ctx.Request.Header.Set("Content-Type", "application/json")
	UsdtNotify(ctx)
	return recorder.Body.String()
}

func TestEpusdtSignatureMatchesGatewayCanonicalForm(t *testing.T) {
	// Expected value computed outside Go: HMAC-SHA256("epusdt-secret",
	// "actual_amount=7.22&amount=50.5&block_transaction_id=abc&network=tron&order_id=USR1NOTEST&pid=1000&status=2&trade_id=T1").
	signature, err := epusdtSignature(map[string]any{
		"pid": "1000", "trade_id": "T1", "order_id": "USR1NOTEST", "amount": 50.5, "actual_amount": 7.22,
		"network": "tron", "block_transaction_id": "abc", "status": 2,
		"receive_address": "", "signature": "ignored",
	}, usdtTestSecret)
	require.NoError(t, err)
	assert.Equal(t, "7653cc1ea9b0e42c010dfaad43feb417dd9236329a0ca7d94d604a71f15c8b9f", signature)
}

func TestUsdtNotifyCreditsOnceWithFirstTopUpBonus(t *testing.T) {
	setupUsdtTest(t, "http://127.0.0.1:8000")
	user := createUsdtTestUser(t, "usdt-notify")
	createUsdtOrderForTest(t, user.Id, "USR1NOUSDTONE", time.Now().Add(15*time.Minute).Unix())

	body := signedUsdtNotification(t, usdtTestSecret, paidUsdtNotification("USR1NOUSDTONE", 50))
	assert.Equal(t, "ok", postUsdtNotify(body))
	assert.Equal(t, "ok", postUsdtNotify(body), "a repeated callback is acknowledged")

	assert.Equal(t, (50+4)*500000, userQuotaForAlipayTest(t, user.Id), "credited once, first top-up bonus included")
	topUp := model.GetTopUpByTradeNo("USR1NOUSDTONE")
	assert.Equal(t, common.TopUpStatusSuccess, topUp.Status)
	assert.Equal(t, "usdt_binance", topUp.PaymentMethod, "the network actually paid on is recorded")
	order, err := model.GetUsdtOrderByTradeNo("USR1NOUSDTONE")
	require.NoError(t, err)
	assert.Equal(t, "0xhash-USR1NOUSDTONE", order.BlockTransactionId)
}

func TestUsdtNotifyRejectsForgedMismatchedOrStaleCallbacks(t *testing.T) {
	setupUsdtTest(t, "http://127.0.0.1:8000")
	user := createUsdtTestUser(t, "usdt-reject")
	createUsdtOrderForTest(t, user.Id, "USR1NOUSDTBAD", time.Now().Add(15*time.Minute).Unix())

	forged := signedUsdtNotification(t, "not-the-secret", paidUsdtNotification("USR1NOUSDTBAD", 50))
	assert.Equal(t, "fail", postUsdtNotify(forged))

	tampered := signedUsdtNotification(t, usdtTestSecret, paidUsdtNotification("USR1NOUSDTBAD", 50))
	tampered = strings.Replace(tampered, `"amount":50`, `"amount":5000`, 1)
	assert.Equal(t, "fail", postUsdtNotify(tampered), "a field changed after signing breaks the signature")

	assert.Equal(t, "fail", postUsdtNotify(signedUsdtNotification(t, usdtTestSecret, paidUsdtNotification("USR1NOUSDTBAD", 49.99))), "signed but short amount")

	otherTrade := paidUsdtNotification("USR1NOUSDTBAD", 50)
	otherTrade["trade_id"] = "EP-SOMETHING-ELSE"
	assert.Equal(t, "fail", postUsdtNotify(signedUsdtNotification(t, usdtTestSecret, otherTrade)), "signed but for another epusdt trade")

	otherToken := paidUsdtNotification("USR1NOUSDTBAD", 50)
	otherToken["token"] = "USDC"
	assert.Equal(t, "fail", postUsdtNotify(signedUsdtNotification(t, usdtTestSecret, otherToken)), "paid in another token after switching in the cashier")

	otherPid := paidUsdtNotification("USR1NOUSDTBAD", 50)
	otherPid["pid"] = "2000"
	assert.Equal(t, "fail", postUsdtNotify(signedUsdtNotification(t, usdtTestSecret, otherPid)))

	assert.Equal(t, 0, userQuotaForAlipayTest(t, user.Id))
	assert.Equal(t, common.TopUpStatusPending, model.GetTopUpByTradeNo("USR1NOUSDTBAD").Status)

	// The local order was closed (e.g. by an admin): even a valid callback
	// does not credit it.
	createUsdtOrderForTest(t, user.Id, "USR1NOUSDTCLOSED", time.Now().Add(15*time.Minute).Unix())
	require.NoError(t, model.DB.Model(&model.TopUp{}).Where("trade_no = ?", "USR1NOUSDTCLOSED").Update("status", common.TopUpStatusExpired).Error)
	assert.Equal(t, "fail", postUsdtNotify(signedUsdtNotification(t, usdtTestSecret, paidUsdtNotification("USR1NOUSDTCLOSED", 50))))
	assert.Equal(t, 0, userQuotaForAlipayTest(t, user.Id))

	setting.UsdtEnabled = false
	createUsdtOrderForTest(t, user.Id, "USR1NOUSDTOFF", time.Now().Add(15*time.Minute).Unix())
	assert.Equal(t, "fail", postUsdtNotify(signedUsdtNotification(t, usdtTestSecret, paidUsdtNotification("USR1NOUSDTOFF", 50))), "disabled")
	assert.Equal(t, 0, userQuotaForAlipayTest(t, user.Id))
}

func TestUsdtNotifyCreditsPaymentVerifiedAfterCashierExpired(t *testing.T) {
	setupUsdtTest(t, "http://127.0.0.1:8000")
	user := createUsdtTestUser(t, "usdt-late")
	createUsdtOrderForTest(t, user.Id, "USR1NOUSDTLATE", time.Now().Add(-time.Hour).Unix())

	topUp, order, err := model.GetUserUsdtOrder(user.Id, "USR1NOUSDTLATE")
	require.NoError(t, err)
	view := model.UsdtOrderViewOf(topUp, order)
	assert.Equal(t, model.TopUpResultExpired, view.Status)
	assert.Empty(t, view.PaymentUrl, "an expired cashier is not offered again")

	// epusdt calls back only after an admin verified the late transfer.
	assert.Equal(t, "ok", postUsdtNotify(signedUsdtNotification(t, usdtTestSecret, paidUsdtNotification("USR1NOUSDTLATE", 50))))
	assert.Equal(t, (50+4)*500000, userQuotaForAlipayTest(t, user.Id))
}

func TestUsdtAndAlipayShareOneFirstTopUp(t *testing.T) {
	setupUsdtTest(t, "http://127.0.0.1:8000")

	usdtFirst := createUsdtTestUser(t, "usdt-first")
	createUsdtOrderForTest(t, usdtFirst.Id, "USR1NOUSDTFIRST", time.Now().Add(15*time.Minute).Unix())
	require.NoError(t, (&model.TopUp{
		UserId: usdtFirst.Id, Amount: 50, Money: 50, TradeNo: "ALIPAYAFTERUSDT", PaymentMethod: model.PaymentMethodAlipay,
		PaymentProvider: model.PaymentProviderAlipay, CreateTime: time.Now().Unix(), Status: common.TopUpStatusPending,
	}).Insert())
	assert.Equal(t, "ok", postUsdtNotify(signedUsdtNotification(t, usdtTestSecret, paidUsdtNotification("USR1NOUSDTFIRST", 50))))
	_, err := model.RechargeAlipay("ALIPAYAFTERUSDT", "50.00", topUpBonusFromSettings(), "127.0.0.1")
	require.NoError(t, err)
	assert.Equal(t, (50+4+50)*500000, userQuotaForAlipayTest(t, usdtFirst.Id), "the Alipay order after a USDT first top-up gets no bonus")

	alipayFirst := createUsdtTestUser(t, "alipay-first")
	require.NoError(t, (&model.TopUp{
		UserId: alipayFirst.Id, Amount: 50, Money: 50, TradeNo: "ALIPAYBEFOREUSDT", PaymentMethod: model.PaymentMethodAlipay,
		PaymentProvider: model.PaymentProviderAlipay, CreateTime: time.Now().Unix(), Status: common.TopUpStatusPending,
	}).Insert())
	createUsdtOrderForTest(t, alipayFirst.Id, "USR1NOUSDTSECOND", time.Now().Add(15*time.Minute).Unix())
	_, err = model.RechargeAlipay("ALIPAYBEFOREUSDT", "50.00", topUpBonusFromSettings(), "127.0.0.1")
	require.NoError(t, err)
	assert.Equal(t, "ok", postUsdtNotify(signedUsdtNotification(t, usdtTestSecret, paidUsdtNotification("USR1NOUSDTSECOND", 50))))
	assert.Equal(t, (50+4+50)*500000, userQuotaForAlipayTest(t, alipayFirst.Id), "the USDT order after an Alipay first top-up gets no bonus")
}

func TestRequestUsdtPayCreatesSignedEpusdtOrder(t *testing.T) {
	var received map[string]any
	gateway := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		require.Equal(t, "/payments/gmpay/v1/order/create-transaction", r.URL.Path)
		require.NoError(t, common.DecodeJson(r.Body, &received))
		_, _ = w.Write([]byte(`{"status_code":200,"message":"success","data":{"trade_id":"EP-CREATED","order_id":"x","amount":100,"actual_amount":14.29,"receive_address":"TAddr","token":"USDT","status":1,"expiration_time":1999999999,"payment_url":"https://pay.example/pay/checkout-counter/EP-CREATED"}}`))
	}))
	defer gateway.Close()
	setupUsdtTest(t, gateway.URL)
	user := createUsdtTestUser(t, "usdt-pay")

	gin.SetMode(gin.TestMode)
	recorder := httptest.NewRecorder()
	ctx, _ := gin.CreateTestContext(recorder)
	ctx.Request = httptest.NewRequest(http.MethodPost, "/api/user/usdt/pay", strings.NewReader(`{"amount":100,"network":"polygon"}`))
	ctx.Request.Header.Set("Content-Type", "application/json")
	ctx.Set("id", user.Id)
	RequestUsdtPay(ctx)

	require.Contains(t, recorder.Body.String(), `"success":true`, recorder.Body.String())
	signature, err := epusdtSignature(received, usdtTestSecret)
	require.NoError(t, err)
	assert.Equal(t, signature, received["signature"])
	assert.Equal(t, "cny", received["currency"])
	assert.Equal(t, "usdt", received["token"])
	assert.Equal(t, "polygon", received["network"])
	assert.Equal(t, float64(2), received["callback_version"])
	assert.True(t, strings.HasSuffix(received["notify_url"].(string), "/api/usdt/notify"))
	assert.LessOrEqual(t, len(received["order_id"].(string)), 32)

	topUp, order, err := model.GetUserUsdtOrder(user.Id, received["order_id"].(string))
	require.NoError(t, err)
	require.NotNil(t, topUp)
	assert.Equal(t, common.TopUpStatusPending, topUp.Status)
	assert.Equal(t, "usdt_polygon", topUp.PaymentMethod)
	assert.Equal(t, "EP-CREATED", order.EpusdtTradeId)
	assert.Equal(t, "14.29", order.ActualAmount)

	for _, body := range []string{`{"amount":49,"network":"tron"}`, `{"amount":100,"network":"ethereum"}`} {
		recorder = httptest.NewRecorder()
		ctx, _ = gin.CreateTestContext(recorder)
		ctx.Request = httptest.NewRequest(http.MethodPost, "/api/user/usdt/pay", strings.NewReader(body))
		ctx.Request.Header.Set("Content-Type", "application/json")
		ctx.Set("id", user.Id)
		RequestUsdtPay(ctx)
		assert.Contains(t, recorder.Body.String(), `"message":"error"`, body)
	}
}

func TestGetUsdtOrderSettlesFromStatusQueryWhenCallbackIsLost(t *testing.T) {
	paid := false
	gateway := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		require.Equal(t, "/pay/checkout-counter-resp/EP-USR1NOUSDTLOST", r.URL.Path)
		status := 1
		if paid {
			status = 2
		}
		body, _ := common.Marshal(map[string]any{"status_code": 200, "data": map[string]any{
			"trade_id": "EP-USR1NOUSDTLOST", "amount": 50, "actual_amount": 7.14, "network": "tron", "token": "USDT", "status": status,
		}})
		_, _ = w.Write(body)
	}))
	defer gateway.Close()
	setupUsdtTest(t, gateway.URL)
	user := createUsdtTestUser(t, "usdt-lost")
	createUsdtOrderForTest(t, user.Id, "USR1NOUSDTLOST", time.Now().Add(15*time.Minute).Unix())

	getOrder := func() string {
		recorder := httptest.NewRecorder()
		ctx, _ := gin.CreateTestContext(recorder)
		ctx.Request = httptest.NewRequest(http.MethodGet, "/api/user/usdt/orders/USR1NOUSDTLOST", nil)
		ctx.Params = gin.Params{{Key: "trade_no", Value: "USR1NOUSDTLOST"}}
		ctx.Set("id", user.Id)
		GetUsdtOrder(ctx)
		return recorder.Body.String()
	}

	assert.Contains(t, getOrder(), `"status":"pending"`)
	paid = true
	// Queries of one order are spaced out; let the next one through.
	require.NoError(t, model.DB.Model(&model.UsdtOrder{}).Where("trade_no = ?", "USR1NOUSDTLOST").Update("last_query_time", 0).Error)
	assert.Contains(t, getOrder(), `"status":"success"`)
	assert.Equal(t, (50+4)*500000, userQuotaForAlipayTest(t, user.Id))

	// The late callback afterwards is acknowledged without crediting again.
	assert.Equal(t, "ok", postUsdtNotify(signedUsdtNotification(t, usdtTestSecret, paidUsdtNotification("USR1NOUSDTLOST", 50))))
	assert.Equal(t, (50+4)*500000, userQuotaForAlipayTest(t, user.Id))
}

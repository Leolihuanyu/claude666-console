package operation_setting

import (
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestFormatQuotaUnitsFollowsDisplayType(t *testing.T) {
	original := generalSetting
	originalRate := USDExchangeRate
	t.Cleanup(func() {
		generalSetting = original
		USDExchangeRate = originalRate
	})
	USDExchangeRate = 7.3

	testCases := []struct {
		name        string
		displayType string
		symbol      string
		rate        float64
		units       float64
		decimals    int
		expected    string
	}{
		{name: "USD keeps the full-width sign", displayType: QuotaDisplayTypeUSD, units: 10, decimals: 0, expected: "＄10"},
		{name: "CNY applies the exchange rate", displayType: QuotaDisplayTypeCNY, units: 10, decimals: 2, expected: "¥73.00"},
		{name: "a word symbol follows the number", displayType: QuotaDisplayTypeCustom, symbol: "积分", rate: 1, units: 100, decimals: 0, expected: "100 积分"},
		{name: "a word symbol drops trailing zeros", displayType: QuotaDisplayTypeCustom, symbol: "积分", rate: 1, units: 2.5, decimals: 6, expected: "2.5 积分"},
		{name: "a whole word amount drops the point", displayType: QuotaDisplayTypeCustom, symbol: "积分", rate: 1, units: 23, decimals: 6, expected: "23 积分"},
		{name: "a sign symbol precedes the number", displayType: QuotaDisplayTypeCustom, symbol: "€", rate: 0.9, units: 10, decimals: 2, expected: "€9.00"},
		{name: "a custom rate of 0 counts as 1", displayType: QuotaDisplayTypeCustom, symbol: "积分", rate: 0, units: 20, decimals: 0, expected: "20 积分"},
		{name: "TOKENS shows raw quota", displayType: QuotaDisplayTypeTokens, units: 2, decimals: 0, expected: "1000000"},
	}
	for _, tc := range testCases {
		t.Run(tc.name, func(t *testing.T) {
			generalSetting.QuotaDisplayType = tc.displayType
			generalSetting.CustomCurrencySymbol = tc.symbol
			generalSetting.CustomCurrencyExchangeRate = tc.rate
			assert.Equal(t, tc.expected, FormatQuotaUnits(tc.units, tc.decimals))
		})
	}
}

package setting

import (
	"net/url"
	"slices"
	"strconv"
	"strings"

	"github.com/QuantumNous/new-api/common"
)

// Claude服务站: USDT top-up through a self-hosted epusdt (GMPay API). The
// console signs create-transaction requests with UsdtSecret and verifies
// epusdt's HMAC-SHA256 callbacks with the same secret.
//
// UsdtGatewayAddress is where the console reaches epusdt (on jp-api-01
// http://127.0.0.1:8000); the cashier link customers open comes back from
// epusdt and uses its own app_uri.
var UsdtEnabled = false
var UsdtGatewayAddress = ""
var UsdtPid = ""
var UsdtSecret = ""

// UsdtMinTopUp is the smallest USDT top-up in quota units (积分, ¥1 = 1).
var UsdtMinTopUp = 50

// UsdtCnyRate is CNY per USDT, shown on the page only. epusdt converts with
// its own fixed rate (rate.forced_rate_list cny→usdt = 1/7), so keep the two
// equal; the amount customers pay is the one the cashier shows.
var UsdtCnyRate = 7.0

// UsdtNetworks is a comma list of epusdt network names offered to customers.
var UsdtNetworks = "tron,binance,polygon,plasma"

// UsdtSupportedNetworks are the epusdt networks the console knows how to
// label; anything else in UsdtNetworks is ignored.
var UsdtSupportedNetworks = []string{"tron", "binance", "polygon", "plasma"}

// GetUsdtNetworks returns the configured networks customers can pick.
func GetUsdtNetworks() []string {
	return ParseUsdtNetworks(UsdtNetworks)
}

// ParseUsdtNetworks keeps the supported networks of a comma list, in its
// order without duplicates.
func ParseUsdtNetworks(value string) []string {
	networks := make([]string, 0, len(UsdtSupportedNetworks))
	for part := range strings.SplitSeq(value, ",") {
		network := strings.ToLower(strings.TrimSpace(part))
		if slices.Contains(UsdtSupportedNetworks, network) && !slices.Contains(networks, network) {
			networks = append(networks, network)
		}
	}
	return networks
}

// ValidateUsdtOption checks the USDT options whose bad values would break
// ordering; other keys pass.
func ValidateUsdtOption(key string, value string) error {
	switch key {
	case "UsdtGatewayAddress":
		if strings.TrimSpace(value) == "" {
			return nil
		}
		parsed, err := url.Parse(strings.TrimSpace(value))
		if err != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") || parsed.Host == "" {
			return common.NewMessage("The epusdt address must be an http(s) URL")
		}
	case "UsdtMinTopUp":
		minTopUp, err := strconv.Atoi(strings.TrimSpace(value))
		if err != nil || minTopUp < 1 {
			return common.NewMessage("The minimum USDT top-up must be a whole number of at least 1")
		}
	case "UsdtCnyRate":
		rate, err := strconv.ParseFloat(strings.TrimSpace(value), 64)
		if err != nil || rate <= 0 {
			return common.NewMessage("The USDT rate must be greater than 0")
		}
	case "UsdtNetworks":
		if len(ParseUsdtNetworks(value)) == 0 {
			return common.NewMessage("Choose at least one USDT network")
		}
	}
	return nil
}

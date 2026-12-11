package controller

// Claude服务站 customer console endpoints (overview, service status, usage
// summary). See CLAUDE666.md.

import (
	"slices"
	"strconv"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"

	"github.com/gin-gonic/gin"
)

// consoleDailySpend is one China-time day of a user's spend on one model.
type consoleDailySpend struct {
	Date            string `json:"date"`
	ModelName       string `json:"model_name"`
	Family          string `json:"family"`
	Count           int    `json:"count"`
	Quota           int    `json:"quota"`
	TokenUsed       int    `json:"token_used"`
	CacheReadTokens int64  `json:"cache_read_tokens"`
}

type consoleOverviewResponse struct {
	Quota     int                     `json:"quota"`
	UsedQuota int                     `json:"used_quota"`
	Today     model.ConsoleTodayStats `json:"today"`
	Daily     []consoleDailySpend     `json:"daily"`
	TodayDate string                  `json:"today_date"`
	// TotalPaid is every successful money top-up, all time (the top-up list
	// only reaches back a limited window).
	TotalPaid float64 `json:"total_paid"`
	// TotalCardPaid is the face value (CNY) of redeemed 云猫 card codes and
	// TotalRedeemedCredits the credit (quota units) of other redeemed codes,
	// all time. Display only, beside TotalPaid, which keeps its meaning.
	TotalCardPaid        float64 `json:"total_card_paid"`
	TotalRedeemedCredits float64 `json:"total_redeemed_credits"`
}

// consoleHistoryDays reaches back past the start of the previous month, which
// month-over-month comparison needs.
const consoleHistoryDays = 62

// GetConsoleOverview returns the caller's balance, today's activity and daily
// spend per model for the last consoleHistoryDays days. Days are calendar days
// in China time, as in the partner report.
func GetConsoleOverview(c *gin.Context) {
	userId := c.GetInt("id")
	user, err := model.GetUserById(userId, false)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	now := time.Now().In(model.PartnerZone)
	dayStart := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, model.PartnerZone)
	today, err := model.GetUserTodayStats(userId, dayStart.Unix())
	if err != nil {
		common.ApiError(c, err)
		return
	}
	totalPaid, err := model.GetUserTotalPaid(userId)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	redeemed, err := model.GetUserRedeemedTotals(userId)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	historyStart := dayStart.AddDate(0, 0, -consoleHistoryDays)
	buckets, err := model.GetUserQuotaBuckets(userId, historyStart.Unix(), now.Unix())
	if err != nil {
		common.ApiError(c, err)
		return
	}
	byKey := map[string]*consoleDailySpend{}
	for _, bucket := range buckets {
		date := time.Unix(bucket.CreatedAt, 0).In(model.PartnerZone).Format("2006-01-02")
		key := date + "\x00" + bucket.ModelName
		day, ok := byKey[key]
		if !ok {
			day = &consoleDailySpend{Date: date, ModelName: bucket.ModelName, Family: model.ConsoleModelFamily(bucket.ModelName)}
			byKey[key] = day
		}
		day.Count += bucket.Count
		day.Quota += bucket.Quota
		day.TokenUsed += bucket.TokenUsed
		day.CacheReadTokens += bucket.CacheReadTokens
	}
	daily := make([]consoleDailySpend, 0, len(byKey))
	for _, day := range byKey {
		daily = append(daily, *day)
	}
	slices.SortFunc(daily, func(a, b consoleDailySpend) int {
		if a.Date != b.Date {
			if a.Date < b.Date {
				return -1
			}
			return 1
		}
		if a.ModelName < b.ModelName {
			return -1
		}
		if a.ModelName > b.ModelName {
			return 1
		}
		return 0
	})
	common.ApiSuccess(c, consoleOverviewResponse{
		Quota:     user.Quota,
		UsedQuota: user.UsedQuota,
		Today:     today,
		Daily:     daily,
		TodayDate: dayStart.Format("2006-01-02"),
		TotalPaid: totalPaid,

		TotalCardPaid:        redeemed.CardPaid,
		TotalRedeemedCredits: redeemed.OtherCredits,
	})
}

// GetConsoleTopUpRecords lists the caller's top-up orders and redeemed codes
// together, newest first, for the records on 钱包与账单.
func GetConsoleTopUpRecords(c *gin.Context) {
	pageInfo := common.GetPageQuery(c)
	records, total, err := model.GetUserTopUpRecords(c.GetInt("id"), pageInfo)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	pageInfo.SetTotal(int(total))
	pageInfo.SetItems(records)
	common.ApiSuccess(c, pageInfo)
}

// GetConsoleServiceStatus returns the recent health of each model family,
// computed from every user's logs (counts and latency only, no user data).
func GetConsoleServiceStatus(c *gin.Context) {
	status, err := model.GetConsoleServiceStatus()
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, status)
}

// GetUserUsageSummary totals the caller's logs matching the usage page filter
// (same query parameters as /api/log/self).
func GetUserUsageSummary(c *gin.Context) {
	filter := logFilterFromQuery(c, false)
	if c.GetInt("role") < common.RoleAdminUser {
		startTimestamp, err := limitLogTimeRange(filter.StartTimestamp, filter.EndTimestamp)
		if err != nil {
			common.ApiError(c, err)
			return
		}
		filter.StartTimestamp = startTimestamp
	}
	summary, err := model.SumUserUsage(c.GetInt("id"), filter)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, summary)
}

// GetUserUsageHours splits GetUserUsageSummary into hours for the usage chart.
// Query parameter offset (seconds, 0–3599) aligns hours to the browser's time
// zone when its offset is not whole hours; days and weeks are added up from
// hours in the browser so they follow its daylight saving changes.
func GetUserUsageHours(c *gin.Context) {
	offset, err := strconv.ParseInt(c.DefaultQuery("offset", "0"), 10, 64)
	if err != nil || offset < 0 || offset >= 3600 {
		common.ApiErrorT(c, "Invalid time zone offset")
		return
	}
	filter := logFilterFromQuery(c, false)
	if c.GetInt("role") < common.RoleAdminUser {
		startTimestamp, err := limitLogTimeRange(filter.StartTimestamp, filter.EndTimestamp)
		if err != nil {
			common.ApiError(c, err)
			return
		}
		filter.StartTimestamp = startTimestamp
	}
	hours, err := model.SumUserUsageByHour(c.GetInt("id"), filter, offset)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, hours)
}

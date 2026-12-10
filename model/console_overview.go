package model

// Claude服务站 customer console: aggregates behind the overview, the service
// status card and the usage summary. Only reads logs and quota_data; nothing
// here charges or changes quota.

import (
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	"gorm.io/gorm"
)

// Model families shown on the console. Anything else is grouped as "other".
const (
	ModelFamilyClaude = "claude"
	ModelFamilyGPT    = "gpt"
	ModelFamilyGemini = "gemini"
	ModelFamilyOther  = "other"
)

// ConsoleModelFamilies lists the families the service status card reports.
var ConsoleModelFamilies = []string{ModelFamilyClaude, ModelFamilyGPT, ModelFamilyGemini}

// ConsoleModelFamily maps a model name to the vendor family the console groups
// spend and status by. OpenAI reasoning models (o1/o3/o4) and codex count as GPT.
func ConsoleModelFamily(modelName string) string {
	name := strings.ToLower(modelName)
	if i := strings.LastIndex(name, "/"); i >= 0 {
		name = name[i+1:]
	}
	switch {
	case strings.HasPrefix(name, "claude"):
		return ModelFamilyClaude
	case strings.HasPrefix(name, "gemini"):
		return ModelFamilyGemini
	case strings.HasPrefix(name, "gpt"), strings.HasPrefix(name, "chatgpt"),
		strings.HasPrefix(name, "codex"), strings.HasPrefix(name, "o1"),
		strings.HasPrefix(name, "o3"), strings.HasPrefix(name, "o4"):
		return ModelFamilyGPT
	}
	return ModelFamilyOther
}

// ConsoleQuotaBucket is one hour of a user's spend on one model.
type ConsoleQuotaBucket struct {
	ModelName       string `json:"model_name"`
	CreatedAt       int64  `json:"created_at"`
	Count           int    `json:"count"`
	Quota           int    `json:"quota"`
	TokenUsed       int    `json:"token_used"`
	CacheReadTokens int64  `json:"cache_read_tokens"`
}

// GetUserQuotaBuckets returns a user's hourly spend per model in
// [startTime, endTime], including what this node has not flushed to
// quota_data yet, so spend made minutes ago already counts.
func GetUserQuotaBuckets(userId int, startTime int64, endTime int64) ([]ConsoleQuotaBucket, error) {
	rows, err := GetQuotaDataByUserId(userId, startTime, endTime)
	if err != nil {
		return nil, err
	}
	merged := make(map[string]*ConsoleQuotaBucket, len(rows))
	add := func(row *QuotaData) {
		key := row.ModelName + "\x00" + strconv.FormatInt(row.CreatedAt, 10)
		bucket, ok := merged[key]
		if !ok {
			bucket = &ConsoleQuotaBucket{ModelName: row.ModelName, CreatedAt: row.CreatedAt}
			merged[key] = bucket
		}
		bucket.Count += row.Count
		bucket.Quota += row.Quota
		bucket.TokenUsed += row.TokenUsed
		bucket.CacheReadTokens += row.CacheReadTokens
	}
	for _, row := range rows {
		add(row)
	}
	CacheQuotaDataLock.Lock()
	for _, row := range CacheQuotaData {
		if row.UserID == userId && row.CreatedAt >= startTime && row.CreatedAt <= endTime {
			add(row)
		}
	}
	CacheQuotaDataLock.Unlock()

	buckets := make([]ConsoleQuotaBucket, 0, len(merged))
	for _, bucket := range merged {
		buckets = append(buckets, *bucket)
	}
	slices.SortFunc(buckets, func(a, b ConsoleQuotaBucket) int {
		if a.CreatedAt != b.CreatedAt {
			return int(a.CreatedAt - b.CreatedAt)
		}
		return strings.Compare(a.ModelName, b.ModelName)
	})
	return buckets, nil
}

// consoleLogOther is the part of a log's `other` JSON the console reads.
type consoleLogOther struct {
	CacheTokens         int     `json:"cache_tokens"`
	CacheCreationTokens int     `json:"cache_creation_tokens"`
	Claude              bool    `json:"claude"`
	UsageSemantic       string  `json:"usage_semantic"`
	FirstResponseTime   float64 `json:"frt"`
}

func parseConsoleLogOther(other string) consoleLogOther {
	var parsed consoleLogOther
	if other != "" {
		_ = common.UnmarshalJsonStr(other, &parsed)
	}
	return parsed
}

// inputTokensWithCache is the full prompt size of a request. Anthropic usage
// reports cache reads and writes beside input_tokens, OpenAI-style usage
// already counts cached tokens inside prompt_tokens.
func (o consoleLogOther) inputTokensWithCache(promptTokens int) int {
	if o.Claude || o.UsageSemantic == "anthropic" {
		return promptTokens + o.CacheTokens + o.CacheCreationTokens
	}
	return promptTokens
}

// ConsoleTodayStats is the user's activity since the start of the day.
type ConsoleTodayStats struct {
	Requests        int64 `json:"requests"`
	Failed          int64 `json:"failed"`
	InputTokens     int64 `json:"input_tokens"`
	OutputTokens    int64 `json:"output_tokens"`
	CacheReadTokens int64 `json:"cache_read_tokens"`
	Quota           int64 `json:"quota"`
}

// consoleScanLimit bounds the rows read to sum cache tokens, which live in
// the `other` JSON and cannot be summed in SQL on every supported database.
const consoleScanLimit = 20000

// GetUserTodayStats counts consume and error logs since dayStart. Failed
// requests are the error logs, which exist only while error logging is on.
func GetUserTodayStats(userId int, dayStart int64) (ConsoleTodayStats, error) {
	var stats ConsoleTodayStats
	var rows []struct {
		Type             int
		PromptTokens     int
		CompletionTokens int
		Quota            int
		Other            string
	}
	err := LOG_DB.Table("logs").
		Select("type, prompt_tokens, completion_tokens, quota, other").
		Where("user_id = ? AND created_at >= ? AND type IN ?", userId, dayStart, []int{LogTypeConsume, LogTypeError}).
		Order("id desc").Limit(consoleScanLimit).
		Find(&rows).Error
	if err != nil {
		return stats, err
	}
	for _, row := range rows {
		stats.Requests++
		if row.Type == LogTypeError {
			stats.Failed++
			continue
		}
		other := parseConsoleLogOther(row.Other)
		stats.InputTokens += int64(other.inputTokensWithCache(row.PromptTokens))
		stats.OutputTokens += int64(row.CompletionTokens)
		stats.CacheReadTokens += int64(other.CacheTokens)
		stats.Quota += int64(row.Quota)
	}
	return stats, nil
}

// ConsoleUsageSummary totals the user's logs that match a usage filter.
type ConsoleUsageSummary struct {
	Requests        int64 `json:"requests"`
	Failed          int64 `json:"failed"`
	InputTokens     int64 `json:"input_tokens"`
	OutputTokens    int64 `json:"output_tokens"`
	CacheReadTokens int64 `json:"cache_read_tokens"`
	Quota           int64 `json:"quota"`
	// Partial is set when more rows matched than were read for the cache sum.
	Partial bool `json:"partial"`
}

// SumUserUsage totals consume and error logs matching filter. Counts, token
// and quota sums come from SQL; cache reads are summed from at most
// consoleScanLimit of the newest consume logs.
func SumUserUsage(userId int, filter LogFilter) (ConsoleUsageSummary, error) {
	var summary ConsoleUsageSummary
	if filter.Type == LogTypeUnknown && len(filter.Types) == 0 {
		filter.Types = []int{LogTypeConsume, LogTypeError}
	}
	base := func() (*gorm.DB, error) {
		tx, err := filter.apply(LOG_DB.Table("logs").Where("logs.user_id = ?", userId))
		if err != nil {
			return nil, err
		}
		return tx, nil
	}
	tx, err := base()
	if err != nil {
		return summary, err
	}
	var totals struct {
		Requests         int64
		PromptTokens     int64
		CompletionTokens int64
		Quota            int64
	}
	if err := tx.Select("count(*) AS requests, COALESCE(sum(prompt_tokens), 0) AS prompt_tokens, " +
		"COALESCE(sum(completion_tokens), 0) AS completion_tokens, COALESCE(sum(quota), 0) AS quota").
		Scan(&totals).Error; err != nil {
		return summary, err
	}
	summary.Requests = totals.Requests
	summary.OutputTokens = totals.CompletionTokens
	summary.Quota = totals.Quota

	if tx, err = base(); err != nil {
		return summary, err
	}
	if err := tx.Where("logs.type = ?", LogTypeError).Count(&summary.Failed).Error; err != nil {
		return summary, err
	}

	if tx, err = base(); err != nil {
		return summary, err
	}
	var rows []struct {
		PromptTokens int
		Other        string
	}
	if err := tx.Where("logs.type = ?", LogTypeConsume).Select("prompt_tokens, other").
		Order("logs.id desc").Limit(consoleScanLimit + 1).Find(&rows).Error; err != nil {
		return summary, err
	}
	if len(rows) > consoleScanLimit {
		summary.Partial = true
		rows = rows[:consoleScanLimit]
	}
	var scannedPrompt int64
	for _, row := range rows {
		other := parseConsoleLogOther(row.Other)
		summary.InputTokens += int64(other.inputTokensWithCache(row.PromptTokens))
		summary.CacheReadTokens += int64(other.CacheTokens)
		scannedPrompt += int64(row.PromptTokens)
	}
	// Rows beyond the scan limit still count with their bare prompt tokens.
	summary.InputTokens += max(0, totals.PromptTokens-scannedPrompt)
	return summary, nil
}

// ConsoleUsageHour is one hour of a user's usage: Start is the Unix time the
// hour begins, InputTokens counts cache tokens as ConsoleUsageSummary does.
type ConsoleUsageHour struct {
	Start        int64 `json:"start"`
	Requests     int64 `json:"requests"`
	InputTokens  int64 `json:"input_tokens"`
	OutputTokens int64 `json:"output_tokens"`
	Quota        int64 `json:"quota"`
}

// SumUserUsageByHour splits SumUserUsage into hours, oldest first; hours
// without logs are left out. An hour starts where (created_at + offset) is a
// multiple of 3600, so offset (0–3599) aligns hours to a time zone whose
// offset is not whole hours. Cache tokens come from the same newest
// consoleScanLimit consume logs as in SumUserUsage, so the hours always add up
// to its totals.
func SumUserUsageByHour(userId int, filter LogFilter, offset int64) ([]ConsoleUsageHour, error) {
	if filter.Type == LogTypeUnknown && len(filter.Types) == 0 {
		filter.Types = []int{LogTypeConsume, LogTypeError}
	}
	tx, err := filter.apply(LOG_DB.Table("logs").Where("logs.user_id = ?", userId))
	if err != nil {
		return nil, err
	}
	// Integer modulo works alike on SQLite, MySQL, PostgreSQL and ClickHouse,
	// where division and FLOOR do not. Aliases differ from column names
	// because ClickHouse resolves an alias before the column it shadows.
	var rows []struct {
		Bucket        int64
		Requests      int64
		PromptSum     int64
		CompletionSum int64
		QuotaSum      int64
	}
	err = tx.Select("logs.created_at - ((logs.created_at + ?) % 3600) AS bucket, count(*) AS requests, "+
		"COALESCE(sum(logs.prompt_tokens), 0) AS prompt_sum, COALESCE(sum(logs.completion_tokens), 0) AS completion_sum, "+
		"COALESCE(sum(logs.quota), 0) AS quota_sum", offset).
		Group("bucket").Order("bucket").Scan(&rows).Error
	if err != nil {
		return nil, err
	}
	hours := make([]ConsoleUsageHour, len(rows))
	index := make(map[int64]int, len(rows))
	for i, row := range rows {
		hours[i] = ConsoleUsageHour{
			Start: row.Bucket, Requests: row.Requests, InputTokens: row.PromptSum,
			OutputTokens: row.CompletionSum, Quota: row.QuotaSum,
		}
		index[row.Bucket] = i
	}

	if tx, err = filter.apply(LOG_DB.Table("logs").Where("logs.user_id = ?", userId)); err != nil {
		return nil, err
	}
	var consumed []struct {
		CreatedAt    int64
		PromptTokens int
		Other        string
	}
	if err := tx.Where("logs.type = ?", LogTypeConsume).Select("created_at, prompt_tokens, other").
		Order("logs.id desc").Limit(consoleScanLimit).Find(&consumed).Error; err != nil {
		return nil, err
	}
	for _, row := range consumed {
		cache := parseConsoleLogOther(row.Other).inputTokensWithCache(row.PromptTokens) - row.PromptTokens
		if cache == 0 {
			continue
		}
		if i, ok := index[row.CreatedAt-(row.CreatedAt+offset)%3600]; ok {
			hours[i].InputTokens += int64(cache)
		}
	}
	return hours, nil
}

// GetUserTotalPaid sums the money of a user's successful top-ups over all
// time (CNY for Alipay/Epay orders). Balance-paid subscriptions move no money
// and are left out, as in the first top-up check of RechargeAlipay.
func GetUserTotalPaid(userId int) (float64, error) {
	var total float64
	err := DB.Model(&TopUp{}).
		Select("COALESCE(sum(money), 0)").
		Where("user_id = ? AND status = ? AND payment_provider <> ?", userId, common.TopUpStatusSuccess, PaymentProviderBalance).
		Scan(&total).Error
	return total, err
}

// ConsoleServiceFamily is the recent health of one model family.
type ConsoleServiceFamily struct {
	Family string `json:"family"`
	// Status is "ok", "degraded" or "unknown" (no requests in the window).
	Status    string `json:"status"`
	Requests  int    `json:"requests"`
	Failed    int    `json:"failed"`
	MedianTTF int64  `json:"median_ttft_ms"`
}

// ConsoleServiceStatus is the service status card, shared by every user.
type ConsoleServiceStatus struct {
	Families      []ConsoleServiceFamily `json:"families"`
	WindowMinutes int                    `json:"window_minutes"`
	UpdatedAt     int64                  `json:"updated_at"`
}

const (
	consoleStatusWindow   = 15 * time.Minute
	consoleStatusCacheTTL = time.Minute
	consoleStatusRows     = 5000
)

// ClassifyServiceFamily derives a family's status from its recent requests:
// unknown without requests, degraded when at least three failed and failures
// are at least a fifth of the requests, ok otherwise.
func ClassifyServiceFamily(requests int, failed int) string {
	if requests == 0 {
		return "unknown"
	}
	if failed >= 3 && failed*5 >= requests {
		return "degraded"
	}
	return "ok"
}

// medianInt64 returns the median of values (the lower middle for even counts),
// or 0 for none. values is sorted in place.
func medianInt64(values []int64) int64 {
	if len(values) == 0 {
		return 0
	}
	slices.Sort(values)
	return values[(len(values)-1)/2]
}

// BuildConsoleServiceStatus summarizes every user's consume and error logs
// since `since`. Time to first token comes from streamed requests (`frt`).
func BuildConsoleServiceStatus(since int64, now int64) (ConsoleServiceStatus, error) {
	var rows []struct {
		Type      int
		ModelName string
		Other     string
	}
	err := LOG_DB.Table("logs").
		Select("type, model_name, other").
		Where("created_at >= ? AND type IN ?", since, []int{LogTypeConsume, LogTypeError}).
		Order("id desc").Limit(consoleStatusRows).
		Find(&rows).Error
	if err != nil {
		return ConsoleServiceStatus{}, err
	}
	requests := map[string]int{}
	failed := map[string]int{}
	ttft := map[string][]int64{}
	for _, row := range rows {
		family := ConsoleModelFamily(row.ModelName)
		requests[family]++
		if row.Type == LogTypeError {
			failed[family]++
			continue
		}
		if frt := parseConsoleLogOther(row.Other).FirstResponseTime; frt > 0 {
			ttft[family] = append(ttft[family], int64(frt))
		}
	}
	status := ConsoleServiceStatus{
		WindowMinutes: int(consoleStatusWindow / time.Minute),
		UpdatedAt:     now,
	}
	for _, family := range ConsoleModelFamilies {
		status.Families = append(status.Families, ConsoleServiceFamily{
			Family:    family,
			Status:    ClassifyServiceFamily(requests[family], failed[family]),
			Requests:  requests[family],
			Failed:    failed[family],
			MedianTTF: medianInt64(ttft[family]),
		})
	}
	return status, nil
}

var consoleStatusCache struct {
	sync.Mutex
	value   ConsoleServiceStatus
	expires time.Time
}

// GetConsoleServiceStatus returns the service status, recomputed at most once
// a minute because every console overview asks for it.
func GetConsoleServiceStatus() (ConsoleServiceStatus, error) {
	consoleStatusCache.Lock()
	defer consoleStatusCache.Unlock()
	now := time.Now()
	if now.Before(consoleStatusCache.expires) {
		return consoleStatusCache.value, nil
	}
	status, err := BuildConsoleServiceStatus(now.Add(-consoleStatusWindow).Unix(), now.Unix())
	if err != nil {
		return status, err
	}
	consoleStatusCache.value = status
	consoleStatusCache.expires = now.Add(consoleStatusCacheTTL)
	return status, nil
}

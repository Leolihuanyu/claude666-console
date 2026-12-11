package model

import (
	"os"
	"strconv"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/mysql"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
)

func insertConsoleLog(t *testing.T, userID int, logType int, modelName string, createdAt int64, prompt, completion, quota int, other string) {
	t.Helper()
	require.NoError(t, LOG_DB.Create(&Log{
		UserId: userID, Type: logType, ModelName: modelName, CreatedAt: createdAt,
		PromptTokens: prompt, CompletionTokens: completion, Quota: quota, Other: other,
		TokenName: "laptop",
	}).Error)
}

func TestConsoleModelFamily(t *testing.T) {
	cases := map[string]string{
		"claude-sonnet-4-5":       ModelFamilyClaude,
		"anthropic/claude-opus-4": ModelFamilyClaude,
		"gpt-5":                   ModelFamilyGPT,
		"o3-mini":                 ModelFamilyGPT,
		"codex-mini-latest":       ModelFamilyGPT,
		"gemini-2.5-pro":          ModelFamilyGemini,
		"deepseek-chat":           ModelFamilyOther,
		"":                        ModelFamilyOther,
	}
	for name, want := range cases {
		assert.Equal(t, want, ConsoleModelFamily(name), name)
	}
}

func TestClassifyServiceFamily(t *testing.T) {
	assert.Equal(t, "unknown", ClassifyServiceFamily(0, 0))
	assert.Equal(t, "ok", ClassifyServiceFamily(10, 2), "two failures are not enough")
	assert.Equal(t, "ok", ClassifyServiceFamily(100, 3), "3% failures")
	assert.Equal(t, "degraded", ClassifyServiceFamily(15, 3), "a fifth failed")
	assert.Equal(t, "degraded", ClassifyServiceFamily(3, 3))
}

func TestUserTodayStatsCountsCacheByUsageSemantic(t *testing.T) {
	truncateTables(t)
	const day = int64(1_800_000_000)
	// Anthropic usage: cache reads sit beside input tokens.
	insertConsoleLog(t, 7, LogTypeConsume, "claude-sonnet-4-5", day+10, 100, 50, 300, `{"claude":true,"cache_tokens":900,"cache_creation_tokens":0}`)
	// OpenAI usage: cached tokens are already inside prompt_tokens.
	insertConsoleLog(t, 7, LogTypeConsume, "gpt-5", day+20, 1000, 20, 200, `{"cache_tokens":400}`)
	insertConsoleLog(t, 7, LogTypeError, "gpt-5", day+30, 0, 0, 0, ``)
	insertConsoleLog(t, 7, LogTypeConsume, "gpt-5", day-10, 999, 999, 999, ``) // yesterday
	insertConsoleLog(t, 8, LogTypeConsume, "gpt-5", day+40, 999, 999, 999, ``) // someone else

	stats, err := GetUserTodayStats(7, day)
	require.NoError(t, err)
	assert.Equal(t, ConsoleTodayStats{
		Requests: 3, Failed: 1, InputTokens: 2000, OutputTokens: 70,
		CacheReadTokens: 1300, Quota: 500,
	}, stats)
}

func TestSumUserUsageAppliesFilterAndDefaultsToConsumeAndError(t *testing.T) {
	truncateTables(t)
	const start = int64(1_800_000_000)
	insertConsoleLog(t, 7, LogTypeConsume, "claude-sonnet-4-5", start+10, 100, 50, 300, `{"claude":true,"cache_tokens":900}`)
	insertConsoleLog(t, 7, LogTypeConsume, "gpt-5", start+20, 1000, 20, 200, `{"cache_tokens":400}`)
	insertConsoleLog(t, 7, LogTypeError, "gpt-5", start+30, 0, 0, 0, ``)
	insertConsoleLog(t, 7, LogTypeTopup, "", start+40, 0, 0, 5000, ``) // not usage

	all, err := SumUserUsage(7, LogFilter{StartTimestamp: start})
	require.NoError(t, err)
	assert.Equal(t, ConsoleUsageSummary{
		Requests: 3, Failed: 1, InputTokens: 2000, OutputTokens: 70,
		CacheReadTokens: 1300, Quota: 500,
	}, all)

	gpt, err := SumUserUsage(7, LogFilter{StartTimestamp: start, ModelName: "gpt-5"})
	require.NoError(t, err)
	assert.Equal(t, int64(2), gpt.Requests)
	assert.Equal(t, int64(1000), gpt.InputTokens)
	assert.Equal(t, int64(400), gpt.CacheReadTokens)

	failed, err := SumUserUsage(7, LogFilter{StartTimestamp: start, Type: LogTypeError})
	require.NoError(t, err)
	assert.Equal(t, ConsoleUsageSummary{Requests: 1, Failed: 1}, failed)
}

func TestSumUserUsageByHourAddsUpToSummary(t *testing.T) {
	truncateTables(t)
	const hour = int64(1_800_000_000) // a whole UTC hour
	insertConsoleLog(t, 7, LogTypeConsume, "claude-sonnet-4-5", hour+10, 100, 50, 300, `{"claude":true,"cache_tokens":900}`)
	insertConsoleLog(t, 7, LogTypeError, "gpt-5", hour+3599, 0, 0, 0, ``)
	insertConsoleLog(t, 7, LogTypeConsume, "gpt-5", hour+7200+5, 1000, 20, 200, `{"cache_tokens":400}`)
	insertConsoleLog(t, 7, LogTypeTopup, "", hour+20, 0, 0, 5000, ``)           // not usage
	insertConsoleLog(t, 8, LogTypeConsume, "gpt-5", hour+30, 999, 999, 999, ``) // someone else

	filter := LogFilter{StartTimestamp: hour}
	hours, err := SumUserUsageByHour(7, filter, 0)
	require.NoError(t, err)
	assert.Equal(t, []ConsoleUsageHour{
		{Start: hour, Requests: 2, InputTokens: 1000, OutputTokens: 50, Quota: 300},
		{Start: hour + 7200, Requests: 1, InputTokens: 1000, OutputTokens: 20, Quota: 200},
	}, hours, "empty hours are left out; Anthropic cache reads count as input")

	summary, err := SumUserUsage(7, filter)
	require.NoError(t, err)
	var total ConsoleUsageHour
	for _, h := range hours {
		total.Requests += h.Requests
		total.InputTokens += h.InputTokens
		total.OutputTokens += h.OutputTokens
		total.Quota += h.Quota
	}
	assert.Equal(t, ConsoleUsageHour{Requests: summary.Requests, InputTokens: summary.InputTokens,
		OutputTokens: summary.OutputTokens, Quota: summary.Quota}, total)

	// UTC+5:30: local hours start at half past the UTC hour.
	shifted, err := SumUserUsageByHour(7, filter, 1800)
	require.NoError(t, err)
	assert.Equal(t, []int64{hour - 1800, hour + 1800, hour + 5400}, []int64{shifted[0].Start, shifted[1].Start, shifted[2].Start})
}

func TestBuildConsoleServiceStatus(t *testing.T) {
	truncateTables(t)
	const since = int64(1_800_000_000)
	for i, frt := range []int{1200, 1800, 2400} {
		insertConsoleLog(t, 1, LogTypeConsume, "claude-sonnet-4-5", since+int64(i), 1, 1, 1, `{"frt":`+strconv.Itoa(frt)+`}`)
	}
	insertConsoleLog(t, 1, LogTypeConsume, "claude-sonnet-4-5", since+5, 1, 1, 1, `{"frt":-1000}`) // not streamed
	for i := range 3 {
		insertConsoleLog(t, 1, LogTypeError, "gemini-2.5-pro", since+int64(i), 0, 0, 0, ``)
	}
	insertConsoleLog(t, 1, LogTypeError, "gpt-5", since-60, 0, 0, 0, ``) // before the window

	status, err := BuildConsoleServiceStatus(since, since+900)
	require.NoError(t, err)
	require.Len(t, status.Families, 3)
	assert.Equal(t, ConsoleServiceFamily{Family: "claude", Status: "ok", Requests: 4, MedianTTF: 1800}, status.Families[0])
	assert.Equal(t, ConsoleServiceFamily{Family: "gpt", Status: "unknown"}, status.Families[1])
	assert.Equal(t, ConsoleServiceFamily{Family: "gemini", Status: "degraded", Requests: 3, Failed: 3}, status.Families[2])
}

// legacyTopUp is the top_ups table as released before bonus_quota existed.
type legacyTopUp struct {
	Id              int     `json:"id"`
	UserId          int     `json:"user_id" gorm:"index"`
	Amount          int64   `json:"amount"`
	Money           float64 `json:"money"`
	TradeNo         string  `json:"trade_no" gorm:"unique;type:varchar(255);index"`
	PaymentMethod   string  `json:"payment_method" gorm:"type:varchar(50)"`
	PaymentProvider string  `json:"payment_provider" gorm:"type:varchar(50);default:''"`
	CreateTime      int64   `json:"create_time"`
	CompleteTime    int64   `json:"complete_time"`
	Status          string  `json:"status"`
}

func (legacyTopUp) TableName() string { return "top_ups" }

// TestConsoleQueriesDatabaseMatrix runs the console aggregates and the
// top_ups.bonus_quota migration on SQLite, MySQL and PostgreSQL. MySQL and
// PostgreSQL need TEST_MYSQL_DSN / TEST_POSTGRES_DSN pointing at an empty
// database; their tables are dropped afterwards.
func TestConsoleQueriesDatabaseMatrix(t *testing.T) {
	for _, dialect := range []string{"sqlite", "mysql", "postgres"} {
		t.Run(dialect, func(t *testing.T) {
			var driver gorm.Dialector
			switch dialect {
			case "sqlite":
				driver = sqlite.Open(":memory:")
			case "mysql":
				dsn := os.Getenv("TEST_MYSQL_DSN")
				if dsn == "" {
					t.Skip("TEST_MYSQL_DSN is not configured")
				}
				driver = mysql.Open(dsn)
			case "postgres":
				dsn := os.Getenv("TEST_POSTGRES_DSN")
				if dsn == "" {
					t.Skip("TEST_POSTGRES_DSN is not configured")
				}
				driver = postgres.Open(dsn)
			}
			db, err := gorm.Open(driver, &gorm.Config{})
			require.NoError(t, err)
			sqlDB, err := db.DB()
			require.NoError(t, err)
			sqlDB.SetMaxOpenConns(1)
			versionSQL := "SELECT version()"
			if dialect == "sqlite" {
				versionSQL = "SELECT sqlite_version()"
			}
			var version string
			require.NoError(t, db.Raw(versionSQL).Scan(&version).Error)
			t.Logf("database version: %s", version)

			previousDB, previousLogDB := DB, LOG_DB
			previousMain, previousLog := common.MainDatabaseType(), common.LogDatabaseType()
			DB, LOG_DB = db, db
			common.SetDatabaseTypes(common.DatabaseType(dialect), common.DatabaseType(dialect))
			initCol()
			t.Cleanup(func() {
				assert.NoError(t, db.Migrator().DropTable(&Log{}, &TopUp{}, &QuotaData{}, &Redemption{}))
				DB, LOG_DB = previousDB, previousLogDB
				common.SetDatabaseTypes(previousMain, previousLog)
				initCol()
				assert.NoError(t, sqlDB.Close())
			})
			require.NoError(t, db.Migrator().DropTable(&Log{}, &TopUp{}, &QuotaData{}, &Redemption{}))

			// Upgrade: a released top_ups table with an order, then the new
			// schema twice (AutoMigrate must be idempotent).
			require.NoError(t, db.AutoMigrate(&legacyTopUp{}))
			require.NoError(t, db.Create(&legacyTopUp{UserId: 7, Amount: 100, Money: 100, TradeNo: "OLD1", Status: "success"}).Error)
			for range 2 {
				require.NoError(t, db.AutoMigrate(&Log{}, &TopUp{}, &QuotaData{}))
			}
			assert.True(t, db.Migrator().HasColumn(&TopUp{}, "bonus_quota"))
			var old TopUp
			require.NoError(t, db.Where("trade_no = ?", "OLD1").First(&old).Error)
			assert.Equal(t, int64(100), old.Amount)
			assert.Zero(t, old.BonusQuota, "existing orders read as no bonus")
			require.NoError(t, db.Create(&TopUp{UserId: 7, Amount: 100, Money: 100, TradeNo: "NEW1", Status: "success", BonusQuota: 15_000_000}).Error)
			var fresh TopUp
			require.NoError(t, db.Where("trade_no = ?", "NEW1").First(&fresh).Error)
			assert.Equal(t, 15_000_000, fresh.BonusQuota)
			err = db.Create(&TopUp{UserId: 7, TradeNo: "OLD1"}).Error
			assert.Error(t, err, "trade_no stays unique")
			require.NoError(t, db.Create(&TopUp{UserId: 7, Money: 50, TradeNo: "PENDING1", Status: "pending"}).Error)
			require.NoError(t, db.Create(&TopUp{UserId: 7, Money: 30, TradeNo: "SUB1", Status: "success", PaymentProvider: PaymentProviderBalance}).Error)
			paid, err := GetUserTotalPaid(7)
			require.NoError(t, err)
			assert.InDelta(t, 200.0, paid, 1e-9, "successful money top-ups only")

			// Redeemed codes merged into the top-up records and their totals.
			require.NoError(t, db.AutoMigrate(&Redemption{}))
			now := time.Now().Unix()
			require.NoError(t, db.Model(&TopUp{}).Where("user_id = ?", 7).Updates(map[string]any{"create_time": now - 100}).Error)
			require.NoError(t, db.Create(&Redemption{Name: "catfk-50-20261211", Key: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", Status: common.RedemptionCodeStatusUsed, Quota: 50 * int(common.QuotaPerUnit), RedeemedTime: now, UsedUserId: 7}).Error)
			gift := &Redemption{Name: "gift", Key: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", Status: common.RedemptionCodeStatusUsed, Quota: 5 * int(common.QuotaPerUnit), RedeemedTime: now - 50, UsedUserId: 7}
			require.NoError(t, db.Create(gift).Error)
			require.NoError(t, db.Delete(gift).Error)
			records, recordTotal, err := GetUserTopUpRecords(7, &common.PageInfo{Page: 1, PageSize: 2})
			require.NoError(t, err)
			assert.EqualValues(t, 6, recordTotal)
			require.Len(t, records, 2)
			assert.Equal(t, TopUpRecordMethodCard, records[0].PaymentMethod)
			assert.Equal(t, "aaaaaa******", records[0].TradeNo)
			assert.Equal(t, TopUpRecordMethodRedemption, records[1].PaymentMethod)
			redeemed, err := GetUserRedeemedTotals(7)
			require.NoError(t, err)
			assert.Equal(t, UserRedeemedTotals{CardPaid: 50, OtherCredits: 5}, redeemed)

			const start = int64(1_800_000_000)
			insertConsoleLog(t, 7, LogTypeConsume, "claude-sonnet-4-5", start+10, 100, 50, 300, `{"claude":true,"cache_tokens":900,"frt":1500}`)
			insertConsoleLog(t, 7, LogTypeConsume, "gpt-5", start+20, 1000, 20, 200, `{"cache_tokens":400}`)
			insertConsoleLog(t, 7, LogTypeError, "gpt-5", start+30, 0, 0, 0, ``)
			insertConsoleLog(t, 7, LogTypeTopup, "", start+40, 0, 0, 5000, ``)

			today, err := GetUserTodayStats(7, start)
			require.NoError(t, err)
			assert.Equal(t, ConsoleTodayStats{Requests: 3, Failed: 1, InputTokens: 2000, OutputTokens: 70, CacheReadTokens: 1300, Quota: 500}, today)

			summary, err := SumUserUsage(7, LogFilter{StartTimestamp: start, TokenName: "laptop", Group: ""})
			require.NoError(t, err)
			assert.Equal(t, ConsoleUsageSummary{Requests: 3, Failed: 1, InputTokens: 2000, OutputTokens: 70, CacheReadTokens: 1300, Quota: 500}, summary)
			hours, err := SumUserUsageByHour(7, LogFilter{StartTimestamp: start}, 1800)
			require.NoError(t, err)
			assert.Equal(t, []ConsoleUsageHour{{Start: start - 1800, Requests: 3, InputTokens: 2000, OutputTokens: 70, Quota: 500}}, hours)
			listed, total, err := GetUserLogs(7, LogFilter{StartTimestamp: start, Types: []int{LogTypeConsume, LogTypeError}}, 0, 10)
			require.NoError(t, err)
			assert.Equal(t, int64(3), total)
			assert.Len(t, listed, 3)

			status, err := BuildConsoleServiceStatus(start, start+900)
			require.NoError(t, err)
			assert.Equal(t, ConsoleServiceFamily{Family: "claude", Status: "ok", Requests: 1, MedianTTF: 1500}, status.Families[0])
			assert.Equal(t, ConsoleServiceFamily{Family: "gpt", Status: "ok", Requests: 2, Failed: 1}, status.Families[1])

			require.NoError(t, db.Create(&QuotaData{UserID: 7, Username: "u", ModelName: "gpt-5", CreatedAt: start, Count: 2, Quota: 400, TokenUsed: 50}).Error)
			buckets, err := GetUserQuotaBuckets(7, start-3600, start+3600)
			require.NoError(t, err)
			require.Len(t, buckets, 1)
			assert.Equal(t, 400, buckets[0].Quota)
		})
	}
}

package model

import (
	"strconv"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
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

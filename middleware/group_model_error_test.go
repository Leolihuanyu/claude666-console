package middleware

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

var testUsableGroups = map[string]string{
	"default": "Claude满血",
	"gpt":     "GPT满血",
	"gemini":  "Gemini满血",
}

func TestExplainGroupModelUnavailable(t *testing.T) {
	testCases := []struct {
		name        string
		usingGroup  string
		model       string
		modelGroups []string
		status      int
		contains    []string
	}{
		{
			name: "a Claude key asking for GPT names both display names", usingGroup: "default", model: "gpt-6.2-sol",
			modelGroups: []string{"gpt"}, status: http.StatusNotFound,
			contains: []string{"这把 API Key 属于「Claude满血」分组，不能调用 gpt-6.2-sol。请创建「GPT满血」分组的 Key。"},
		},
		{
			name: "a GPT key asking for Claude", usingGroup: "gpt", model: "claude-sonnet-5-5",
			modelGroups: []string{"default"}, status: http.StatusNotFound,
			contains: []string{"属于「GPT满血」分组", "请创建「Claude满血」分组的 Key"},
		},
		{
			name: "several serving groups are all offered", usingGroup: "gemini", model: "shared-model",
			modelGroups: []string{"gpt", "default"}, status: http.StatusNotFound,
			contains: []string{"请创建「Claude满血」或「GPT满血」分组的 Key"},
		},
		{
			name: "a group the user cannot create keys in is not offered", usingGroup: "default", model: "vip-model",
			modelGroups: []string{"vip"}, status: http.StatusNotFound,
			contains: []string{"本站没有可用的模型 vip-model"},
		},
		{
			name: "a model no group serves gets the general hint", usingGroup: "default", model: "gpt-9",
			modelGroups: nil, status: http.StatusNotFound,
			contains: []string{"本站没有可用的模型 gpt-9", "模型广场"},
		},
		{
			name: "the key's own group serving the model means no route right now", usingGroup: "default", model: "claude-sonnet-5-5",
			modelGroups: []string{"default"}, status: http.StatusServiceUnavailable,
			contains: []string{"「Claude满血」分组的 claude-sonnet-5-5 暂时没有可用线路"},
		},
		{
			name: "an auto key is not described by a group", usingGroup: "auto", model: "gpt-6.2-sol",
			modelGroups: []string{"gpt"}, status: http.StatusNotFound,
			contains: []string{"这把 API Key 不能调用 gpt-6.2-sol。请创建「GPT满血」分组的 Key。"},
		},
	}
	for _, tc := range testCases {
		t.Run(tc.name, func(t *testing.T) {
			outcome := explainGroupModelUnavailable(tc.usingGroup, tc.model, tc.modelGroups, testUsableGroups)
			assert.Equal(t, tc.status, outcome.status)
			for _, part := range tc.contains {
				assert.Contains(t, outcome.message, part)
			}
			assert.NotContains(t, outcome.message, "distributor")
			if tc.usingGroup == "default" {
				assert.NotContains(t, outcome.message, "「default」")
			}
		})
	}
}

func TestRespondGroupModelErrorUsesTheCallersFormat(t *testing.T) {
	outcome := groupModelError{status: http.StatusNotFound, message: "这把 API Key 属于「Claude满血」分组"}
	testCases := []struct {
		name   string
		path   string
		assert func(t *testing.T, body map[string]any)
	}{
		{
			name: "Anthropic messages", path: "/v1/messages",
			assert: func(t *testing.T, body map[string]any) {
				assert.Equal(t, "error", body["type"])
				errBody := body["error"].(map[string]any)
				assert.Equal(t, "not_found_error", errBody["type"])
				assert.Equal(t, outcome.message, errBody["message"])
				assert.Equal(t, "req-1", body["request_id"])
			},
		},
		{
			name: "OpenAI chat completions", path: "/v1/chat/completions",
			assert: func(t *testing.T, body map[string]any) {
				errBody := body["error"].(map[string]any)
				assert.Equal(t, "invalid_request_error", errBody["type"])
				assert.Equal(t, "model_not_found", errBody["code"])
				assert.Contains(t, errBody["message"], outcome.message)
			},
		},
		{
			name: "OpenAI responses", path: "/v1/responses",
			assert: func(t *testing.T, body map[string]any) {
				assert.Equal(t, "model_not_found", body["error"].(map[string]any)["code"])
			},
		},
		{
			name: "Gemini native", path: "/v1beta/models/gemini-4-neon:generateContent",
			assert: func(t *testing.T, body map[string]any) {
				errBody := body["error"].(map[string]any)
				assert.Equal(t, float64(http.StatusNotFound), errBody["code"])
				assert.Equal(t, "NOT_FOUND", errBody["status"])
				assert.Equal(t, outcome.message, errBody["message"])
			},
		},
	}
	gin.SetMode(gin.TestMode)
	for _, tc := range testCases {
		t.Run(tc.name, func(t *testing.T) {
			recorder := httptest.NewRecorder()
			c, _ := gin.CreateTestContext(recorder)
			c.Request = httptest.NewRequest(http.MethodPost, tc.path, nil)
			c.Set(common.RequestIdKey, "req-1")

			respondGroupModelError(c, outcome)

			require.Equal(t, http.StatusNotFound, recorder.Code)
			assert.True(t, c.IsAborted())
			var body map[string]any
			require.NoError(t, common.Unmarshal(recorder.Body.Bytes(), &body))
			tc.assert(t, body)
		})
	}
}

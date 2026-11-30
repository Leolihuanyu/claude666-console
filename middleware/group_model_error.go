package middleware

import (
	"fmt"
	"net/http"
	"slices"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/logger"
	"github.com/QuantumNous/new-api/model"
	jsplugin "github.com/QuantumNous/new-api/pkg/jsplugin"
	"github.com/QuantumNous/new-api/service"

	"github.com/gin-gonic/gin"
)

// 狮子API: when a key's group has no channel for the requested model, the
// customer gets a Chinese sentence (English after it, as RelayWrongPath does)
// naming groups by their UserUsableGroups display name, never the internal
// key or "distributor", in the error format of the API they called.

// groupModelError is the customer-facing outcome of a request whose group
// cannot serve its model.
type groupModelError struct {
	status  int
	message string
}

// explainGroupModelUnavailable picks the message for a key in usingGroup
// asking for modelName. modelGroups are the groups whose channels serve the
// model; usable maps the groups the user may create keys in to their names.
func explainGroupModelUnavailable(usingGroup, modelName string, modelGroups []string, usable map[string]string) groupModelError {
	name := func(group string) string {
		if desc := strings.TrimSpace(usable[group]); desc != "" && desc != "User group" {
			return desc
		}
		return group
	}
	if usingGroup != "auto" && slices.Contains(modelGroups, usingGroup) {
		return groupModelError{
			status: http.StatusServiceUnavailable,
			message: fmt.Sprintf("「%s」分组的 %s 暂时没有可用线路，请稍后再试。 %s has no available route in this key's group right now; please retry later.",
				name(usingGroup), modelName, modelName),
		}
	}

	var targets []string
	for _, group := range modelGroups {
		if _, ok := usable[group]; ok && group != "auto" {
			targets = append(targets, group)
		}
	}
	slices.Sort(targets)
	if len(targets) == 0 {
		return groupModelError{
			status: http.StatusNotFound,
			message: fmt.Sprintf("本站没有可用的模型 %s，请检查模型名称；可用模型见控制台「模型广场」。 The model %s is not available here; check the model name against the console's model list.",
				modelName, modelName),
		}
	}

	zhNames := make([]string, len(targets))
	enNames := make([]string, len(targets))
	for i, group := range targets {
		zhNames[i] = "「" + name(group) + "」"
		enNames[i] = name(group)
	}
	want := strings.Join(zhNames, "或")
	wantEn := strings.Join(enNames, " or ")
	if usingGroup == "" || usingGroup == "auto" {
		return groupModelError{
			status: http.StatusNotFound,
			message: fmt.Sprintf("这把 API Key 不能调用 %s。请创建%s分组的 Key。 This API key cannot call %s; create a key in the %s group.",
				modelName, want, modelName, wantEn),
		}
	}
	return groupModelError{
		status: http.StatusNotFound,
		message: fmt.Sprintf("这把 API Key 属于「%s」分组，不能调用 %s。请创建%s分组的 Key。 This API key belongs to the %s group and cannot call %s; create a key in the %s group.",
			name(usingGroup), modelName, want, name(usingGroup), modelName, wantEn),
	}
}

// hasPinnedTaskPlugin reports a task-plugin route; those keep upstream's
// plugin-specific message (noAvailableChannelMessage).
func hasPinnedTaskPlugin(c *gin.Context) bool {
	value, exists := c.Get(jsplugin.ContextKeyPinnedPlugin)
	pinned, ok := value.(jsplugin.PinnedPlugin)
	return exists && ok && pinned.Plugin != nil
}

// abortWithGroupModelUnavailable answers in the caller's API format:
// Anthropic for /v1/messages, Gemini for native Gemini routes, OpenAI
// otherwise.
func abortWithGroupModelUnavailable(c *gin.Context, usingGroup, modelName string) {
	userGroup := common.GetContextKeyString(c, constant.ContextKeyUserGroup)
	outcome := explainGroupModelUnavailable(usingGroup, modelName,
		model.GetModelEnableGroups(modelName), service.GetUserUsableGroups(userGroup))
	respondGroupModelError(c, outcome)
	logger.LogError(c.Request.Context(), common.LogText("user %d | no channel for model %q in group %q", c.GetInt("id"), modelName, usingGroup))
}

// respondGroupModelError writes outcome in the caller's API format and
// aborts the chain.
func respondGroupModelError(c *gin.Context, outcome groupModelError) {
	requestId := c.GetString(common.RequestIdKey)
	path := c.Request.URL.Path

	switch {
	case strings.HasPrefix(path, "/v1/messages"):
		errorType := "not_found_error"
		if outcome.status == http.StatusServiceUnavailable {
			errorType = "overloaded_error"
		}
		c.JSON(outcome.status, gin.H{
			"type":       "error",
			"error":      gin.H{"type": errorType, "message": outcome.message},
			"request_id": requestId,
		})
	case strings.HasPrefix(path, "/v1beta/") || strings.Contains(path, ":generateContent") ||
		strings.Contains(path, ":streamGenerateContent") || strings.Contains(path, ":embedContent") ||
		strings.Contains(path, ":batchEmbedContents"):
		status := "NOT_FOUND"
		if outcome.status == http.StatusServiceUnavailable {
			status = "UNAVAILABLE"
		}
		c.JSON(outcome.status, gin.H{"error": gin.H{"code": outcome.status, "message": outcome.message, "status": status}})
	default:
		c.JSON(outcome.status, gin.H{"error": gin.H{
			"message": common.MessageWithRequestId(outcome.message, requestId),
			"type":    "invalid_request_error",
			"param":   "model",
			"code":    "model_not_found",
		}})
	}
	c.Abort()
}

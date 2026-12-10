package service

import (
	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/tokenkit"
	"github.com/gin-gonic/gin"
)

//func GetPromptTokens(textRequest dto.GeneralOpenAIRequest, relayMode int) (int, error) {
//	switch relayMode {
//	case constant.RelayModeChatCompletions:
//		return CountTokenMessages(textRequest.Messages, textRequest.Model)
//	case constant.RelayModeCompletions:
//		return CountTokenInput(textRequest.Prompt, textRequest.Model), nil
//	case constant.RelayModeModerations:
//		return CountTokenInput(textRequest.Input, textRequest.Model), nil
//	}
//	return 0, errors.New("unknown relay mode")
//}

func ResponseText2Usage(c *gin.Context, responseText string, modeName string, promptTokens int) *dto.Usage {
	common.SetContextKey(c, constant.ContextKeyLocalCountTokens, true)
	usage := &dto.Usage{}
	usage.PromptTokens = promptTokens
	usage.CompletionTokens = tokenkit.Estimate(modeName, responseText)
	usage.TotalTokens = usage.PromptTokens + usage.CompletionTokens
	return usage
}

func ValidUsage(usage *dto.Usage) bool {
	return usage != nil && (usage.PromptTokens != 0 || usage.CompletionTokens != 0)
}

// MarkEmptyStreamNoCharge settles a stream at zero when upstream finished it
// normally (done or EOF) without reporting usage and without any output: no
// text, reasoning, tool call or image. Call it only on the path where usage is
// missing. Reconciling 2026-12-10 Gemini traffic on an OpenAI-compatible
// channel with the upstream /v1/usage showed upstream neither records nor
// bills these requests, so charging the local prompt estimate billed the
// customer for nothing. A client disconnect, timeout or scanner error keeps
// the estimate, because upstream may already be generating.
func MarkEmptyStreamNoCharge(c *gin.Context, info *relaycommon.RelayInfo, hasOutput bool) {
	if hasOutput || info == nil || info.StreamStatus == nil {
		return
	}
	switch info.StreamStatus.EndReason {
	case relaycommon.StreamEndReasonDone, relaycommon.StreamEndReasonEOF:
		common.SetContextKey(c, constant.ContextKeyEmptyResponseNoCharge, true)
	}
}

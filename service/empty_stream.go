package service

import (
	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/logger"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/gin-gonic/gin"
)

// emptyStreamChunkLimit keeps the two retained upstream chunks within 2KB.
const emptyStreamChunkLimit = 1024

// EmptyStreamEvidence records an attempt whose upstream answered 200 and then
// ended the stream (EOF) with no finish reason, no usage and no output, so the
// case can be taken to the upstream provider. Times are milliseconds since
// the request started, so a retried attempt includes the earlier attempts.
type EmptyStreamEvidence struct {
	ChannelId    int      `json:"channel_id"`
	RetryIndex   int      `json:"retry_index"`
	ChunkCount   int      `json:"chunk_count"`
	FirstChunkMs int64    `json:"first_chunk_ms,omitempty"`
	EndMs        int64    `json:"end_ms"`
	LastChunks   []string `json:"last_chunks,omitempty"`
}

// RecordEmptyStreamInterruption adds the evidence to the request so the error
// log of this attempt and the consume log of a later successful attempt carry
// it under admin_info.empty_stream_interrupted, and writes a server log line.
// The retained chunks are upstream response data only, masked and truncated;
// request bodies and keys never enter it.
func RecordEmptyStreamInterruption(c *gin.Context, info *relaycommon.RelayInfo, evidence EmptyStreamEvidence) {
	upstreamURLs := common.UpstreamAddresses(c)
	for i, chunk := range evidence.LastChunks {
		chunk = common.MaskSensitiveInfo(chunk, upstreamURLs...)
		if len(chunk) > emptyStreamChunkLimit {
			chunk = chunk[:emptyStreamChunkLimit] + "...[truncated]"
		}
		evidence.LastChunks[i] = chunk
	}
	if info != nil && info.ChannelMeta != nil {
		evidence.ChannelId = info.ChannelId
		evidence.RetryIndex = info.RetryIndex
	}
	recorded, _ := common.GetContextKeyType[[]EmptyStreamEvidence](c, constant.ContextKeyEmptyStreamInterruptions)
	common.SetContextKey(c, constant.ContextKeyEmptyStreamInterruptions, append(recorded, evidence))
	logger.LogWarn(c, common.LogText("upstream stream ended without output, finish reason or usage: channel #%d, chunks %d, first chunk %dms, end %dms, last chunks %v",
		evidence.ChannelId, evidence.ChunkCount, evidence.FirstChunkMs, evidence.EndMs, evidence.LastChunks))
}

package relayconvert

import (
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/relaykit/relayconvert/convmeta"
	"github.com/QuantumNous/new-api/relaykit/relayconvert/kitutil"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// Codex prints "OutputTextDelta without active item" for every text delta whose
// item was never opened with response.output_item.added, so converted
// Responses streams must follow the OpenAI event lifecycle exactly:
// created → in_progress → (output_item.added → part/argument events →
// output_item.done)… → completed.
func TestConvertedResponsesStreamFollowsEventLifecycle(t *testing.T) {
	tests := []struct {
		name      string
		from      types.RelayFormat
		chunks    []string
		wantTypes []string
	}{
		{
			name: "chat reasoning then text",
			from: types.RelayFormatOpenAI,
			chunks: []string{
				`{"id":"c1","model":"m","choices":[{"index":0,"delta":{"role":"assistant","reasoning_content":"Think"}}]}`,
				`{"id":"c1","model":"m","choices":[{"index":0,"delta":{"reasoning_content":"ing."}}]}`,
				`{"id":"c1","model":"m","choices":[{"index":0,"delta":{"content":"Hel"}}]}`,
				`{"id":"c1","model":"m","choices":[{"index":0,"delta":{"content":"lo"},"finish_reason":"stop"}]}`,
				`{"id":"c1","model":"m","choices":[],"usage":{"prompt_tokens":3,"completion_tokens":4,"total_tokens":7}}`,
			},
			wantTypes: []string{
				"response.created",
				"response.in_progress",
				"response.output_item.added",
				"response.reasoning_summary_part.added",
				"response.reasoning_summary_text.delta",
				"response.reasoning_summary_text.delta",
				"response.reasoning_summary_text.done",
				"response.reasoning_summary_part.done",
				"response.output_item.done",
				"response.output_item.added",
				"response.content_part.added",
				"response.output_text.delta",
				"response.output_text.delta",
				"response.output_text.done",
				"response.content_part.done",
				"response.output_item.done",
				"response.completed",
			},
		},
		{
			name: "chat text then parallel function calls",
			from: types.RelayFormatOpenAI,
			chunks: []string{
				`{"id":"c2","model":"m","choices":[{"index":0,"delta":{"role":"assistant","content":"Reading."}}]}`,
				`{"id":"c2","model":"m","choices":[{"index":0,"delta":{"tool_calls":[{"index":0,"id":"call_a","type":"function","function":{"name":"read_file","arguments":""}}]}}]}`,
				`{"id":"c2","model":"m","choices":[{"index":0,"delta":{"tool_calls":[{"index":0,"function":{"arguments":"{\"path\":\"a\"}"}}]}}]}`,
				`{"id":"c2","model":"m","choices":[{"index":0,"delta":{"tool_calls":[{"index":1,"id":"call_b","type":"function","function":{"name":"read_file","arguments":"{\"path\":\"b\"}"}}]}}]}`,
				`{"id":"c2","model":"m","choices":[{"index":0,"delta":{},"finish_reason":"tool_calls"}],"usage":{"prompt_tokens":3,"completion_tokens":4,"total_tokens":7}}`,
			},
			wantTypes: []string{
				"response.created",
				"response.in_progress",
				"response.output_item.added",
				"response.content_part.added",
				"response.output_text.delta",
				"response.output_text.done",
				"response.content_part.done",
				"response.output_item.done",
				"response.output_item.added",
				"response.function_call_arguments.delta",
				"response.output_item.added",
				"response.function_call_arguments.delta",
				"response.function_call_arguments.done",
				"response.output_item.done",
				"response.function_call_arguments.done",
				"response.output_item.done",
				"response.completed",
			},
		},
		{
			name: "chat text after reasoning resumes reasoning in a new item",
			from: types.RelayFormatOpenAI,
			chunks: []string{
				`{"id":"c3","model":"m","choices":[{"index":0,"delta":{"reasoning_content":"a"}}]}`,
				`{"id":"c3","model":"m","choices":[{"index":0,"delta":{"content":"b"}}]}`,
				`{"id":"c3","model":"m","choices":[{"index":0,"delta":{"reasoning_content":"c"}}]}`,
				`{"id":"c3","model":"m","choices":[{"index":0,"delta":{"content":"d"},"finish_reason":"stop"}]}`,
			},
		},
		{
			name: "claude thinking, text and tool use",
			from: types.RelayFormatClaude,
			chunks: []string{
				`{"type":"message_start","message":{"id":"msg_1","type":"message","role":"assistant","model":"claude-x","content":[],"usage":{"input_tokens":5,"output_tokens":1}}}`,
				`{"type":"content_block_start","index":0,"content_block":{"type":"thinking","thinking":""}}`,
				`{"type":"content_block_delta","index":0,"delta":{"type":"thinking_delta","thinking":"Plan."}}`,
				`{"type":"content_block_delta","index":0,"delta":{"type":"signature_delta","signature":"sig"}}`,
				`{"type":"content_block_stop","index":0}`,
				`{"type":"content_block_start","index":1,"content_block":{"type":"text","text":""}}`,
				`{"type":"content_block_delta","index":1,"delta":{"type":"text_delta","text":"Reading a."}}`,
				`{"type":"content_block_stop","index":1}`,
				`{"type":"content_block_start","index":2,"content_block":{"type":"tool_use","id":"toolu_1","name":"read_file","input":{}}}`,
				`{"type":"content_block_delta","index":2,"delta":{"type":"input_json_delta","partial_json":"{\"path\":"}}`,
				`{"type":"content_block_delta","index":2,"delta":{"type":"input_json_delta","partial_json":"\"a\"}"}}`,
				`{"type":"content_block_stop","index":2}`,
				`{"type":"message_delta","delta":{"stop_reason":"tool_use"},"usage":{"output_tokens":9}}`,
				`{"type":"message_stop"}`,
			},
		},
		{
			name: "gemini thought, text and function call",
			from: types.RelayFormatGemini,
			chunks: []string{
				`{"candidates":[{"content":{"role":"model","parts":[{"text":"Plan.","thought":true}]},"index":0}]}`,
				`{"candidates":[{"content":{"role":"model","parts":[{"text":"Reading a."}]},"index":0}]}`,
				`{"candidates":[{"content":{"role":"model","parts":[{"functionCall":{"name":"read_file","args":{"path":"a"}}}]},"finishReason":"STOP","index":0}],"usageMetadata":{"promptTokenCount":5,"candidatesTokenCount":9,"totalTokenCount":14}}`,
			},
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			info := &convmeta.Values{ChannelMetaAttached: true, UpstreamModelName: "upstream-model"}
			state, err := NewResponseStreamState(tt.from, types.RelayFormatOpenAIResponses, ResponseStreamOptions{
				ID:                 "resp_fixed",
				Model:              "upstream-model",
				Created:            1700000000,
				EmitSequenceNumber: true,
			})
			require.NoError(t, err)

			var results []ResponseResult
			for _, raw := range tt.chunks {
				chunk := responsesOrderTestChunk(t, tt.from, raw)
				chunkResults, err := ConvertStreamResponseChunk(nil, info, state, chunk)
				require.NoError(t, err)
				results = append(results, chunkResults...)
			}
			finalResults, err := FinalizeStreamResponse(nil, info, state)
			require.NoError(t, err)
			results = append(results, finalResults...)

			events := make([]ChatToResponsesStreamEvent, 0, len(results))
			for _, result := range results {
				event, ok := result.Value.(ChatToResponsesStreamEvent)
				require.True(t, ok, "unexpected stream value %T", result.Value)
				events = append(events, event)
			}
			requireResponsesStreamLifecycle(t, events)
			if tt.wantTypes != nil {
				gotTypes := make([]string, 0, len(events))
				for _, event := range events {
					gotTypes = append(gotTypes, event.Type)
				}
				assert.Equal(t, tt.wantTypes, gotTypes)
			}
		})
	}
}

func responsesOrderTestChunk(t *testing.T, from types.RelayFormat, raw string) any {
	t.Helper()
	switch from {
	case types.RelayFormatClaude:
		var chunk dto.ClaudeResponse
		require.NoError(t, kitutil.UnmarshalJsonStr(raw, &chunk))
		return &chunk
	case types.RelayFormatGemini:
		var chunk dto.GeminiChatResponse
		require.NoError(t, kitutil.UnmarshalJsonStr(raw, &chunk))
		return &chunk
	default:
		var chunk dto.ChatCompletionsStreamResponse
		require.NoError(t, kitutil.UnmarshalJsonStr(raw, &chunk))
		return &chunk
	}
}

type responsesLifecyclePart struct {
	text     strings.Builder
	textDone bool
	done     bool
}

type responsesLifecycleItem struct {
	outputIndex int
	itemType    string
	done        bool
	parts       map[int]*responsesLifecyclePart
	arguments   strings.Builder
}

// requireResponsesStreamLifecycle checks a Responses SSE event list against the
// OpenAI streaming lifecycle: numbering, item and part open/close order, and a
// terminal response whose output matches the streamed items.
func requireResponsesStreamLifecycle(t *testing.T, events []ChatToResponsesStreamEvent) {
	t.Helper()
	require.GreaterOrEqual(t, len(events), 3)
	require.Equal(t, "response.created", events[0].Type)
	require.Equal(t, "response.in_progress", events[1].Type)
	for i, event := range events {
		require.NotNil(t, event.Payload.SequenceNumber, "event %d %s has no sequence_number", i, event.Type)
		require.Equal(t, i, *event.Payload.SequenceNumber, "event %d %s", i, event.Type)
		require.Equal(t, event.Type, event.Payload.Type, "event %d payload type", i)
	}

	terminal := events[len(events)-1]
	require.Contains(t, []string{"response.completed", "response.incomplete", "response.failed"}, terminal.Type)
	require.NotNil(t, terminal.Payload.Response)

	items := map[string]*responsesLifecycleItem{}
	order := []string{}
	openItem := func(i int, event ChatToResponsesStreamEvent, itemType string) *responsesLifecycleItem {
		require.NotEmpty(t, event.Payload.ItemID, "event %d %s has no item_id", i, event.Type)
		item := items[event.Payload.ItemID]
		require.NotNil(t, item, "event %d %s for item %q before output_item.added", i, event.Type, event.Payload.ItemID)
		require.False(t, item.done, "event %d %s for item %q after output_item.done", i, event.Type, event.Payload.ItemID)
		require.NotNil(t, event.Payload.OutputIndex)
		require.Equal(t, item.outputIndex, *event.Payload.OutputIndex, "event %d %s output_index", i, event.Type)
		if itemType != "" {
			require.Equal(t, itemType, item.itemType, "event %d %s item type", i, event.Type)
		}
		return item
	}
	partIndex := func(event ChatToResponsesStreamEvent) int {
		if strings.HasPrefix(event.Type, "response.reasoning_summary_") {
			require.NotNil(t, event.Payload.SummaryIndex, "%s has no summary_index", event.Type)
			return *event.Payload.SummaryIndex
		}
		require.NotNil(t, event.Payload.ContentIndex, "%s has no content_index", event.Type)
		return *event.Payload.ContentIndex
	}

	for i, event := range events[2 : len(events)-1] {
		i += 2
		require.NotContains(t, []string{"response.created", "response.in_progress", "response.completed", "response.incomplete", "response.failed"}, event.Type, "event %d", i)
		switch event.Type {
		case "response.output_item.added":
			require.NotNil(t, event.Payload.Item)
			require.NotNil(t, event.Payload.OutputIndex)
			id := event.Payload.Item.ID
			require.NotEmpty(t, id)
			require.NotContains(t, items, id, "item %q added twice", id)
			require.Equal(t, len(order), *event.Payload.OutputIndex, "event %d output_index", i)
			require.Equal(t, "in_progress", event.Payload.Item.Status)
			// Text and reasoning items are sequential: a new item starts only after
			// the previous message or reasoning item is done.
			for _, prevID := range order {
				prev := items[prevID]
				if prev.itemType == "message" || prev.itemType == "reasoning" {
					require.True(t, prev.done, "event %d adds %q while %s %q is still open", i, id, prev.itemType, prevID)
				}
			}
			items[id] = &responsesLifecycleItem{
				outputIndex: *event.Payload.OutputIndex,
				itemType:    event.Payload.Item.Type,
				parts:       map[int]*responsesLifecyclePart{},
			}
			order = append(order, id)
		case "response.content_part.added", "response.reasoning_summary_part.added":
			itemType := "message"
			if event.Type == "response.reasoning_summary_part.added" {
				itemType = "reasoning"
			}
			item := openItem(i, event, itemType)
			index := partIndex(event)
			require.Equal(t, len(item.parts), index, "event %d %s index", i, event.Type)
			require.NotNil(t, event.Payload.Part, "event %d %s has no part", i, event.Type)
			item.parts[index] = &responsesLifecyclePart{}
		case "response.output_text.delta", "response.reasoning_summary_text.delta", "response.output_text.annotation.added":
			item := openItem(i, event, "")
			part := item.parts[partIndex(event)]
			require.NotNil(t, part, "event %d %s before its part was added", i, event.Type)
			require.False(t, part.textDone, "event %d %s after its text was done", i, event.Type)
			part.text.WriteString(event.Payload.Delta)
		case "response.output_text.done", "response.reasoning_summary_text.done":
			item := openItem(i, event, "")
			part := item.parts[partIndex(event)]
			require.NotNil(t, part, "event %d %s before its part was added", i, event.Type)
			require.False(t, part.textDone)
			require.NotNil(t, event.Payload.Text)
			assert.Equal(t, part.text.String(), *event.Payload.Text, "event %d %s text", i, event.Type)
			part.textDone = true
		case "response.content_part.done", "response.reasoning_summary_part.done":
			item := openItem(i, event, "")
			part := item.parts[partIndex(event)]
			require.NotNil(t, part)
			require.True(t, part.textDone, "event %d %s before the text was done", i, event.Type)
			require.False(t, part.done)
			require.NotNil(t, event.Payload.Part)
			assert.Equal(t, part.text.String(), event.Payload.Part.Text)
			part.done = true
		case "response.function_call_arguments.delta":
			item := openItem(i, event, "function_call")
			item.arguments.WriteString(event.Payload.Delta)
		case "response.function_call_arguments.done":
			item := openItem(i, event, "function_call")
			require.NotNil(t, event.Payload.Arguments)
			assert.Equal(t, item.arguments.String(), *event.Payload.Arguments)
		case "response.output_item.done":
			require.NotNil(t, event.Payload.Item)
			event.Payload.ItemID = event.Payload.Item.ID
			item := openItem(i, event, event.Payload.Item.Type)
			for index, part := range item.parts {
				require.True(t, part.done, "event %d closes %q with part %d open", i, event.Payload.Item.ID, index)
			}
			assert.Contains(t, []string{"completed", "incomplete"}, event.Payload.Item.Status)
			item.done = true
		default:
			if event.Payload.ItemID != "" {
				openItem(i, event, "")
			}
		}
	}

	gotOutput := make([]string, 0, len(terminal.Payload.Response.Output))
	for _, output := range terminal.Payload.Response.Output {
		gotOutput = append(gotOutput, output.ID)
	}
	assert.Equal(t, order, gotOutput, "terminal response output")
	for _, id := range order {
		assert.True(t, items[id].done, "item %q never got output_item.done", id)
	}
}

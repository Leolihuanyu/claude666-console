package common

import (
	"fmt"
	"strings"

	"github.com/gin-gonic/gin"
)

// Message is text shown in the web console. Key is the English source text and
// also its key in web/src/i18n/locales; Params fill its {{name}} placeholders.
// The web console translates Key with Params, so the backend only renders the
// English text, for API callers and log fallbacks. Params carry display-ready
// values: format quota with logger.FormatQuota before passing it.
type Message struct {
	Key    string         `json:"key"`
	Params map[string]any `json:"params,omitempty"`
	// LogText, when set, is what a log keeps in its content column instead of
	// the English rendering. Claude服务站 stores customer-visible top-up logs
	// in Chinese, because exports and API callers read that column as is;
	// the console still renders Key in the viewer's language.
	LogText string `json:"-"`
}

func NewMessage(key string, params ...map[string]any) *Message {
	message := &Message{Key: key}
	if len(params) > 0 {
		message.Params = params[0]
	}
	return message
}

// WithLogText sets LogText to template, which uses the same {{name}}
// placeholders as Key, filled from Params. It returns m.
func (m *Message) WithLogText(template string) *Message {
	m.LogText = m.render(template)
	return m
}

// Error renders the English text, so a Message can be returned as an error and
// reach the web console through ApiError.
func (m *Message) Error() string {
	return m.render(m.Key)
}

func (m *Message) render(template string) string {
	if len(m.Params) == 0 {
		return template
	}
	// One pass over the key, so a value that contains "{{name}}" stays as is.
	pairs := make([]string, 0, len(m.Params)*2)
	for name, value := range m.Params {
		pairs = append(pairs, "{{"+name+"}}", fmt.Sprint(value))
	}
	return strings.NewReplacer(pairs...).Replace(template)
}

// Fields returns the response fields the web console translates. Callers put
// the English text in the field their response shape already uses.
func (m *Message) Fields() gin.H {
	fields := gin.H{"message_key": m.Key}
	if len(m.Params) > 0 {
		fields["message_params"] = m.Params
	}
	return fields
}

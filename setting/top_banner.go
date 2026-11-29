package setting

import (
	"encoding/json"
	"strings"
	"sync"
	"unicode/utf8"

	"github.com/QuantumNous/new-api/common"
)

// Claude服务站: TopBanner is the announcement strip shown above every console
// and public page. The option holds a JSON object such as
// {"title":"…","content":"Markdown"}; an empty value, or one whose title and
// content are both blank, hides the banner. The console remembers a dismissal
// per banner text, so editing either field shows it again.
var TopBanner = ""

// Limits keep a mistyped paste from turning /api/status, which every page
// loads, into a large payload.
const (
	topBannerTitleMaxRunes   = 200
	topBannerContentMaxRunes = 5000
)

// TopBannerContent is the banner as /api/status serves it.
type TopBannerContent struct {
	Title   string `json:"title"`
	Content string `json:"content"`
}

var (
	topBannerMu     sync.RWMutex
	topBannerParsed *TopBannerContent
)

// ParseTopBanner decodes and validates the option value. It returns nil when
// the banner is off.
func ParseTopBanner(value string) (*TopBannerContent, error) {
	raw := json.RawMessage(strings.TrimSpace(value))
	if len(raw) == 0 {
		return nil, nil
	}
	if common.GetJsonType(raw) != "object" {
		return nil, common.NewMessage("Top banner must be a JSON object with title and content")
	}
	var banner TopBannerContent
	if err := common.Unmarshal(raw, &banner); err != nil {
		return nil, common.NewMessage("Failed to parse top banner: {{error}}", map[string]any{"error": err.Error()})
	}
	banner.Title = strings.TrimSpace(banner.Title)
	banner.Content = strings.TrimSpace(banner.Content)
	if utf8.RuneCountInString(banner.Title) > topBannerTitleMaxRunes {
		return nil, common.NewMessage("Top banner title must be at most {{max}} characters", map[string]any{"max": topBannerTitleMaxRunes})
	}
	if utf8.RuneCountInString(banner.Content) > topBannerContentMaxRunes {
		return nil, common.NewMessage("Top banner content must be at most {{max}} characters", map[string]any{"max": topBannerContentMaxRunes})
	}
	if banner.Title == "" && banner.Content == "" {
		return nil, nil
	}
	return &banner, nil
}

func ValidateTopBanner(value string) error {
	_, err := ParseTopBanner(value)
	return err
}

// UpdateTopBanner stores a new option value; an invalid value keeps the
// previous banner.
func UpdateTopBanner(value string) error {
	banner, err := ParseTopBanner(value)
	if err != nil {
		return err
	}
	topBannerMu.Lock()
	defer topBannerMu.Unlock()
	TopBanner = value
	topBannerParsed = banner
	return nil
}

// GetTopBanner returns a copy of the current banner, or nil when it is off.
func GetTopBanner() *TopBannerContent {
	topBannerMu.RLock()
	defer topBannerMu.RUnlock()
	if topBannerParsed == nil {
		return nil
	}
	banner := *topBannerParsed
	return &banner
}

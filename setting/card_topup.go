package setting

import (
	"slices"
	"strings"
	"sync"

	"github.com/QuantumNous/new-api/common"
)

// CardTopupFaceValuesOptionKey lists, in credits (¥1 = 1 credit), the card
// values the Yunmao shop behind TopUpLink sells. Claude服务站 shows them as
// price cards on /card-topup; an empty list hides that block.
const CardTopupFaceValuesOptionKey = "CardTopupFaceValues"

// The page lays the cards out in up to two rows of six on desktop.
const maxCardTopupFaceValues = 12

var cardTopupFaceValues = []int{50, 100, 200, 500, 1000, 2000}
var cardTopupFaceValuesMutex sync.RWMutex

// GetCardTopupFaceValues returns a copy of the configured card values.
func GetCardTopupFaceValues() []int {
	cardTopupFaceValuesMutex.RLock()
	defer cardTopupFaceValuesMutex.RUnlock()
	return slices.Clone(cardTopupFaceValues)
}

func CardTopupFaceValues2JSONString() string {
	data, err := common.Marshal(GetCardTopupFaceValues())
	if err != nil {
		common.SysLog(common.LogText("error marshalling card top-up face values: %s", err.Error()))
	}
	return string(data)
}

// ParseCardTopupFaceValues accepts a JSON array of positive integers in
// strictly ascending order (so no duplicates), at most 12 of them. An empty
// string counts as [].
func ParseCardTopupFaceValues(value string) ([]int, error) {
	values := []int{}
	if strings.TrimSpace(value) == "" {
		return values, nil
	}
	if err := common.UnmarshalJsonStr(value, &values); err != nil {
		return nil, common.NewMessage("Card values must be a list of positive whole numbers")
	}
	if values == nil {
		values = []int{}
	}
	if len(values) > maxCardTopupFaceValues {
		return nil, common.NewMessage("At most {{count}} card values are allowed", map[string]any{"count": maxCardTopupFaceValues})
	}
	for i, v := range values {
		if v <= 0 {
			return nil, common.NewMessage("Card values must be a list of positive whole numbers")
		}
		if i > 0 && v <= values[i-1] {
			return nil, common.NewMessage("Card values must be in ascending order without duplicates")
		}
	}
	return values, nil
}

func UpdateCardTopupFaceValuesByJSONString(value string) error {
	values, err := ParseCardTopupFaceValues(value)
	if err != nil {
		return err
	}
	cardTopupFaceValuesMutex.Lock()
	cardTopupFaceValues = values
	cardTopupFaceValuesMutex.Unlock()
	return nil
}

package setting

import (
	"maps"
	"regexp"
	"strings"
	"sync"

	"github.com/QuantumNous/new-api/common"
)

// EnterpriseGroupPrefix is how enterprise groups were marked before the
// EnterpriseGroups option existed; ent_ groups stay enterprise groups so
// accounts opened that way keep working (CLAUDE666.md, enterprise groups).
const EnterpriseGroupPrefix = "ent_"

// enterpriseGroups maps an enterprise customer's group to the name the
// customer sees for it (option EnterpriseGroups). An empty name falls back to
// the default "Enterprise exclusive".
var enterpriseGroups = map[string]string{}
var enterpriseGroupsMutex sync.RWMutex

// Channel groups are stored comma separated and group names travel in URLs,
// so an enterprise group name is kept to this set.
var enterpriseGroupNamePattern = regexp.MustCompile(`^[A-Za-z0-9_-]+$`)

// IsEnterpriseGroup reports whether group belongs to one enterprise customer,
// which no user outside that group may see or use. It is the only place that
// decides this; the console reads the result from the API.
func IsEnterpriseGroup(group string) bool {
	if group == "" {
		return false
	}
	enterpriseGroupsMutex.RLock()
	_, ok := enterpriseGroups[group]
	enterpriseGroupsMutex.RUnlock()
	if ok {
		return true
	}
	code, ok := strings.CutPrefix(group, EnterpriseGroupPrefix)
	return ok && code != ""
}

// EnterpriseGroupDisplayName returns the name configured in EnterpriseGroups,
// or "" when none is set.
func EnterpriseGroupDisplayName(group string) string {
	enterpriseGroupsMutex.RLock()
	defer enterpriseGroupsMutex.RUnlock()
	return strings.TrimSpace(enterpriseGroups[group])
}

// GetEnterpriseGroupsCopy returns the configured EnterpriseGroups entries.
func GetEnterpriseGroupsCopy() map[string]string {
	enterpriseGroupsMutex.RLock()
	defer enterpriseGroupsMutex.RUnlock()
	result := make(map[string]string, len(enterpriseGroups))
	maps.Copy(result, enterpriseGroups)
	return result
}

func EnterpriseGroups2JSONString() string {
	data, err := common.Marshal(GetEnterpriseGroupsCopy())
	if err != nil {
		common.SysLog(common.LogText("error marshalling enterprise groups: %s", err.Error()))
	}
	return string(data)
}

func UpdateEnterpriseGroupsByJSONString(jsonStr string) error {
	parsed := make(map[string]string)
	if strings.TrimSpace(jsonStr) != "" {
		if err := common.UnmarshalJsonStr(jsonStr, &parsed); err != nil {
			return err
		}
	}
	enterpriseGroupsMutex.Lock()
	enterpriseGroups = parsed
	enterpriseGroupsMutex.Unlock()
	return nil
}

// ValidateGroupVisibilityOption rejects a UserUsableGroups or EnterpriseGroups
// value that would let every user pick an enterprise group: a group cannot be
// both user selectable and enterprise exclusive. Other keys pass.
func ValidateGroupVisibilityOption(key string, value string) error {
	switch key {
	case "UserUsableGroups":
		usable := make(map[string]string)
		if err := common.UnmarshalJsonStr(value, &usable); err != nil {
			return err
		}
		for group := range usable {
			if IsEnterpriseGroup(group) {
				return common.NewMessage("Group {{group}} cannot be both user selectable and enterprise exclusive", map[string]any{"group": group})
			}
		}
	case "EnterpriseGroups":
		enterprise := make(map[string]string)
		if err := common.UnmarshalJsonStr(value, &enterprise); err != nil {
			return err
		}
		usable := GetUserUsableGroupsCopy()
		for group := range enterprise {
			if !enterpriseGroupNamePattern.MatchString(group) {
				return common.NewMessage("Enterprise group name {{group}} may only contain letters, digits, underscores and hyphens", map[string]any{"group": group})
			}
			// default is every new user's group and auto is the routing
			// pseudo-group; neither can belong to one customer.
			if group == "default" || group == "auto" {
				return common.NewMessage("Group {{group}} cannot be an enterprise group", map[string]any{"group": group})
			}
			if _, ok := usable[group]; ok {
				return common.NewMessage("Group {{group}} cannot be both user selectable and enterprise exclusive", map[string]any{"group": group})
			}
		}
	}
	return nil
}

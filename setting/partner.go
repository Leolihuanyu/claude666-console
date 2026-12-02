package setting

import (
	"encoding/json"
	"math"
	"sort"
	"strings"
	"sync"

	"github.com/QuantumNous/new-api/common"
)

// PartnerFirstTopUpTier is a welcome bonus for a user who signed up through a
// partner's link: when the user's first successful money top-up is at least
// MinAmount quota units (积分), Bonus units are added with it. Only the
// reached tier with the largest MinAmount applies; tiers never add up.
type PartnerFirstTopUpTier struct {
	MinAmount int64   `json:"min_amount"`
	Bonus     float64 `json:"bonus"`
}

// Claude服务站 partner program. PartnerFirstTopUpTiers is the raw option; the
// default is the offer agreed with the first partners (满 100 送 30,
// 满 1000 送 300).
var PartnerFirstTopUpTiers = `[{"min_amount":100,"bonus":30},{"min_amount":1000,"bonus":300}]`

// A partner's invitee normally gets the partner's tier bonus instead of the
// generic referral rewards, and the partner earns a commission instead of
// ReferralInviterBonus. PartnerReferralBonusEnabled pays the generic referral
// rewards as well; PartnerAlipayFirstTopUpBonusEnabled adds
// AlipayFirstTopUpBonus on top of the tier bonus.
var PartnerReferralBonusEnabled = false
var PartnerAlipayFirstTopUpBonusEnabled = false

var (
	partnerTiersMu sync.RWMutex
	partnerTiers   = mustParsePartnerTiers(PartnerFirstTopUpTiers)
)

func mustParsePartnerTiers(value string) []PartnerFirstTopUpTier {
	tiers, err := ParsePartnerFirstTopUpTiers(value)
	if err != nil {
		panic(err)
	}
	return tiers
}

// ParsePartnerFirstTopUpTiers decodes and validates the option value; an empty
// value or [] turns the tier bonus off. Tiers come back sorted by MinAmount.
func ParsePartnerFirstTopUpTiers(value string) ([]PartnerFirstTopUpTier, error) {
	raw := json.RawMessage(strings.TrimSpace(value))
	if len(raw) == 0 {
		return []PartnerFirstTopUpTier{}, nil
	}
	if common.GetJsonType(raw) != "array" {
		return nil, common.NewMessage("Partner first top-up tiers must be a JSON array")
	}
	var entries []struct {
		MinAmount float64 `json:"min_amount"`
		Bonus     float64 `json:"bonus"`
	}
	if err := common.Unmarshal(raw, &entries); err != nil {
		return nil, common.NewMessage("Failed to parse partner first top-up tiers: {{error}}", map[string]any{"error": err.Error()})
	}
	tiers := make([]PartnerFirstTopUpTier, 0, len(entries))
	seen := make(map[int64]bool, len(entries))
	for _, entry := range entries {
		if entry.MinAmount <= 0 || entry.MinAmount != math.Trunc(entry.MinAmount) || entry.MinAmount > math.MaxInt32 {
			return nil, common.NewMessage("Partner first top-up tier min_amount must be a positive integer")
		}
		if !(entry.Bonus > 0) || math.IsInf(entry.Bonus, 0) {
			return nil, common.NewMessage("Partner first top-up tier bonus must be greater than 0")
		}
		minAmount := int64(entry.MinAmount)
		if seen[minAmount] {
			return nil, common.NewMessage("Duplicate partner first top-up tier for {{amount}}", map[string]any{"amount": minAmount})
		}
		seen[minAmount] = true
		tiers = append(tiers, PartnerFirstTopUpTier{MinAmount: minAmount, Bonus: entry.Bonus})
	}
	sort.Slice(tiers, func(i, j int) bool { return tiers[i].MinAmount < tiers[j].MinAmount })
	return tiers, nil
}

func ValidatePartnerFirstTopUpTiers(value string) error {
	_, err := ParsePartnerFirstTopUpTiers(value)
	return err
}

func UpdatePartnerFirstTopUpTiersByJsonString(value string) error {
	tiers, err := ParsePartnerFirstTopUpTiers(value)
	if err != nil {
		return err
	}
	partnerTiersMu.Lock()
	defer partnerTiersMu.Unlock()
	PartnerFirstTopUpTiers = value
	partnerTiers = tiers
	return nil
}

// GetPartnerFirstTopUpTiers returns a copy of the tiers sorted by MinAmount.
func GetPartnerFirstTopUpTiers() []PartnerFirstTopUpTier {
	partnerTiersMu.RLock()
	defer partnerTiersMu.RUnlock()
	return append([]PartnerFirstTopUpTier(nil), partnerTiers...)
}

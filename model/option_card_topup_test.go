package model

import (
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func useCardTopupFaceValuesState(t *testing.T) {
	t.Helper()
	previousMap := common.OptionMap
	previousValues := setting.CardTopupFaceValues2JSONString()
	t.Cleanup(func() {
		common.OptionMap = previousMap
		require.NoError(t, setting.UpdateCardTopupFaceValuesByJSONString(previousValues))
	})
	common.OptionMap = map[string]string{}
}

func TestCardTopupFaceValuesDefaultLeavesOutTheTwentyCreditCard(t *testing.T) {
	assert.Equal(t, []int{50, 100, 200, 500, 1000, 2000}, setting.GetCardTopupFaceValues())
}

func TestCardTopupFaceValuesOptionIsStoredAndServed(t *testing.T) {
	db := useFrontendOptionMigrationDB(t)
	useCardTopupFaceValuesState(t)

	require.NoError(t, UpdateOption(setting.CardTopupFaceValuesOptionKey, "[30,300,3000]"))
	assert.Equal(t, "[30,300,3000]", requireOptionValue(t, db, setting.CardTopupFaceValuesOptionKey))
	assert.Equal(t, []int{30, 300, 3000}, setting.GetCardTopupFaceValues())

	// [] hides the card values on /card-topup.
	require.NoError(t, UpdateOption(setting.CardTopupFaceValuesOptionKey, "[]"))
	assert.Equal(t, []int{}, setting.GetCardTopupFaceValues())
}

func TestCardTopupFaceValuesOptionRejectsInvalidLists(t *testing.T) {
	useFrontendOptionMigrationDB(t)
	useCardTopupFaceValuesState(t)
	require.NoError(t, UpdateOption(setting.CardTopupFaceValuesOptionKey, "[50,100]"))

	for _, value := range []string{
		"50,100",
		`{"a":1}`,
		`["50"]`,
		"[0,50]",
		"[-50]",
		"[50.5]",
		"[100,50]",
		"[50,50]",
		"[1,2,3,4,5,6,7,8,9,10,11,12,13]",
	} {
		t.Run(value, func(t *testing.T) {
			assert.Error(t, UpdateOption(setting.CardTopupFaceValuesOptionKey, value))
			assert.Equal(t, []int{50, 100}, setting.GetCardTopupFaceValues())
		})
	}
	require.NoError(t, validateOptionValue(setting.CardTopupFaceValuesOptionKey, "[1,2,3,4,5,6,7,8,9,10,11,12]"))
}

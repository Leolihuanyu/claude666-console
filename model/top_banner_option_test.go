package model

import (
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func useTopBannerOptionState(t *testing.T) {
	t.Helper()
	previousMap := common.OptionMap
	previousBanner := setting.TopBanner
	t.Cleanup(func() {
		common.OptionMap = previousMap
		require.NoError(t, setting.UpdateTopBanner(previousBanner))
	})
	common.OptionMap = map[string]string{}
	require.NoError(t, setting.UpdateTopBanner(""))
}

func TestTopBannerOptionIsStoredAndServed(t *testing.T) {
	db := useFrontendOptionMigrationDB(t)
	useTopBannerOptionState(t)

	value := `{"title":"  Claude 降价 + 计费单位调整 ","content":"1. **Claude** 降价约 13%\n2. 1 元 = 1 积分"}`
	require.NoError(t, UpdateOption("TopBanner", value))

	assert.Equal(t, value, requireOptionValue(t, db, "TopBanner"))
	assert.Equal(t, value, common.OptionMap["TopBanner"])
	assert.Equal(t, &setting.TopBannerContent{
		Title:   "Claude 降价 + 计费单位调整",
		Content: "1. **Claude** 降价约 13%\n2. 1 元 = 1 积分",
	}, setting.GetTopBanner())
}

func TestTopBannerOptionBlankValuesTurnTheBannerOff(t *testing.T) {
	useFrontendOptionMigrationDB(t)
	useTopBannerOptionState(t)

	for _, value := range []string{"", "   ", `{}`, `{"title":"  ","content":"\n"}`} {
		require.NoError(t, UpdateOption("TopBanner", `{"content":"on"}`))
		require.NotNil(t, setting.GetTopBanner())

		require.NoError(t, UpdateOption("TopBanner", value), value)
		assert.Nil(t, setting.GetTopBanner(), value)
	}
}

func TestTopBannerOptionContentOnlyIsShown(t *testing.T) {
	useFrontendOptionMigrationDB(t)
	useTopBannerOptionState(t)

	require.NoError(t, UpdateOption("TopBanner", `{"content":"维护通知"}`))
	assert.Equal(t, &setting.TopBannerContent{Content: "维护通知"}, setting.GetTopBanner())
}

func TestTopBannerOptionRejectsInvalidValuesAndKeepsTheBanner(t *testing.T) {
	db := useFrontendOptionMigrationDB(t)
	useTopBannerOptionState(t)
	require.NoError(t, UpdateOption("TopBanner", `{"title":"kept"}`))

	for _, value := range []string{
		`plain text`,
		`["title"]`,
		`{"title":1}`,
		`{"title":"` + strings.Repeat("长", 201) + `"}`,
		`{"content":"` + strings.Repeat("a", 5001) + `"}`,
	} {
		assert.Error(t, UpdateOption("TopBanner", value), value)
	}
	assert.Equal(t, `{"title":"kept"}`, requireOptionValue(t, db, "TopBanner"))
	assert.Equal(t, &setting.TopBannerContent{Title: "kept"}, setting.GetTopBanner())
}

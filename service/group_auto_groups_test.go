package service

import (
	"fmt"
	"net/http/httptest"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/setting"
	"github.com/QuantumNous/new-api/setting/ratio_setting"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func configureRequestAutoGroupsTest(t *testing.T) {
	t.Helper()
	originalMax := setting.GetMaxTokenAutoGroups()
	originalAutoGroups := setting.AutoGroups2JsonString()
	originalUsableGroups := setting.UserUsableGroups2JSONString()
	originalRatios := ratio_setting.GroupRatio2JSONString()
	require.NoError(t, setting.UpdateMaxTokenAutoGroups("2"))
	require.NoError(t, setting.UpdateAutoGroupsByJsonString(`["vip","default","svip"]`))
	require.NoError(t, setting.UpdateUserUsableGroupsByJSONString(`{"default":"Default","vip":"VIP","svip":"SVIP"}`))
	require.NoError(t, ratio_setting.UpdateGroupRatioByJSONString(`{"default":1,"vip":1,"svip":1}`))
	t.Cleanup(func() {
		require.NoError(t, setting.UpdateMaxTokenAutoGroups(fmt.Sprintf("%d", originalMax)))
		require.NoError(t, setting.UpdateAutoGroupsByJsonString(originalAutoGroups))
		require.NoError(t, setting.UpdateUserUsableGroupsByJSONString(originalUsableGroups))
		require.NoError(t, ratio_setting.UpdateGroupRatioByJSONString(originalRatios))
	})
}

func newRequestAutoGroupsContext() *gin.Context {
	gin.SetMode(gin.TestMode)
	ctx, _ := gin.CreateTestContext(httptest.NewRecorder())
	return ctx
}

func TestGetRequestAutoGroupsInheritedListIsNotLimited(t *testing.T) {
	configureRequestAutoGroupsTest(t)
	ctx := newRequestAutoGroupsContext()

	groups := GetRequestAutoGroups(ctx, "default")

	assert.Equal(t, []string{"vip", "default", "svip"}, groups)
}

func TestGetRequestAutoGroupsFiltersBeforeApplyingCurrentLimit(t *testing.T) {
	configureRequestAutoGroupsTest(t)
	ctx := newRequestAutoGroupsContext()
	common.SetContextKey(ctx, constant.ContextKeyTokenAutoGroups, []string{"revoked", "vip", "default", "svip"})
	require.NoError(t, setting.UpdateAutoGroupsByJsonString(`[]`))

	groups := GetRequestAutoGroups(ctx, "default")

	assert.Equal(t, []string{"vip", "default"}, groups)
	require.NoError(t, setting.UpdateMaxTokenAutoGroups("1"))
	assert.Equal(t, []string{"vip"}, GetRequestAutoGroups(ctx, "default"))
}

func TestGetRequestAutoGroupsDoesNotFallBackAfterPermissionChange(t *testing.T) {
	configureRequestAutoGroupsTest(t)
	ctx := newRequestAutoGroupsContext()
	common.SetContextKey(ctx, constant.ContextKeyTokenAutoGroups, []string{"vip"})
	require.NoError(t, setting.UpdateUserUsableGroupsByJSONString(`{"default":"Default"}`))

	groups := GetRequestAutoGroups(ctx, "default")

	assert.Empty(t, groups)
}

// configureEnterpriseGroupsTest sets EnterpriseGroups and
// GroupSpecialUsableGroup on top of configureRequestAutoGroupsTest and
// restores both afterwards.
func configureEnterpriseGroupsTest(t *testing.T, enterprise string, special string) {
	t.Helper()
	configureRequestAutoGroupsTest(t)
	originalEnterprise := setting.EnterpriseGroups2JSONString()
	specialMap := ratio_setting.GetGroupRatioSetting().GroupSpecialUsableGroup
	originalSpecial := specialMap.MarshalJSONString()
	require.NoError(t, setting.UpdateEnterpriseGroupsByJSONString(enterprise))
	require.NoError(t, specialMap.UnmarshalJSON([]byte(special)))
	t.Cleanup(func() {
		require.NoError(t, setting.UpdateEnterpriseGroupsByJSONString(originalEnterprise))
		require.NoError(t, specialMap.UnmarshalJSON([]byte(originalSpecial)))
	})
}

func TestEnterpriseGroupIsVisibleOnlyToItsOwnUser(t *testing.T) {
	configureEnterpriseGroupsTest(t, `{"acme":"Acme 专属","beta":""}`, `{}`)
	require.NoError(t, ratio_setting.UpdateGroupRatioByJSONString(`{"default":1,"vip":1,"svip":1,"acme":1.1,"beta":1.2,"ent_old":1.3}`))

	own := GetUserUsableGroups("acme")
	assert.Equal(t, "Acme 专属", own["acme"])
	assert.True(t, IsUserSelectableGroup("acme", "acme"))
	assert.Equal(t, 1.1, GetUserGroupRatio("acme", "acme"))
	assert.Equal(t, EnterpriseGroupDescription, GetUserUsableGroups("beta")["beta"])

	// Administrators are usually in default; they get no enterprise group either.
	for _, other := range []string{"default", "vip", "enterprise", "beta", "ent_old", ""} {
		groups := GetUserUsableGroups(other)
		assert.NotContains(t, groups, "acme", other)
		assert.False(t, IsUserSelectableGroup(other, "acme"), other)
	}
	assert.Equal(t, "User group", GetUserUsableGroups("enterprise")["enterprise"])
	assert.Equal(t, "User group", GetUserUsableGroups("ent_")["ent_"])

	// A group removed from EnterpriseGroups and GroupRatio is gone everywhere.
	require.NoError(t, setting.UpdateEnterpriseGroupsByJSONString(`{"beta":""}`))
	require.NoError(t, ratio_setting.UpdateGroupRatioByJSONString(`{"default":1,"vip":1,"svip":1,"beta":1.2}`))
	assert.False(t, setting.IsEnterpriseGroup("acme"))
	assert.False(t, IsUserSelectableGroup("acme", "acme"))
}

func TestEnterpriseGroupIsHiddenEvenIfListedForOthers(t *testing.T) {
	configureEnterpriseGroupsTest(t, `{"acme":"Acme"}`, `{"default":{"+:acme":"leak"}}`)
	require.NoError(t, setting.UpdateUserUsableGroupsByJSONString(`{"default":"Default","acme":"leak"}`))
	require.NoError(t, ratio_setting.UpdateGroupRatioByJSONString(`{"default":1,"acme":1.1}`))

	assert.NotContains(t, GetUserUsableGroups("default"), "acme")
	assert.False(t, IsUserSelectableGroup("default", "acme"))
}

func TestLegacyEntPrefixGroupKeepsSpecialUsableName(t *testing.T) {
	// Production's first enterprise group predates EnterpriseGroups.
	configureEnterpriseGroupsTest(t, `{}`, `{"ent_adradar":{"+:ent_adradar":"Adradar 专属"}}`)
	require.NoError(t, ratio_setting.UpdateGroupRatioByJSONString(`{"default":1,"ent_adradar":1.1}`))

	assert.True(t, setting.IsEnterpriseGroup("ent_adradar"))
	assert.Equal(t, "Adradar 专属", GetUserUsableGroups("ent_adradar")["ent_adradar"])
	assert.Equal(t, "Adradar 专属", EnterpriseGroupLabel("ent_adradar"))
	assert.NotContains(t, GetUserUsableGroups("default"), "ent_adradar")

	// The GroupSpecialUsableGroup name still wins once it is also listed.
	require.NoError(t, setting.UpdateEnterpriseGroupsByJSONString(`{"ent_adradar":"Other"}`))
	assert.Equal(t, "Adradar 专属", GetUserUsableGroups("ent_adradar")["ent_adradar"])
	assert.Equal(t, EnterpriseGroupDescription, GetUserUsableGroups("ent_plain")["ent_plain"])
}

func TestGroupCannotBeBothSelectableAndEnterprise(t *testing.T) {
	configureEnterpriseGroupsTest(t, `{"acme":""}`, `{}`)

	assert.Error(t, setting.ValidateGroupVisibilityOption("UserUsableGroups", `{"default":"Default","acme":"Acme"}`))
	assert.Error(t, setting.ValidateGroupVisibilityOption("UserUsableGroups", `{"ent_x":"X"}`))
	assert.NoError(t, setting.ValidateGroupVisibilityOption("UserUsableGroups", `{"default":"Default","vip":"VIP"}`))

	assert.Error(t, setting.ValidateGroupVisibilityOption("EnterpriseGroups", `{"vip":"VIP 专属"}`))
	assert.NoError(t, setting.ValidateGroupVisibilityOption("EnterpriseGroups", `{"acme":"","new-co_2":"New"}`))
	for _, name := range []string{"has space", "a,b", "中文", "default", "auto"} {
		assert.Error(t, setting.ValidateGroupVisibilityOption("EnterpriseGroups", `{"`+name+`":""}`), name)
	}
}

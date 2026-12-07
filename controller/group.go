package controller

import (
	"net/http"

	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting"
	"github.com/QuantumNous/new-api/setting/ratio_setting"

	"github.com/gin-gonic/gin"
)

func GetGroups(c *gin.Context) {
	groupNames := make([]string, 0)
	for groupName := range ratio_setting.GetGroupRatioCopy() {
		groupNames = append(groupNames, groupName)
	}
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "",
		"data":    groupNames,
	})
}

// GetEnterpriseGroups lists, for administrators, every enterprise group
// (EnterpriseGroups entries and priced ent_ groups) with the name its
// customer sees, so admin pages mark them by the server's rule.
func GetEnterpriseGroups(c *gin.Context) {
	names := make(map[string]struct{})
	for groupName := range ratio_setting.GetGroupRatioCopy() {
		names[groupName] = struct{}{}
	}
	for groupName := range setting.GetEnterpriseGroupsCopy() {
		names[groupName] = struct{}{}
	}
	groups := make(map[string]string)
	for groupName := range names {
		if setting.IsEnterpriseGroup(groupName) {
			groups[groupName] = service.EnterpriseGroupLabel(groupName)
		}
	}
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "",
		"data":    groups,
	})
}

func GetUserGroups(c *gin.Context) {
	usableGroups := make(map[string]map[string]any)
	userGroup := ""
	userId := c.GetInt("id")
	userGroup, _ = model.GetUserGroup(userId, false)
	userUsableGroups := service.GetUserUsableGroups(userGroup)
	for groupName, _ := range ratio_setting.GetGroupRatioCopy() {
		// UserUsableGroups contains the groups that the user can use
		if desc, ok := userUsableGroups[groupName]; ok {
			usableGroups[groupName] = map[string]any{
				"ratio": service.GetUserGroupRatio(userGroup, groupName),
				"desc":  desc,
			}
			// GetUserUsableGroups lists an enterprise group only for its own
			// users; the flag lets the console mark it without its own rule.
			if setting.IsEnterpriseGroup(groupName) {
				usableGroups[groupName]["enterprise"] = true
			}
		}
	}
	if _, ok := userUsableGroups["auto"]; ok {
		usableGroups["auto"] = map[string]any{
			"ratio": "auto",
			"desc":  setting.GetUsableGroupDescription("auto"),
		}
	}
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "",
		"data":    usableGroups,
	})
}

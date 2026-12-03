package controller

import (
	"strconv"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"

	"github.com/gin-gonic/gin"
)

// Claude服务站 partner program (博主分成). Partners see their own report at
// /api/user/partner/self; admins manage partners and payouts under
// /api/partner. The report a partner sees carries no invitee id, email or
// full username, and no cost or margin figure.

// GetSelfPartnerReport answers only active partners, whatever the wallet's
// referral settings are.
func GetSelfPartnerReport(c *gin.Context) {
	userId := c.GetInt("id")
	if !model.IsActivePartner(userId) {
		common.ApiError(c, model.ErrPartnerNotFound)
		return
	}
	report, err := model.GetPartnerReport(userId, time.Now())
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, report)
}

func AdminListPartners(c *gin.Context) {
	items, err := model.ListPartners(time.Now())
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, items)
}

func partnerUserIdParam(c *gin.Context) (int, bool) {
	userId, err := strconv.Atoi(c.Param("user_id"))
	if err != nil || userId <= 0 {
		common.ApiErrorT(c, "Invalid parameters")
		return 0, false
	}
	return userId, true
}

func AdminGetPartnerReport(c *gin.Context) {
	userId, ok := partnerUserIdParam(c)
	if !ok {
		return
	}
	report, err := model.GetPartnerReport(userId, time.Now())
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, report)
}

type savePartnerRequest struct {
	UserId           int      `json:"user_id"`
	CommissionRate   *float64 `json:"commission_rate"`
	CommissionMonths *int     `json:"commission_months"`
	TierBonusEnabled *bool    `json:"tier_bonus_enabled"`
	Enabled          *bool    `json:"enabled"`
	PublicName       string   `json:"public_name"`
}

// AdminSavePartner creates or updates a partner; omitted fields take the
// program defaults (8%, 6 months, tier bonus on, enabled).
func AdminSavePartner(c *gin.Context) {
	var req savePartnerRequest
	if err := c.ShouldBindJSON(&req); err != nil || req.UserId <= 0 {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	input := model.Partner{
		UserId:           req.UserId,
		CommissionRate:   model.DefaultPartnerCommissionRate,
		CommissionMonths: model.DefaultPartnerCommissionMonths,
		TierBonusEnabled: true,
		Enabled:          true,
		PublicName:       req.PublicName,
	}
	if req.CommissionRate != nil {
		input.CommissionRate = *req.CommissionRate
	}
	if req.CommissionMonths != nil {
		input.CommissionMonths = *req.CommissionMonths
	}
	if req.TierBonusEnabled != nil {
		input.TierBonusEnabled = *req.TierBonusEnabled
	}
	if req.Enabled != nil {
		input.Enabled = *req.Enabled
	}
	partner, err := model.SavePartner(input)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, partner)
}

func AdminSetPartnerAffCode(c *gin.Context) {
	userId, ok := partnerUserIdParam(c)
	if !ok {
		return
	}
	var req struct {
		AffCode string `json:"aff_code"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	code, err := model.SetPartnerAffCode(userId, req.AffCode)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{"aff_code": code})
}

func AdminSetPartnerAdjustment(c *gin.Context) {
	userId, ok := partnerUserIdParam(c)
	if !ok {
		return
	}
	var req struct {
		Adjustment float64 `json:"adjustment"`
		Remark     string  `json:"remark"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	if err := model.SetPartnerAdjustment(userId, c.Param("month"), req.Adjustment, req.Remark); err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, nil)
}

// AdminMarkPartnerMonthPaid takes paid_on as YYYY-MM-DD in China time.
func AdminMarkPartnerMonthPaid(c *gin.Context) {
	userId, ok := partnerUserIdParam(c)
	if !ok {
		return
	}
	var req struct {
		PaidOn string `json:"paid_on"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	paidOn, err := time.ParseInLocation("2006-01-02", strings.TrimSpace(req.PaidOn), model.PartnerZone)
	if err != nil {
		common.ApiErrorT(c, "Payment date must look like 2026-01-15")
		return
	}
	if err := model.MarkPartnerMonthPaid(userId, c.Param("month"), paidOn.Unix(), time.Now()); err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, nil)
}

func AdminMarkPartnerMonthUnpaid(c *gin.Context) {
	userId, ok := partnerUserIdParam(c)
	if !ok {
		return
	}
	if err := model.MarkPartnerMonthUnpaid(userId, c.Param("month")); err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, nil)
}

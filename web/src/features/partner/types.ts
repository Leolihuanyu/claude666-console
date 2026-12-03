/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
// Mirrors model.PartnerReport and friends in model/partner.go. Money is CNY.

export type ApiResponse<T = unknown> = {
  success?: boolean
  message?: string
  data?: T
}

export type Partner = {
  user_id: number
  commission_rate: number
  commission_months: number
  tier_bonus_enabled: boolean
  enabled: boolean
  /** Name invitees see on the first top-up offer; empty = invite code. */
  public_name: string
  created_at: number
  updated_at: number
}

export type PartnerSummary = {
  invitee_count: number
  paying_count: number
  month_recharge: number
  total_recharge: number
  month_commission: number
  total_commission: number
  paid_amount: number
  unpaid_amount: number
}

export type PartnerSettlementStatus = 'unpaid' | 'paid'

export type PartnerMonth = {
  month: string
  base: number
  adjustment: number
  commission: number
  status: PartnerSettlementStatus
  paid_at: number
  remark: string
}

export type PartnerTopUpRow = {
  complete_time: number
  month: string
  masked_username: string
  money: number
  commission: number
  in_window: boolean
}

export type PartnerReport = {
  partner: Partner
  aff_code: string
  summary: PartnerSummary
  months: PartnerMonth[]
  topups: PartnerTopUpRow[]
}

export type PartnerListItem = Partner & {
  username: string
  display_name: string
  aff_code: string
  invitee_count: number
  unpaid_amount: number
}

export type SavePartnerRequest = {
  user_id: number
  commission_rate: number
  commission_months: number
  tier_bonus_enabled: boolean
  enabled: boolean
  public_name: string
}

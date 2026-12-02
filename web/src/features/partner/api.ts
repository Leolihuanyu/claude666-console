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
import { api } from '@/lib/api'

import type {
  ApiResponse,
  Partner,
  PartnerListItem,
  PartnerReport,
  SavePartnerRequest,
} from './types'

export const partnerQueryKeys = {
  self: ['partner', 'self'] as const,
  list: ['partner', 'admin', 'list'] as const,
  report: (userId: number) => ['partner', 'admin', 'report', userId] as const,
}

export async function getSelfPartnerReport() {
  const res = await api.get<ApiResponse<PartnerReport>>(
    '/api/user/partner/self'
  )
  return res.data
}

export async function listPartners() {
  const res = await api.get<ApiResponse<PartnerListItem[]>>('/api/partner')
  return res.data
}

export async function getPartnerReport(userId: number) {
  const res = await api.get<ApiResponse<PartnerReport>>(
    `/api/partner/${userId}`
  )
  return res.data
}

export async function savePartner(request: SavePartnerRequest) {
  const res = await api.post<ApiResponse<Partner>>('/api/partner', request)
  return res.data
}

export async function setPartnerAffCode(userId: number, affCode: string) {
  const res = await api.put<ApiResponse<{ aff_code: string }>>(
    `/api/partner/${userId}/aff_code`,
    { aff_code: affCode }
  )
  return res.data
}

export async function setPartnerAdjustment(
  userId: number,
  month: string,
  adjustment: number,
  remark: string
) {
  const res = await api.put<ApiResponse>(
    `/api/partner/${userId}/settlements/${month}`,
    { adjustment, remark }
  )
  return res.data
}

/** paidOn is YYYY-MM-DD, read by the server in China time. */
export async function markPartnerMonthPaid(
  userId: number,
  month: string,
  paidOn: string
) {
  const res = await api.post<ApiResponse>(
    `/api/partner/${userId}/settlements/${month}/paid`,
    { paid_on: paidOn }
  )
  return res.data
}

export async function markPartnerMonthUnpaid(userId: number, month: string) {
  const res = await api.delete<ApiResponse>(
    `/api/partner/${userId}/settlements/${month}/paid`
  )
  return res.data
}

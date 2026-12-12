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
import {
  createServerError,
  requireServerSuccess,
} from '@/lib/server-error-message'

import type { TopUpResult } from './lib/first-topup'
import type {
  ConsoleOverview,
  ConsoleTopUpRecord,
  ServiceStatus,
  UsageHour,
  UsageSummary,
  UsdtOrder,
} from './types'

type ApiResponse<T> = {
  success: boolean
  message?: string
  data?: T
}

export const consoleQueryKeys = {
  overview: ['console', 'overview'] as const,
  serviceStatus: ['console', 'service-status'] as const,
  usageSummary: (params: Record<string, unknown>) =>
    ['console', 'usage-summary', params] as const,
  usageHours: (params: Record<string, unknown>) =>
    ['console', 'usage-hours', params] as const,
  usdtOrders: (page: number) => ['console', 'usdt-orders', page] as const,
  usdtOrder: (tradeNo: string) => ['console', 'usdt-order', tradeNo] as const,
}

/**
 * Payment endpoints answer `{message: "success", data}` or, on failure,
 * `{message: "error", data, message_key, message_params}`.
 */
type PaymentResponse<T> = {
  success?: boolean
  message?: string
  data?: T | string
}

function requirePaymentSuccess<T>(body: PaymentResponse<T>): T {
  if (body.success === true || body.message === 'success') return body.data as T
  throw createServerError(body)
}

/** CNY to pay for `amount` credits and the USDT estimate at the shown rate. */
export async function getUsdtQuote(
  amount: number
): Promise<{ money: string; usdt: string }> {
  const res = await api.post<PaymentResponse<{ money: string; usdt: string }>>(
    '/api/user/usdt/amount',
    { amount },
    { skipBusinessError: true } as Record<string, unknown>
  )
  return requirePaymentSuccess(res.data)
}

/** Create a USDT order in epusdt; the result carries the cashier link. */
export async function createUsdtOrder(
  amount: number,
  network: string
): Promise<UsdtOrder> {
  const res = await api.post<PaymentResponse<UsdtOrder>>(
    '/api/user/usdt/pay',
    { amount, network },
    { skipBusinessError: true } as Record<string, unknown>
  )
  return requirePaymentSuccess(res.data)
}

export async function getUsdtOrders(
  page: number,
  pageSize: number
): Promise<{ items: UsdtOrder[]; total: number }> {
  const res = await api.get<
    ApiResponse<{ items: UsdtOrder[] | null; total: number }>
  >('/api/user/usdt/orders', { params: { p: page, page_size: pageSize } })
  const data = requireServerSuccess(res.data).data
  return { items: data?.items ?? [], total: data?.total ?? 0 }
}

/** One USDT order; asking about a pending one also checks epusdt. */
export async function getUsdtOrder(tradeNo: string): Promise<UsdtOrder> {
  const res = await api.get<ApiResponse<UsdtOrder>>(
    `/api/user/usdt/orders/${encodeURIComponent(tradeNo)}`
  )
  return requireServerSuccess(res.data).data as UsdtOrder
}

export async function getConsoleOverview(): Promise<ConsoleOverview> {
  const res = await api.get<ApiResponse<ConsoleOverview>>(
    '/api/user/console/overview'
  )
  return requireServerSuccess(res.data).data as ConsoleOverview
}

/** The caller's top-up orders and redeemed codes, newest first. */
export async function getConsoleTopUps(
  page: number,
  pageSize: number
): Promise<{ items: ConsoleTopUpRecord[]; total: number }> {
  const res = await api.get<
    ApiResponse<{ items: ConsoleTopUpRecord[] | null; total: number }>
  >('/api/user/console/topups', { params: { p: page, page_size: pageSize } })
  const data = requireServerSuccess(res.data).data
  return { items: data?.items ?? [], total: data?.total ?? 0 }
}

export async function getServiceStatus(): Promise<ServiceStatus> {
  const res = await api.get<ApiResponse<ServiceStatus>>(
    '/api/user/console/service-status'
  )
  return requireServerSuccess(res.data).data as ServiceStatus
}

export async function getUsageSummary(
  params: Record<string, unknown>
): Promise<UsageSummary> {
  const res = await api.get<ApiResponse<UsageSummary>>(
    '/api/log/self/summary',
    { params }
  )
  return requireServerSuccess(res.data).data as UsageSummary
}

/** The caller's usage per hour, same filters as `getUsageSummary`. */
export async function getUsageHours(
  params: Record<string, unknown>
): Promise<UsageHour[]> {
  const res = await api.get<ApiResponse<UsageHour[]>>('/api/log/self/hours', {
    params,
  })
  return (requireServerSuccess(res.data).data as UsageHour[] | null) ?? []
}

/** One of the user's own orders; another user's order reads as not_found. */
export async function getTopUpResult(tradeNo: string): Promise<TopUpResult> {
  const res = await api.get<ApiResponse<TopUpResult>>(
    '/api/user/topup/result',
    { params: { trade_no: tradeNo } }
  )
  return requireServerSuccess(res.data).data as TopUpResult
}

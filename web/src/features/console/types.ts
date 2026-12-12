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
/** Vendor families the console groups spend and service status by. */
export type ModelFamily = 'claude' | 'gpt' | 'gemini' | 'other'

/** One China-time day of the user's spend on one model (quota units). */
export interface DailySpend {
  date: string
  model_name: string
  family: ModelFamily
  count: number
  quota: number
  token_used: number
  cache_read_tokens: number
}

export interface TodayStats {
  requests: number
  failed: number
  input_tokens: number
  output_tokens: number
  cache_read_tokens: number
  quota: number
}

/** GET /api/user/console/overview */
export interface ConsoleOverview {
  quota: number
  used_quota: number
  today: TodayStats
  daily: DailySpend[]
  /** Today in China time, YYYY-MM-DD; the day boundary of `daily`. */
  today_date: string
  /** Money of all successful top-ups, all time (CNY). */
  total_paid: number
  /** Face value of redeemed 云猫 card codes, all time (CNY). */
  total_card_paid?: number
  /** Credit of other redeemed codes, all time (quota units). */
  total_redeemed_credits?: number
}

/**
 * One line of 钱包与账单's top-up records (GET /api/user/console/topups): a
 * top-up order or a redeemed code.
 */
export interface ConsoleTopUpRecord {
  /** `t<order id>` or `r<code id>`. */
  id: string
  /** Order number, or the redeemed code's first characters, masked. */
  trade_no: string
  /** `alipay` and the other gateways, `card` (云猫 card) or `redemption`. */
  payment_method: string
  /** CNY paid; null for a code that is not a card. */
  money: number | null
  /** Credit in quota units, without the bonus. */
  amount: number
  /** Bonus credited with the order, in quota. */
  bonus_quota: number
  status: 'success' | 'pending' | 'expired' | string
  create_time: number
  complete_time: number
}

/** One of the caller's USDT top-ups as `/api/user/usdt/orders` returns it. */
export interface UsdtOrder {
  trade_no: string
  /** `expired`: the cashier closed unpaid; a verified late payment can still complete it. */
  status: 'pending' | 'success' | 'expired' | 'failed'
  /** Credits ordered, without the bonus. */
  amount: number
  /** CNY charged. */
  money: number
  /** Bonus credited with the order, in quota. */
  bonus_quota: number
  /** epusdt network paid on (or chosen, while unpaid). */
  network: string
  /** Exact USDT to transfer, as epusdt fixed it. */
  actual_amount: string
  /** Cashier link, only while the order can still be paid. */
  payment_url?: string
  block_transaction_id?: string
  expiration_time: number
  create_time: number
  complete_time: number
}

export type ServiceState = 'ok' | 'degraded' | 'unknown'

export interface ServiceFamily {
  family: Exclude<ModelFamily, 'other'>
  status: ServiceState
  requests: number
  failed: number
  median_ttft_ms: number
}

/** GET /api/user/console/service-status */
export interface ServiceStatus {
  families: ServiceFamily[]
  window_minutes: number
  updated_at: number
}

/** GET /api/log/self/summary */
/** One hour of `/api/log/self/hours`; `start` is the Unix time it begins. */
export interface UsageHour {
  start: number
  requests: number
  input_tokens: number
  output_tokens: number
  quota: number
}

export interface UsageSummary {
  requests: number
  failed: number
  input_tokens: number
  output_tokens: number
  cache_read_tokens: number
  quota: number
  partial: boolean
}

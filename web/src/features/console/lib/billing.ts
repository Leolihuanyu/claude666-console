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
import { isPerCallBilling } from '@/features/usage-logs/lib/utils'
import type { LogOtherData } from '@/features/usage-logs/types'

/** One priced line of a request: tokens (or calls) × unit price. */
export interface BillingLine {
  kind: 'input' | 'cache-read' | 'cache-write' | 'output' | 'call'
  quantity: number
  /** USD per million tokens, or per call for `call`. */
  unitPriceUSD: number
  amountUSD: number
}

export interface BillingBreakdown {
  /** `dynamic` prices come from a tiered expression and are not itemized. */
  mode: 'per-token' | 'per-call' | 'dynamic'
  lines: BillingLine[]
  groupRatio: number
  /** Sum of the lines × group ratio. */
  computedUSD: number
  /** What was actually charged (the log's quota) in USD. */
  chargedUSD: number
  /** The itemized result differs from the charge by more than 1%. */
  differs: boolean
}

/** Model ratio 1 is the base price of 2 USD per million input tokens. */
const BASE_INPUT_USD = 2

/**
 * How a request's charge is made up: official unit price × tokens, summed,
 * then × the group ratio. Anthropic usage reports cache reads and writes
 * beside the input tokens; OpenAI-style usage counts cached tokens inside
 * prompt_tokens, so they are taken out of the plain input line.
 */
export function buildBillingBreakdown(
  log: { prompt_tokens: number; completion_tokens: number; quota: number },
  other: LogOtherData | null,
  quotaPerUnit: number
): BillingBreakdown | null {
  if (!other) return null
  const userRatio = other.user_group_ratio
  const groupRatio =
    userRatio != null && Number.isFinite(userRatio) && userRatio !== -1
      ? userRatio
      : (other.group_ratio ?? 1)
  const chargedUSD = quotaPerUnit > 0 ? log.quota / quotaPerUnit : 0
  const result = (mode: BillingBreakdown['mode'], lines: BillingLine[]) => {
    const computedUSD =
      lines.reduce((sum, line) => sum + line.amountUSD, 0) * groupRatio
    const differs =
      mode !== 'dynamic' &&
      Math.abs(computedUSD - chargedUSD) > Math.max(chargedUSD * 0.01, 1e-6)
    return { mode, lines, groupRatio, computedUSD, chargedUSD, differs }
  }

  if (other.billing_mode === 'tiered_expr') return result('dynamic', [])

  if (isPerCallBilling(other.model_price)) {
    const price = other.model_price ?? 0
    return result('per-call', [
      { kind: 'call', quantity: 1, unitPriceUSD: price, amountUSD: price },
    ])
  }

  if (other.model_ratio == null) return null
  const inputPrice = other.model_ratio * BASE_INPUT_USD
  const anthropic =
    other.claude === true || other.usage_semantic === 'anthropic'
  const cacheRead = other.cache_tokens ?? 0
  const cacheWrite = anthropic ? (other.cache_creation_tokens ?? 0) : 0
  const plainInput = anthropic
    ? log.prompt_tokens
    : Math.max(0, log.prompt_tokens - cacheRead)

  const line = (
    kind: BillingLine['kind'],
    quantity: number,
    unitPriceUSD: number
  ): BillingLine => ({
    kind,
    quantity,
    unitPriceUSD,
    amountUSD: (quantity * unitPriceUSD) / 1_000_000,
  })
  const lines = [line('input', plainInput, inputPrice)]
  if (cacheRead > 0) {
    lines.push(
      line('cache-read', cacheRead, inputPrice * (other.cache_ratio ?? 1))
    )
  }
  if (cacheWrite > 0) {
    lines.push(
      line(
        'cache-write',
        cacheWrite,
        inputPrice * (other.cache_creation_ratio ?? 1)
      )
    )
  }
  lines.push(
    line(
      'output',
      log.completion_tokens,
      inputPrice * (other.completion_ratio ?? 1)
    )
  )
  return result('per-token', lines)
}

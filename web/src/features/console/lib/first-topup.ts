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

/** A partner first top-up tier, in quota units (积分). */
export type PartnerFirstTopUpTier = { min_amount: number; bonus: number }

/**
 * Bonus units of the highest tier a top-up of `amount` units reaches, 0 when
 * none (mirrors model.PartnerTierBonus: tiers never add up).
 */
export function partnerTierBonus(
  tiers: PartnerFirstTopUpTier[] | undefined,
  amount: number
): number {
  let bonus = 0
  for (const tier of tiers ?? []) {
    if (amount >= tier.min_amount && tier.min_amount >= 0) {
      bonus = Math.max(bonus, tier.bonus)
    }
  }
  return bonus
}

/** Order states of GET /api/user/topup/result (model.TopUpResult). */
export type TopUpResultStatus = 'success' | 'pending' | 'failed' | 'not_found'

export type TopUpResult = {
  trade_no: string
  status: TopUpResultStatus
  /** Top-up amount in quota units. */
  amount: number
  money: number
  /** Bonus credited with the order, in stored quota. */
  bonus_quota: number
  /** Set when the bonus was a partner's first top-up offer. */
  partner_name?: string
}

/**
 * What a settled order credited, in the displayed unit: the amount plus the
 * bonus that came with it. `rate` converts quota units to the displayed unit.
 */
export function creditedOf(
  result: Pick<TopUpResult, 'amount' | 'bonus_quota'>,
  quotaPerUnit: number,
  rate: number
) {
  const bonus =
    quotaPerUnit > 0 ? (result.bonus_quota / quotaPerUnit) * rate : 0
  return { total: result.amount * rate + bonus, bonus }
}

/** How often and how long a pending order is polled after the cashier. */
export const PAYMENT_POLL_INTERVAL_MS = 3_000
export const PAYMENT_POLL_LIMIT_MS = 60_000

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
/**
 * Formats a CNY amount. Partner money is real yuan paid by Alipay, not quota,
 * so it bypasses the site's quota display type (积分) on purpose.
 */
export function formatCNY(
  amount: number,
  locale: Intl.LocalesArgument
): string {
  const formatted = Intl.NumberFormat(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(amount))
  return `${amount < 0 ? '-' : ''}¥${formatted}`
}

/** Unix seconds as a calendar date in China time, where partners are paid. */
export function formatPartnerDate(seconds: number): string {
  if (!seconds) return '-'
  // UTC+8 has no daylight saving, so shifting and reading the UTC date is exact.
  return new Date((seconds + 8 * 3600) * 1000).toISOString().slice(0, 10)
}

/** Mirrors NormalizeAffCode in model/partner.go. */
export const AFF_CODE_PATTERN = /^[a-z0-9_-]{3,32}$/

export function normalizeAffCode(code: string): string {
  return code.trim().toLowerCase()
}

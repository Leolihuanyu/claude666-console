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
import { useTranslation } from 'react-i18next'

import { toIntlLocale } from '@/i18n/languages'
import { getBalanceUnit, getCurrencyDisplay } from '@/lib/currency'

/**
 * Number formats shared by the customer console, so balances, charges and
 * tokens look the same on every page: amounts in the balance unit (积分) with
 * two decimals (`precise` keeps up to six for single requests), tokens as K/M,
 * shares as percentages. Follows the interface language.
 */
export function useConsoleFormat() {
  const { i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const unit = getBalanceUnit()
  const { config } = getCurrencyDisplay()
  const perUnit = config.quotaPerUnit > 0 ? config.quotaPerUnit : 500_000

  const amountOf = (quota: number) => (quota / perUnit) * unit.rate
  const number = (value: number, min = 0, max = 2) =>
    new Intl.NumberFormat(locale, {
      minimumFractionDigits: min,
      maximumFractionDigits: max,
    }).format(value)

  return {
    locale,
    /** Unit label of balances and charges, e.g. 积分. */
    unit: unit.label,
    quotaPerUnit: perUnit,
    amountOf,
    /** A quota value as an amount: 1,284.60 */
    amount: (quota: number) => number(amountOf(quota), 2, 2),
    /** A single request's charge, small values kept readable: 0.0412 */
    precise: (quota: number) => {
      const value = amountOf(quota)
      if (value === 0) return '0'
      return number(value, 2, Math.abs(value) < 0.01 ? 6 : 4)
    },
    /** A USD price converted to the balance unit. */
    price: (usd: number) => number(usd * unit.rate, 2, 4),
    integer: (value: number) => number(value, 0, 0),
    /** Token counts: 912, 48.2K, 38.4M */
    tokens: (value: number) => {
      const abs = Math.abs(value)
      if (abs >= 1_000_000) return `${number(value / 1_000_000, 0, 2)}M`
      if (abs >= 10_000) return `${number(value / 1_000, 0, 1)}K`
      return number(value, 0, 0)
    },
    percent: (rate: number) =>
      new Intl.NumberFormat(locale, {
        style: 'percent',
        maximumFractionDigits: 1,
      }).format(rate),
  }
}

export type ConsoleFormat = ReturnType<typeof useConsoleFormat>

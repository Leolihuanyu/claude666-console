/*
Claude服务站 changes to new-api, distributed under the same
GNU Affero General Public License v3.0 (see LICENSE and NOTICE).
*/
import { afterEach, describe, expect, it } from 'vitest'

import {
  formatBillingCurrencyFromUSD,
  formatCurrencyFromUSD,
  formatQuotaWithCurrency,
  getBalanceUnit,
  withCurrencySymbol,
} from '@/lib/currency'
import {
  DEFAULT_CURRENCY_CONFIG,
  type CurrencyConfig,
  useSystemConfigStore,
} from '@/stores/system-config-store'

function useCurrency(currency: Partial<CurrencyConfig>) {
  useSystemConfigStore.getState().setConfig({
    currency: { ...DEFAULT_CURRENCY_CONFIG, ...currency },
  })
}

const CREDITS: Partial<CurrencyConfig> = {
  quotaDisplayType: 'CUSTOM',
  customCurrencySymbol: '积分',
  customCurrencyExchangeRate: 1,
  quotaPerUnit: 500000,
}

afterEach(() => {
  useSystemConfigStore.setState(useSystemConfigStore.getInitialState(), true)
})

describe('withCurrencySymbol', () => {
  it.each([
    ['10', '积分', '10 积分'],
    ['10', 'USDT', '10 USDT'],
    ['9', '€', '€9'],
    ['1', '¤', '¤1'],
  ])('puts %s with %s as %s', (value, symbol, expected) => {
    expect(withCurrencySymbol(value, symbol)).toBe(expected)
  })
})

describe('CUSTOM display with 积分 at 1 per quota unit', () => {
  it('shows a balance as a number followed by 积分', () => {
    useCurrency(CREDITS)
    expect(formatCurrencyFromUSD(23, { locale: 'en-US' })).toBe('23 积分')
  })

  it('converts raw quota at 500000 per 积分 and keeps decimals', () => {
    useCurrency(CREDITS)
    expect(formatQuotaWithCurrency(1_250_000, { locale: 'en-US' })).toBe(
      '2.5 积分'
    )
  })

  it('shows prices in 积分 too', () => {
    useCurrency(CREDITS)
    expect(formatBillingCurrencyFromUSD(0.5, { locale: 'en-US' })).toBe(
      '0.5 积分'
    )
  })

  it('drops the unit when showSymbol is false', () => {
    useCurrency(CREDITS)
    expect(
      formatCurrencyFromUSD(100, { locale: 'en-US', showSymbol: false })
    ).toBe('100')
  })

  it('reports 积分 as the balance unit', () => {
    useCurrency(CREDITS)
    expect(getBalanceUnit()).toEqual({ label: '积分', rate: 1 })
  })
})

describe('other display types are unchanged', () => {
  it('keeps a sign-like custom symbol in front', () => {
    useCurrency({
      quotaDisplayType: 'CUSTOM',
      customCurrencySymbol: '€',
      customCurrencyExchangeRate: 0.9,
    })
    expect(formatCurrencyFromUSD(10, { locale: 'en-US' })).toBe('€9')
  })

  it('formats USD balances with the dollar sign', () => {
    useCurrency({ quotaDisplayType: 'USD' })
    expect(formatCurrencyFromUSD(10, { locale: 'en-US' })).toBe('$10')
    expect(getBalanceUnit()).toEqual({ label: 'USD', rate: 1 })
  })

  it('reports CNY with its exchange rate as the balance unit', () => {
    useCurrency({ quotaDisplayType: 'CNY', usdExchangeRate: 7.3 })
    expect(getBalanceUnit()).toEqual({ label: 'CNY', rate: 7.3 })
  })
})

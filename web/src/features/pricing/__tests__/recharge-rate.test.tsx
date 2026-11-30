/*
Claude服务站 changes to new-api, distributed under the same
GNU Affero General Public License v3.0 (see LICENSE and NOTICE).
*/
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'
import { useSystemConfigStore } from '@/stores/system-config-store'

import { usePricingData } from '../hooks/use-pricing-data'

// Production after the 积分 switch: CUSTOM display at 1 per unit, ¥1 per
// unit, while usd_exchange_rate is still 7.3.
let status: Record<string, unknown>

function wrapper(props: { children: ReactNode }) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return (
    <QueryClientProvider client={client}>{props.children}</QueryClientProvider>
  )
}

beforeEach(() => {
  vi.spyOn(api, 'get').mockImplementation(async (url) => {
    if (url === '/api/status') return { data: { success: true, data: status } }
    return { data: { success: true, data: [], vendors: [] } }
  })
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  useSystemConfigStore.setState(useSystemConfigStore.getInitialState(), true)
})

describe('recharge price rate', () => {
  it('uses the custom rate under CUSTOM, not usd_exchange_rate', async () => {
    status = {
      price: 1,
      usd_exchange_rate: 7.3,
      quota_display_type: 'CUSTOM',
      custom_currency_symbol: '积分',
      // 2 rather than production's 1, so the value cannot come from a
      // default before the status arrives.
      custom_currency_exchange_rate: 2,
    }
    const { result } = renderHook(() => usePricingData(), { wrapper })

    await waitFor(() => expect(result.current.usdExchangeRate).toBe(2))
  })

  it('keeps usd_exchange_rate for CNY display', async () => {
    status = { price: 5, usd_exchange_rate: 7.3, quota_display_type: 'CNY' }
    const { result } = renderHook(() => usePricingData(), { wrapper })

    await waitFor(() => expect(result.current.usdExchangeRate).toBe(7.3))
  })
})

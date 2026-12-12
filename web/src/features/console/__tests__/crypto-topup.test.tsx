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
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useTopupInfo } from '@/features/wallet/hooks'
import type { TopupInfo } from '@/features/wallet/types'
import { isNavItemVisible } from '@/hooks/use-sidebar-view'
import { ROLE } from '@/lib/roles'

import {
  createUsdtOrder,
  getUsdtOrder,
  getUsdtOrders,
  getUsdtQuote,
} from '../api'
import { ConsoleCryptoTopupPage } from '../crypto-topup'
import { usdtNetworkOfMethod, usdtPresets } from '../lib/usdt'
import type { UsdtOrder } from '../types'

vi.mock('@/features/wallet/hooks', () => ({ useTopupInfo: vi.fn() }))
vi.mock('../api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api')>()),
  createUsdtOrder: vi.fn(),
  getUsdtOrder: vi.fn(),
  getUsdtOrders: vi.fn(),
  getUsdtQuote: vi.fn(),
}))

const PENDING_ORDER: UsdtOrder = {
  trade_no: 'USR1NOabc1700000000',
  status: 'pending',
  amount: 100,
  money: 100,
  bonus_quota: 0,
  network: 'polygon',
  actual_amount: '14.29',
  payment_url: 'https://pay.example/pay/checkout-counter/EP1',
  expiration_time: 1700000900,
  create_time: 1700000000,
  complete_time: 0,
}

function setTopupInfo(info: Partial<TopupInfo>) {
  vi.mocked(useTopupInfo).mockReturnValue({
    topupInfo: {
      enable_usdt_topup: true,
      usdt_min_topup: 50,
      usdt_networks: ['tron', 'binance', 'polygon', 'plasma'],
      usdt_cny_rate: 7,
      amount_options: [],
      ...info,
    } as TopupInfo,
    presetAmounts: [],
    loading: false,
  } as unknown as ReturnType<typeof useTopupInfo>)
}

function renderPage(currentOrder?: string) {
  const onOrderCreated = vi.fn()
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  render(
    <QueryClientProvider client={client}>
      <ConsoleCryptoTopupPage
        currentOrder={currentOrder}
        onOrderCreated={onOrderCreated}
      />
    </QueryClientProvider>
  )
  return { onOrderCreated }
}

beforeEach(() => {
  vi.mocked(getUsdtQuote).mockResolvedValue({ money: '50.00', usdt: '7.14' })
  vi.mocked(getUsdtOrders).mockResolvedValue({ items: [], total: 0 })
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  vi.restoreAllMocks()
})

describe('crypto top-up page', () => {
  it('shows only a closed notice while USDT top-up is off', () => {
    setTopupInfo({ enable_usdt_topup: false })
    renderPage()

    expect(screen.getByText('Crypto top-up is not open yet')).toBeVisible()
    expect(screen.queryByRole('radiogroup')).toBeNull()
  })

  it('offers the configured networks and the payment warnings', async () => {
    setTopupInfo({ usdt_networks: ['tron', 'binance'] })
    renderPage()

    const radios = screen.getAllByRole('radio')
    expect(radios.map((radio) => radio.textContent)).toEqual([
      expect.stringContaining('TRON'),
      expect.stringContaining('BSC'),
    ])
    expect(radios[0]).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByText('Before you pay')).toBeVisible()
    expect(await screen.findByText('≈ 7.14 USDT')).toBeVisible()
  })

  it('warns about the exchange TRON minimum only for small TRON orders', async () => {
    setTopupInfo({})
    renderPage()
    const hint =
      /Exchanges usually require at least 10 USDT to withdraw on TRON\. To pay/

    expect(await screen.findByText(hint)).toBeVisible()

    await userEvent.click(screen.getByRole('radio', { name: /Plasma/ }))
    expect(screen.queryByText(hint)).toBeNull()

    await userEvent.click(screen.getByRole('radio', { name: /TRON/ }))
    await userEvent.click(screen.getByRole('button', { name: /^100/ }))
    expect(screen.queryByText(hint)).toBeNull()
  })

  it('blocks a custom amount below the minimum', async () => {
    setTopupInfo({})
    renderPage()

    await userEvent.type(screen.getByLabelText('Other amount'), '30')

    expect(screen.getByLabelText('Other amount')).toHaveAttribute(
      'aria-invalid',
      'true'
    )
    expect(screen.getByRole('button', { name: /Pay .* USDT/ })).toBeDisabled()
  })

  it('creates the order on the chosen network and opens the cashier in a new tab', async () => {
    setTopupInfo({})
    const cashier = {
      opener: {} as unknown,
      location: { href: '' },
      close: vi.fn(),
    }
    vi.spyOn(window, 'open').mockReturnValue(cashier as unknown as Window)
    vi.mocked(createUsdtOrder).mockResolvedValue(PENDING_ORDER)
    const { onOrderCreated } = renderPage()

    await userEvent.click(screen.getByRole('radio', { name: /Polygon/ }))
    await userEvent.click(screen.getByRole('button', { name: /Pay .* USDT/ }))

    await waitFor(() =>
      expect(onOrderCreated).toHaveBeenCalledWith(PENDING_ORDER.trade_no)
    )
    expect(createUsdtOrder).toHaveBeenCalledWith(50, 'polygon')
    expect(cashier.location.href).toBe(PENDING_ORDER.payment_url)
    expect(cashier.opener).toBeNull()
  })

  it('closes the blank tab when the order cannot be created', async () => {
    setTopupInfo({})
    const cashier = { opener: null, location: { href: '' }, close: vi.fn() }
    vi.spyOn(window, 'open').mockReturnValue(cashier as unknown as Window)
    vi.mocked(createUsdtOrder).mockRejectedValue(new Error('Failed'))
    const { onOrderCreated } = renderPage()

    await userEvent.click(screen.getByRole('button', { name: /Pay .* USDT/ }))

    await waitFor(() => expect(cashier.close).toHaveBeenCalled())
    expect(onOrderCreated).not.toHaveBeenCalled()
  })

  it('shows the followed order as credited once it is paid', async () => {
    setTopupInfo({})
    vi.mocked(getUsdtOrder).mockResolvedValue({
      ...PENDING_ORDER,
      status: 'success',
      payment_url: undefined,
    })
    renderPage(PENDING_ORDER.trade_no)

    expect(await screen.findByText('Current order')).toBeVisible()
    expect(screen.getAllByText('Credited').length).toBeGreaterThan(0)
    expect(
      screen.queryByRole('button', { name: /Open the cashier/ })
    ).toBeNull()
  })

  it('offers the cashier link again while the followed order is unpaid', async () => {
    setTopupInfo({})
    vi.mocked(getUsdtOrder).mockResolvedValue(PENDING_ORDER)
    renderPage(PENDING_ORDER.trade_no)

    // The project's Button keeps the button role on the anchor it renders.
    const link = await screen.findByRole('button', {
      name: /Open the cashier/,
    })
    expect(link).toHaveAttribute('href', PENDING_ORDER.payment_url)
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  })
})

describe('usdt helpers', () => {
  it('reads the network of a USDT payment method and nothing else', () => {
    expect(usdtNetworkOfMethod('usdt_tron')).toBe('tron')
    expect(usdtNetworkOfMethod('usdt_binance')).toBe('binance')
    expect(usdtNetworkOfMethod('alipay')).toBeNull()
  })

  it('keeps only presets at or above the minimum, falling back to defaults', () => {
    expect(usdtPresets([10, 50, 100], 50)).toEqual([50, 100])
    expect(usdtPresets([10, 20], 100)).toEqual([100, 200, 500, 1000, 2000])
  })

  it('shows the crypto top-up sidebar item only while USDT is on', () => {
    const item = { usdtTopupOnly: true }
    expect(isNavItemVisible(item, ROLE.USER, false, true)).toBe(true)
    expect(isNavItemVisible(item, ROLE.USER, false, false)).toBe(false)
    expect(isNavItemVisible(item, ROLE.SUPER_ADMIN, true)).toBe(false)
  })
})

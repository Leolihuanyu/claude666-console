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
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { useRedemption, useTopupInfo } from '@/features/wallet/hooks'
import type { TopupInfo } from '@/features/wallet/types'
import { getSelf } from '@/lib/api'
import { useAuthStore } from '@/stores/auth-store'

import { ConsoleCardTopupPage } from '../card-topup'

vi.mock('@/features/wallet/hooks', () => ({
  useTopupInfo: vi.fn(),
  useRedemption: vi.fn(),
}))
vi.mock('@/lib/api', () => ({ getSelf: vi.fn() }))

const SHOP = 'https://shop.example/s/abc'
const redeemCode = vi.fn()

function setTopupInfo(info: Partial<TopupInfo>) {
  vi.mocked(useTopupInfo).mockReturnValue({
    topupInfo: { enable_redemption: true, ...info } as TopupInfo,
    presetAmounts: [],
    loading: false,
  } as unknown as ReturnType<typeof useTopupInfo>)
}

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      <ConsoleCardTopupPage />
    </QueryClientProvider>
  )
}

beforeEach(() => {
  redeemCode.mockResolvedValue(true)
  vi.mocked(useRedemption).mockReturnValue({ redeeming: false, redeemCode })
  vi.mocked(getSelf).mockResolvedValue({
    success: true,
    data: { quota: 0 },
  } as Awaited<ReturnType<typeof getSelf>>)
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

it('without a shop link the page is closed and points to support', () => {
  setTopupInfo({ topup_link: '' })
  renderPage()

  expect(screen.getByText('Card top-up is not open yet')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Contact support' })).toBeVisible()
  expect(screen.queryByRole('textbox', { name: 'Card code' })).toBeNull()
})

it('with redemption turned off the page is closed even with a shop link', () => {
  setTopupInfo({ topup_link: SHOP, enable_redemption: false })
  renderPage()

  expect(screen.getByText('Card top-up is not open yet')).toBeInTheDocument()
  expect(screen.queryByText('Go to the card shop')).toBeNull()
})

it('with a shop link step 1 opens the configured shop in a new tab', () => {
  setTopupInfo({ topup_link: SHOP })
  renderPage()

  const shop = screen.getByRole('button', { name: /Go to the card shop/ })
  expect(shop).toHaveAttribute('href', SHOP)
  expect(shop).toHaveAttribute('target', '_blank')
  const values = within(screen.getByRole('list', { name: 'Card values' }))
  expect(values.getAllByRole('listitem')).toHaveLength(7)
})

it('redeem stays disabled until a code is pasted', () => {
  setTopupInfo({ topup_link: SHOP })
  renderPage()

  expect(screen.getByRole('button', { name: 'Redeem' })).toBeDisabled()
})

it('submitting a pasted code redeems it trimmed and clears the field', async () => {
  setTopupInfo({ topup_link: SHOP })
  renderPage()
  const input = screen.getByRole('textbox', { name: 'Card code' })

  await userEvent.type(input, '  CODE-123  ')
  await userEvent.click(screen.getByRole('button', { name: 'Redeem' }))

  expect(redeemCode).toHaveBeenCalledWith('CODE-123')
  expect(input).toHaveValue('')
})

it('a successful redemption updates the balance shown in the sidebar', async () => {
  setTopupInfo({ topup_link: SHOP })
  useAuthStore.getState().auth.setUser({ id: 2, username: 'alice', role: 1, quota: 0 })
  renderPage()
  vi.mocked(getSelf).mockResolvedValue({
    success: true,
    data: { quota: 10_000_000 },
  } as Awaited<ReturnType<typeof getSelf>>)

  await userEvent.type(screen.getByRole('textbox', { name: 'Card code' }), 'C')
  await userEvent.click(screen.getByRole('button', { name: 'Redeem' }))

  await vi.waitFor(() =>
    expect(useAuthStore.getState().auth.user?.quota).toBe(10_000_000)
  )
  useAuthStore.getState().auth.setUser(null)
})

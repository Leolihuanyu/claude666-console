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
import { cleanup, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { getUserBillingHistory } from '@/features/wallet/api'
import {
  useAffiliate,
  usePayment,
  useRedemption,
  useTopupInfo,
} from '@/features/wallet/hooks'
import type { TopupInfo } from '@/features/wallet/types'
import { getSelf } from '@/lib/api'

import { getConsoleOverview } from '../api'
import { ConsoleBillingPage } from '../billing'

vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tanstack/react-router')>()),
  useNavigate: () => vi.fn(),
  Link: (props: { to: string; children?: ReactNode }) => (
    <a href={props.to}>{props.children}</a>
  ),
}))
vi.mock('@/features/wallet/hooks', () => ({
  useTopupInfo: vi.fn(),
  useRedemption: vi.fn(),
  usePayment: vi.fn(),
  useAffiliate: vi.fn(),
}))
vi.mock('@/features/wallet/api', () => ({ getUserBillingHistory: vi.fn() }))
vi.mock('@/lib/api', () => ({ getSelf: vi.fn() }))
vi.mock('../api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api')>()),
  getConsoleOverview: vi.fn(),
}))
vi.mock('@/hooks/use-status', () => ({ useStatus: () => ({ status: {} }) }))
vi.mock('@/hooks/use-system-config', () => ({
  useSystemConfig: () => ({ currency: undefined }),
}))

function setTopupInfo(info: Partial<TopupInfo>, loading = false) {
  vi.mocked(useTopupInfo).mockReturnValue({
    topupInfo: loading
      ? null
      : ({ enable_redemption: true, pay_methods: [], ...info } as TopupInfo),
    presetAmounts: [],
    loading,
  } as unknown as ReturnType<typeof useTopupInfo>)
}

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      <ConsoleBillingPage />
    </QueryClientProvider>
  )
}

beforeEach(() => {
  vi.mocked(useRedemption).mockReturnValue({
    redeeming: false,
    redeemCode: vi.fn(),
  })
  vi.mocked(usePayment).mockReturnValue({
    amount: 0,
    calculating: false,
    processing: false,
    calculatePaymentAmount: vi.fn(),
    processPayment: vi.fn(),
  } as unknown as ReturnType<typeof usePayment>)
  vi.mocked(useAffiliate).mockReturnValue({
    affiliateLink: '',
    loading: false,
    transferQuota: vi.fn(),
    transferring: false,
  } as unknown as ReturnType<typeof useAffiliate>)
  vi.mocked(getSelf).mockResolvedValue({
    success: true,
    data: { quota: 0, used_quota: 0, aff_quota: 0 },
  } as Awaited<ReturnType<typeof getSelf>>)
  vi.mocked(getUserBillingHistory).mockResolvedValue({
    success: true,
    data: { items: [], total: 0 },
  } as unknown as Awaited<ReturnType<typeof getUserBillingHistory>>)
  vi.mocked(getConsoleOverview).mockResolvedValue({
    total_paid: 0,
  } as Awaited<ReturnType<typeof getConsoleOverview>>)
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

it('without online payment the amount card is gone and Top up leads to the card top-up page', () => {
  setTopupInfo({ enable_online_topup: false, enable_stripe_topup: false })
  renderPage()

  expect(screen.queryByText('Choose an amount')).toBeNull()
  expect(screen.getByRole('link', { name: 'Top up' })).toHaveAttribute(
    'href',
    '/card-topup'
  )
  expect(
    screen.getByRole('textbox', { name: 'Redemption code' })
  ).toBeInTheDocument()
})

it('with online payment the amount card stays and the balance card has no Top up button', () => {
  setTopupInfo({ enable_online_topup: true })
  renderPage()

  expect(screen.getByText('Choose an amount')).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: 'Top up' })).toBeNull()
})

it('while top-up info loads neither the amount card nor the Top up button shows', () => {
  setTopupInfo({}, true)
  renderPage()

  expect(screen.queryByText('Choose an amount')).toBeNull()
  expect(screen.queryByRole('link', { name: 'Top up' })).toBeNull()
})

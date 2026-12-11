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
import type { ReactNode } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import {
  useAffiliate,
  usePayment,
  useRedemption,
  useTopupInfo,
} from '@/features/wallet/hooks'
import type { TopupInfo } from '@/features/wallet/types'
import { getSelf } from '@/lib/api'

import { getConsoleOverview, getConsoleTopUps } from '../api'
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
vi.mock('@/lib/api', () => ({ getSelf: vi.fn() }))
vi.mock('../api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api')>()),
  getConsoleOverview: vi.fn(),
  getConsoleTopUps: vi.fn(),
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
  vi.mocked(getConsoleTopUps).mockResolvedValue({ items: [], total: 0 })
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

it('top-up records list redeemed codes beside Alipay orders, with a card paid at face value and a gift without a price', async () => {
  setTopupInfo({ enable_online_topup: false })
  vi.mocked(getConsoleTopUps).mockResolvedValue({
    total: 3,
    items: [
      {
        id: 'r12',
        trade_no: 'c0ffee******',
        payment_method: 'redemption',
        money: null,
        amount: 5,
        bonus_quota: 0,
        status: 'success',
        create_time: 1_797_000_300,
        complete_time: 1_797_000_300,
      },
      {
        id: 't3',
        trade_no: 'ALI202612110001',
        payment_method: 'alipay',
        money: 100,
        amount: 100,
        bonus_quota: 15_000_000,
        status: 'success',
        create_time: 1_797_000_100,
        complete_time: 1_797_000_200,
      },
      {
        id: 'r11',
        trade_no: 'a1b2c3******',
        payment_method: 'card',
        money: 50,
        amount: 50,
        bonus_quota: 0,
        status: 'success',
        create_time: 1_797_000_000,
        complete_time: 1_797_000_000,
      },
    ],
  })
  renderPage()

  await screen.findByText('a1b2c3******')
  const [gift, alipay, card] = screen.getAllByRole('row').slice(1)
  expect(within(gift).getByText('Redemption code')).toBeInTheDocument()
  expect(within(gift).getByText('—')).toBeInTheDocument()
  expect(within(gift).getByText('Credited')).toBeInTheDocument()
  expect(within(alipay).getByText('Alipay')).toBeInTheDocument()
  expect(within(card).getByText('Yunmao top-up card')).toBeInTheDocument()
  expect(within(card).getByText('a1b2c3******')).toBeInTheDocument()
  expect(within(card).getByText(/50\.00/)).toBeInTheDocument()
})

it('total paid adds 云猫 cards to money top-ups and names other codes apart', async () => {
  setTopupInfo({ enable_online_topup: false })
  vi.mocked(getConsoleOverview).mockResolvedValue({
    total_paid: 100,
    total_card_paid: 50,
    total_redeemed_credits: 5,
  } as Awaited<ReturnType<typeof getConsoleOverview>>)
  renderPage()

  const line = (await screen.findByText(/150\.00/)).closest('p')
  expect(line?.textContent).toMatch(/Total paid/)
  expect(line?.textContent).toMatch(/plus 5 .* from redemption codes/)
})

it('total paid names no redemption credit when only cards and Alipay were used', async () => {
  setTopupInfo({ enable_online_topup: false })
  vi.mocked(getConsoleOverview).mockResolvedValue({
    total_paid: 0,
    total_card_paid: 50,
    total_redeemed_credits: 0,
  } as Awaited<ReturnType<typeof getConsoleOverview>>)
  renderPage()

  const line = (await screen.findByText(/50\.00/)).closest('p')
  expect(line?.textContent).not.toMatch(/redemption codes/)
})

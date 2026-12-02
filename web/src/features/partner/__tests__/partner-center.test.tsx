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
import { fireEvent, render, screen, within } from '@testing-library/react'
import { createInstance } from 'i18next'
import { I18nextProvider, initReactI18next } from 'react-i18next'
import { beforeEach, describe, expect, it } from 'vitest'

import { isNavItemVisible } from '@/hooks/use-sidebar-view'
import en from '@/i18n/locales/en.json'
import { ROLE } from '@/lib/roles'

import { PartnerMonthsTable } from '../components/partner-months-table'
import { PartnerTopUpsTable } from '../components/partner-topups-table'
import { formatCNY, formatPartnerDate } from '../lib/format'
import type { PartnerMonth, PartnerTopUpRow } from '../types'

const i18n = createInstance()

beforeEach(async () => {
  await i18n.use(initReactI18next).init({
    lng: 'en',
    fallbackLng: false,
    nsSeparator: false,
    resources: { en },
    interpolation: { escapeValue: false },
  })
})

function renderWithI18n(ui: React.ReactElement) {
  return render(<I18nextProvider i18n={i18n}>{ui}</I18nextProvider>)
}

function topUp(index: number, inWindow = true): PartnerTopUpRow {
  return {
    complete_time: 1767225600 - index * 60,
    month: '2026-01',
    masked_username: `u${index}***`,
    money: 100,
    commission: inWindow ? 8 : 0,
    in_window: inWindow,
  }
}

describe('partner center visibility', () => {
  it('shows a partners-only sidebar item to partners and hides it from everyone else', () => {
    const item = { partnersOnly: true }
    expect(isNavItemVisible(item, ROLE.USER, true)).toBe(true)
    expect(isNavItemVisible(item, ROLE.USER, false)).toBe(false)
    expect(isNavItemVisible(item, ROLE.SUPER_ADMIN, false)).toBe(false)
  })

  it('keeps role-gated items hidden even from partners', () => {
    const item = { requiredRole: ROLE.SUPER_ADMIN }
    expect(isNavItemVisible(item, ROLE.USER, true)).toBe(false)
    expect(isNavItemVisible(item, ROLE.SUPER_ADMIN, false)).toBe(true)
  })
})

describe('PartnerTopUpsTable', () => {
  it('shows only the masked name, amount, commission and period of each payment', () => {
    renderWithI18n(<PartnerTopUpsTable topups={[topUp(1), topUp(2, false)]} />)
    const rows = screen.getAllByRole('row')
    expect(within(rows[1]).getByText('u1***')).toBeInTheDocument()
    expect(within(rows[1]).getByText('¥8.00')).toBeInTheDocument()
    expect(within(rows[1]).getByText('Within period')).toBeInTheDocument()
    expect(within(rows[2]).getByText('Period ended')).toBeInTheDocument()
    expect(within(rows[2]).getByText('¥0.00')).toBeInTheDocument()
  })

  it('shows 20 payments at a time and reveals more on request', () => {
    const topups = Array.from({ length: 25 }, (_, index) => topUp(index))
    renderWithI18n(<PartnerTopUpsTable topups={topups} />)
    expect(screen.getAllByRole('row')).toHaveLength(21)
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }))
    expect(screen.getAllByRole('row')).toHaveLength(26)
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull()
  })
})

describe('PartnerMonthsTable', () => {
  const months: PartnerMonth[] = [
    {
      month: '2026-02',
      base: 1000,
      adjustment: -100,
      commission: 72,
      status: 'unpaid',
      paid_at: 0,
      remark: 'refund',
    },
    {
      month: '2026-01',
      base: 500,
      adjustment: 0,
      commission: 40,
      status: 'paid',
      paid_at: 1768406400,
      remark: '',
    },
  ]

  it('gives partners a read-only table with status and payment date', () => {
    renderWithI18n(<PartnerMonthsTable months={months} />)
    expect(screen.queryByRole('columnheader', { name: 'Actions' })).toBeNull()
    expect(screen.getByText('Not settled')).toBeInTheDocument()
    expect(screen.getByText('Paid')).toBeInTheDocument()
    expect(screen.getByText('2026-01-15')).toBeInTheDocument()
    expect(screen.getByText('-¥100.00')).toBeInTheDocument()
  })

  it('adds the admin controls only when actions are given', () => {
    renderWithI18n(
      <PartnerMonthsTable
        months={months}
        renderActions={(month) => <button type='button'>{month.month}</button>}
      />
    )
    expect(
      screen.getByRole('columnheader', { name: 'Actions' })
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '2026-02' })).toBeInTheDocument()
  })
})

describe('partner formatting', () => {
  it('formats yuan with two decimals and a leading minus', () => {
    expect(formatCNY(1234.5, 'en-US')).toBe('¥1,234.50')
    expect(formatCNY(-8, 'en-US')).toBe('-¥8.00')
  })

  it('reads payment dates in China time', () => {
    // 2026-01-14 16:00 UTC is already 2026-01-15 in China.
    expect(formatPartnerDate(1768406400)).toBe('2026-01-15')
    expect(formatPartnerDate(0)).toBe('-')
  })
})

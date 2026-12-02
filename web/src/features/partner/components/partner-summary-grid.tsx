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

import { formatCNY } from '../lib/format'
import type { PartnerSummary } from '../types'

export function PartnerSummaryGrid(props: { summary: PartnerSummary }) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const summary = props.summary
  const tiles: { label: string; value: string }[] = [
    { label: t('Invited sign-ups'), value: String(summary.invitee_count) },
    { label: t('Paying users'), value: String(summary.paying_count) },
    {
      label: t('Invitee top-ups this month'),
      value: formatCNY(summary.month_recharge, locale),
    },
    {
      label: t('Invitee top-ups in total'),
      value: formatCNY(summary.total_recharge, locale),
    },
    {
      label: t('Commission this month'),
      value: formatCNY(summary.month_commission, locale),
    },
    {
      label: t('Commission in total'),
      value: formatCNY(summary.total_commission, locale),
    },
    { label: t('Paid out'), value: formatCNY(summary.paid_amount, locale) },
    { label: t('Unpaid'), value: formatCNY(summary.unpaid_amount, locale) },
  ]
  return (
    <dl className='bg-border grid grid-cols-2 gap-px overflow-hidden rounded-lg border sm:grid-cols-4'>
      {tiles.map((tile) => (
        <div
          key={tile.label}
          className='bg-background min-w-0 px-3 py-3 sm:px-4'
        >
          <dt className='text-muted-foreground truncate text-xs font-medium'>
            {tile.label}
          </dt>
          <dd className='mt-1 font-mono text-base font-semibold tabular-nums sm:text-xl'>
            {tile.value}
          </dd>
        </div>
      ))}
    </dl>
  )
}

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
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import {
  StaticDataTable,
  type StaticDataTableColumn,
} from '@/components/data-table'
import { Badge } from '@/components/ui/badge'
import { toIntlLocale } from '@/i18n/languages'

import { formatCNY, formatPartnerDate } from '../lib/format'
import type { PartnerMonth } from '../types'

type PartnerMonthsTableProps = {
  months: PartnerMonth[]
  /** Admin-only controls for a month; partners get a read-only table. */
  renderActions?: (month: PartnerMonth) => ReactNode
}

export function PartnerMonthsTable(props: PartnerMonthsTableProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const columns: StaticDataTableColumn<PartnerMonth>[] = [
    {
      id: 'month',
      header: t('Settlement month'),
      cell: (row: PartnerMonth) => row.month,
    },
    {
      id: 'base',
      header: t('Counted top-ups'),
      cell: (row: PartnerMonth) => formatCNY(row.base, locale),
    },
    {
      id: 'adjustment',
      header: t('Adjustment'),
      cell: (row: PartnerMonth) => (
        <div className='min-w-0'>
          <div>{row.adjustment ? formatCNY(row.adjustment, locale) : '-'}</div>
          {row.remark ? (
            <div className='text-muted-foreground max-w-48 truncate text-xs'>
              {row.remark}
            </div>
          ) : null}
        </div>
      ),
    },
    {
      id: 'commission',
      header: t('Commission due'),
      cell: (row: PartnerMonth) => (
        <span className='font-semibold'>
          {formatCNY(row.commission, locale)}
        </span>
      ),
    },
    {
      id: 'status',
      header: t('Status'),
      cell: (row: PartnerMonth) =>
        row.status === 'paid' ? (
          <Badge variant='secondary'>{t('Paid')}</Badge>
        ) : (
          <Badge variant='outline'>{t('Not settled')}</Badge>
        ),
    },
    {
      id: 'paid_at',
      header: t('Payment date'),
      cell: (row: PartnerMonth) => formatPartnerDate(row.paid_at),
    },
  ]
  if (props.renderActions) {
    const renderActions = props.renderActions
    columns.push({
      id: 'actions',
      header: t('Actions'),
      cell: (row: PartnerMonth) => renderActions(row),
    })
  }
  return (
    <StaticDataTable
      data={props.months}
      columns={columns}
      getRowKey={(row) => row.month}
      empty={props.months.length === 0}
      emptyContent={t('No settlements yet')}
    />
  )
}

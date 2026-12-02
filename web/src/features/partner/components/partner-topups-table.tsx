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
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { StaticDataTable } from '@/components/data-table'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { toIntlLocale } from '@/i18n/languages'
import { formatTimestampToDate } from '@/lib/format'

import { formatCNY } from '../lib/format'
import type { PartnerTopUpRow } from '../types'

const PAGE_SIZE = 20

export function PartnerTopUpsTable(props: { topups: PartnerTopUpRow[] }) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const [visible, setVisible] = useState(PAGE_SIZE)
  const rows = props.topups.slice(0, visible)
  return (
    <div className='space-y-3'>
      <StaticDataTable
        data={rows}
        columns={[
          {
            id: 'time',
            header: t('Date'),
            cell: (row) => formatTimestampToDate(row.complete_time),
          },
          { id: 'user', header: t('User'), cell: (row) => row.masked_username },
          {
            id: 'money',
            header: t('Amount'),
            cell: (row) => formatCNY(row.money, locale),
          },
          {
            id: 'commission',
            header: t('Commission'),
            cell: (row) => formatCNY(row.commission, locale),
          },
          {
            id: 'window',
            header: t('Commission period'),
            cell: (row) =>
              row.in_window ? (
                <Badge variant='secondary'>{t('Within period')}</Badge>
              ) : (
                <Badge variant='outline'>{t('Period ended')}</Badge>
              ),
          },
        ]}
        getRowKey={(row, index) => `${row.complete_time}-${index}`}
        empty={rows.length === 0}
        emptyContent={t('No top-ups from invited users yet')}
      />
      {props.topups.length > visible ? (
        <Button
          variant='outline'
          size='sm'
          onClick={() => setVisible((count) => count + PAGE_SIZE)}
        >
          {t('Show more')}
        </Button>
      ) : null}
    </div>
  )
}

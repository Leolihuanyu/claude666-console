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

import { Dialog } from '@/components/dialog'
import type { UsageLog } from '@/features/usage-logs/data/schema'
import { parseLogOther } from '@/features/usage-logs/lib/format'
import { formatTimestampToDate } from '@/lib/format'

import { type BillingLine, buildBillingBreakdown } from '../lib/billing'
import { LOG_TYPE_ERROR } from '../lib/usage-csv'
import type { ConsoleFormat } from '../lib/use-console-format'

const LINE_LABEL: Record<BillingLine['kind'], string> = {
  input: 'Input',
  'cache-read': 'Cache read',
  'cache-write': 'Cache write',
  output: 'Output',
  call: 'Per call',
}

/** How one request was charged: unit price × tokens × group ratio. */
export function BillingDetailDialog(props: {
  log: UsageLog | null
  onOpenChange: (open: boolean) => void
  format: ConsoleFormat
}) {
  const { t } = useTranslation()
  const log = props.log
  const format = props.format
  if (!log) return null
  const failed = log.type === LOG_TYPE_ERROR
  const other = parseLogOther(log.other ?? '')
  const breakdown = failed
    ? null
    : buildBillingBreakdown(log, other, format.quotaPerUnit)
  const usd = (value: number) => format.amountOf(value * format.quotaPerUnit)
  const amount = (value: number) =>
    new Intl.NumberFormat(format.locale, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 6,
    }).format(usd(value))

  return (
    <Dialog
      open
      onOpenChange={props.onOpenChange}
      title={t('How this request was charged')}
      description={`${formatTimestampToDate(log.created_at)} · ${log.model_name}`}
    >
      <div className='flex flex-col gap-4 text-sm'>
        {failed ? (
          <p className='text-down'>
            {t('This request failed and was not charged.')}
          </p>
        ) : null}

        {breakdown?.mode === 'dynamic' ? (
          <p className='text-muted-foreground'>
            {t(
              'This model uses tiered pricing that depends on the request size, so the charge is computed by the pricing rule rather than a single unit price.'
            )}
          </p>
        ) : null}

        {breakdown && breakdown.lines.length > 0 ? (
          <table className='w-full'>
            <thead>
              <tr className='text-muted-foreground border-b text-xs'>
                <th className='py-2 text-start font-medium'>{t('Item')}</th>
                <th className='py-2 text-end font-medium'>
                  {breakdown.mode === 'per-call' ? t('Calls') : t('Tokens')}
                </th>
                <th className='py-2 text-end font-medium'>
                  {breakdown.mode === 'per-call'
                    ? t('Price per call')
                    : t('Official price / 1M')}
                </th>
                <th className='py-2 text-end font-medium'>{t('Subtotal')}</th>
              </tr>
            </thead>
            <tbody className='num'>
              {breakdown.lines.map((line) => (
                <tr key={line.kind} className='border-b border-dashed'>
                  <td className='py-2 font-sans'>{t(LINE_LABEL[line.kind])}</td>
                  <td className='py-2 text-end'>
                    {format.integer(line.quantity)}
                  </td>
                  <td className='py-2 text-end'>
                    {format.price(line.unitPriceUSD)}
                  </td>
                  <td className='py-2 text-end'>{amount(line.amountUSD)}</td>
                </tr>
              ))}
              <tr className='border-b border-dashed'>
                <td className='py-2 font-sans' colSpan={3}>
                  {t('Group ratio')}
                </td>
                <td className='py-2 text-end'>× {breakdown.groupRatio}</td>
              </tr>
            </tbody>
          </table>
        ) : null}

        <div className='bg-muted/60 flex items-baseline justify-between rounded-lg px-3 py-2.5'>
          <span className='text-muted-foreground'>{t('Charged')}</span>
          <span className='num text-lg'>
            {failed ? '0' : format.precise(log.quota)}
            <small className='text-muted-foreground ms-1 text-xs'>
              {format.unit}
            </small>
          </span>
        </div>

        {breakdown?.differs ? (
          <p className='text-muted-foreground text-xs'>
            {t(
              'The charge differs slightly from the itemized sum because of rounding, tiered prices or tool surcharges; the charged amount is what was deducted.'
            )}
          </p>
        ) : null}
        <p className='text-muted-foreground text-xs'>
          {t(
            'Official price × tokens, summed, × your group ratio = charge. Unit prices are in {{unit}} per million tokens.',
            { unit: format.unit }
          )}
          {log.request_id ? ` · ${t('Request ID')} ${log.request_id}` : ''}
        </p>
      </div>
    </Dialog>
  )
}

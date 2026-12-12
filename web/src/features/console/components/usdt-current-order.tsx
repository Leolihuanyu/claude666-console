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
import { useQuery, useQueryClient } from '@tanstack/react-query'
import dayjs from 'dayjs'
import { ExternalLink } from 'lucide-react'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'

import { CopyButton } from '@/components/copy-button'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

import { consoleQueryKeys, getUsdtOrder } from '../api'
import { useConsoleFormat } from '../lib/use-console-format'
import { usdtNetworkLabel } from '../lib/usdt'
import type { UsdtOrder } from '../types'
import { Panel } from './panel'

/** How often an unpaid order is checked; each check also asks epusdt. */
const PENDING_POLL_MS = 5_000

const STATUS_LABEL_KEYS: Record<UsdtOrder['status'], string> = {
  pending: 'Awaiting payment',
  success: 'Credited',
  expired: 'Expired',
  failed: 'Failed',
}

export function UsdtOrderStatusBadge(props: { status: UsdtOrder['status'] }) {
  const { t } = useTranslation()
  return (
    <span className='bg-muted text-muted-foreground inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs whitespace-nowrap'>
      <i
        aria-hidden='true'
        className={cn(
          'size-[7px] rounded-full',
          props.status === 'success' && 'bg-ok',
          props.status === 'pending' && 'bg-gold',
          props.status !== 'success' &&
            props.status !== 'pending' &&
            'bg-neutral'
        )}
      />
      {t(STATUS_LABEL_KEYS[props.status] ?? 'Expired')}
    </span>
  )
}

/**
 * The order just placed (or named by the cashier's return link): its USDT
 * amount and status, polled while unpaid so the page turns to 已到账 by
 * itself.
 */
export function UsdtCurrentOrder(props: { tradeNo: string }) {
  const { t } = useTranslation()
  const format = useConsoleFormat()
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey: consoleQueryKeys.usdtOrder(props.tradeNo),
    queryFn: () => getUsdtOrder(props.tradeNo),
    refetchInterval: (q) =>
      q.state.data?.status === 'pending' ? PENDING_POLL_MS : false,
  })
  const order = query.data
  const status = order?.status

  useEffect(() => {
    if (status !== 'success') return
    // The list and the balance change once the order is credited.
    void queryClient.invalidateQueries({ queryKey: ['console', 'usdt-orders'] })
    void queryClient.invalidateQueries({ queryKey: consoleQueryKeys.overview })
  }, [status, queryClient])

  if (query.isPending) {
    return <Skeleton className='h-28 w-full rounded-xl' />
  }
  if (!order) return null

  let note = t(
    'Waiting for the transfer. This page updates by itself once it is confirmed on chain.'
  )
  if (order.status === 'success') {
    note = t('Payment received. {{amount}} {{unit}} have been credited.', {
      amount: format.integer(order.amount + format.amountOf(order.bonus_quota)),
      unit: format.unit,
    })
  } else if (order.status === 'expired') {
    note = t(
      'The order expired. If you already paid, contact support with the transaction hash.'
    )
  }

  return (
    <Panel
      title={t('Current order')}
      action={<UsdtOrderStatusBadge status={order.status} />}
      className={cn(order.status === 'success' && 'ring-ok/40')}
    >
      <div className='flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between'>
        <dl className='grid grid-cols-2 gap-x-8 gap-y-2 text-[13px] sm:grid-cols-4'>
          <div>
            <dt className='text-muted-foreground text-xs'>{t('Amount to send')}</dt>
            <dd className='flex items-center gap-1'>
              <span className='num text-foreground text-lg'>
                {order.actual_amount} USDT
              </span>
              <CopyButton
                value={order.actual_amount}
                size='sm'
                aria-label={t('Copy amount')}
              />
            </dd>
          </div>
          <div>
            <dt className='text-muted-foreground text-xs'>{t('Network')}</dt>
            <dd className='text-foreground text-lg'>
              {usdtNetworkLabel(order.network)}
            </dd>
          </div>
          <div>
            <dt className='text-muted-foreground text-xs'>
              {t('Credits ({{unit}})', { unit: format.unit })}
            </dt>
            <dd className='num text-foreground text-lg'>
              {format.integer(order.amount)}
            </dd>
          </div>
          <div>
            <dt className='text-muted-foreground text-xs'>{t('Expires at')}</dt>
            <dd className='num text-foreground text-lg'>
              {order.expiration_time
                ? dayjs.unix(order.expiration_time).format('HH:mm')
                : '—'}
            </dd>
          </div>
        </dl>
        {order.status === 'pending' && order.payment_url ? (
          <Button
            variant='outline'
            render={
              <a
                href={order.payment_url}
                target='_blank'
                rel='noopener noreferrer'
              />
            }
          >
            {t('Open the cashier')}
            <ExternalLink data-icon='inline-end' className='size-4' />
          </Button>
        ) : null}
      </div>
      <p className='text-muted-foreground mt-3 text-xs' role='status'>
        {note} <span className='font-mono'>{order.trade_no}</span>
      </p>
    </Panel>
  )
}

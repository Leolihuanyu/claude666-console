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
import {
  keepPreviousData,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import dayjs from 'dayjs'
import { ExternalLink, Loader2, TriangleAlert, Wallet } from 'lucide-react'
import { type ReactNode, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  StaticDataTable,
  type StaticDataTableColumn,
} from '@/components/data-table'
import { EmptyState } from '@/components/empty-state'
import { SectionPageLayout } from '@/components/layout'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { useTopupInfo } from '@/features/wallet/hooks'
import { CONTACT_URL } from '@/lib/claude666'
import { handleServerError } from '@/lib/handle-server-error'
import { cn } from '@/lib/utils'

import {
  consoleQueryKeys,
  createUsdtOrder,
  getUsdtOrders,
  getUsdtQuote,
} from './api'
import { Panel } from './components/panel'
import {
  UsdtOrderStatusBadge,
  UsdtCurrentOrder,
} from './components/usdt-current-order'
import { USDT_NETWORKS, usdtNetworkLabel, usdtPresets } from './lib/usdt'
import { useConsoleFormat } from './lib/use-console-format'
import type { UsdtOrder } from './types'

const ORDERS_PAGE_SIZE = 10

/**
 * Exchanges mostly set a 10 USDT minimum for TRON withdrawals; at the default
 * rate of 7 that is 70 credits, so below 75 credits a TRON order usually cannot
 * be paid straight from an exchange (seen on 2026-12-12).
 */
const TRON_EXCHANGE_HINT_BELOW = 75

/**
 * Claude服务站 crypto top-up (sidebar 加密货币充值): the customer picks
 * credits and a network, the console creates the order in epusdt and opens
 * its cashier in a new tab; this page follows the order and lists the USDT
 * orders. Hidden unless `enable_usdt_topup`.
 */
export function ConsoleCryptoTopupPage(props: {
  currentOrder?: string
  onOrderCreated: (tradeNo: string) => void
}) {
  const { t } = useTranslation()
  const format = useConsoleFormat()
  const queryClient = useQueryClient()
  const { topupInfo, loading } = useTopupInfo()
  const [amount, setAmount] = useState(0)
  const [custom, setCustom] = useState('')
  const [network, setNetwork] = useState('')
  const [paying, setPaying] = useState(false)
  const [page, setPage] = useState(1)

  const open = topupInfo?.enable_usdt_topup === true
  const minTopup = topupInfo?.usdt_min_topup ?? 50
  const rate = topupInfo?.usdt_cny_rate ?? 7
  const networks = topupInfo?.usdt_networks ?? []
  const presets = usdtPresets(topupInfo?.amount_options, minTopup)
  const selectedNetwork = networks.includes(network) ? network : networks[0]
  const validAmount = amount >= minTopup
  const tronExchangeTooSmall =
    selectedNetwork === 'tron' &&
    validAmount &&
    amount < TRON_EXCHANGE_HINT_BELOW

  useEffect(() => {
    if (amount === 0 && presets.length > 0) setAmount(presets[0])
  }, [amount, presets])

  const quoteQuery = useQuery({
    queryKey: ['console', 'usdt-quote', amount],
    queryFn: () => getUsdtQuote(amount),
    enabled: open && validAmount,
    placeholderData: keepPreviousData,
    meta: { errorToast: false },
  })

  const ordersQuery = useQuery({
    queryKey: consoleQueryKeys.usdtOrders(page),
    queryFn: () => getUsdtOrders(page, ORDERS_PAGE_SIZE),
    enabled: open,
    placeholderData: keepPreviousData,
  })

  const cny = (value: number) =>
    new Intl.NumberFormat(format.locale, {
      style: 'currency',
      currency: 'CNY',
    }).format(value)

  const pay = async () => {
    if (!selectedNetwork || !validAmount) return
    // Opened before the request so the browser treats it as the click's
    // popup; it gets the cashier link once the order exists.
    const cashier = window.open('', '_blank')
    setPaying(true)
    try {
      const order = await createUsdtOrder(amount, selectedNetwork)
      if (cashier && order.payment_url) {
        cashier.opener = null
        cashier.location.href = order.payment_url
      } else {
        cashier?.close()
      }
      props.onOrderCreated(order.trade_no)
      await queryClient.invalidateQueries({
        queryKey: ['console', 'usdt-orders'],
      })
    } catch (error) {
      cashier?.close()
      handleServerError(error, t('Failed to start payment'))
    } finally {
      setPaying(false)
    }
  }

  const supportLink = (
    <a
      href={CONTACT_URL}
      target='_blank'
      rel='noopener noreferrer'
      className='text-gold-deep whitespace-nowrap hover:underline'
    >
      {t('Contact support →')}
    </a>
  )

  const orders = ordersQuery.data
  const pageCount = Math.max(
    1,
    Math.ceil((orders?.total ?? 0) / ORDERS_PAGE_SIZE)
  )
  const columns: StaticDataTableColumn<UsdtOrder>[] = [
    {
      id: 'time',
      header: t('Time'),
      cellClassName: 'num whitespace-nowrap',
      cell: (o) => dayjs.unix(o.create_time).format('YYYY-MM-DD HH:mm'),
    },
    {
      id: 'order',
      header: t('Order number'),
      cellClassName: 'font-mono text-xs',
      cell: (o) => o.trade_no,
    },
    {
      id: 'network',
      header: t('Network'),
      cell: (o) => usdtNetworkLabel(o.network),
    },
    {
      id: 'usdt',
      header: 'USDT',
      className: 'text-end',
      cellClassName: 'num text-end',
      cell: (o) => o.actual_amount || '—',
    },
    {
      id: 'money',
      header: t('Paid'),
      className: 'text-end',
      cellClassName: 'num text-end',
      cell: (o) => cny(o.money),
    },
    {
      id: 'credits',
      header: t('Credited ({{unit}})', { unit: format.unit }),
      className: 'text-end',
      cellClassName: 'num text-end whitespace-nowrap',
      cell: (o) => format.integer(o.amount),
    },
    {
      id: 'status',
      header: t('Status'),
      cell: (o) => <UsdtOrderStatusBadge status={o.status} />,
    },
  ]

  const notices = [
    t(
      'Send exactly the amount shown in the cashier, on the network you chose. A different amount or network cannot be matched automatically.'
    ),
    t(
      'When paying by withdrawing from an exchange, make sure the amount received equals the cashier amount exactly. The exchange fee is charged on top; do not deduct it from the amount.'
    ),
    t(
      'Exchanges usually require at least 10 USDT to withdraw on TRON, so top up 100 credits or more when paying from an exchange on TRON. BSC, Polygon and Plasma have lower fees.'
    ),
    t('Complete the transfer within 15 minutes of placing the order.'),
    t(
      'If the order expired or you paid on the wrong network, contact support with the transaction hash.'
    ),
  ]

  let content: ReactNode
  if (loading) {
    content = (
      <div className='flex flex-col gap-4'>
        <Skeleton className='h-28 w-full rounded-xl' />
        <Skeleton className='h-56 w-full rounded-xl' />
      </div>
    )
  } else if (!open) {
    content = (
      <Panel>
        <EmptyState
          icon={Wallet}
          title={t('Crypto top-up is not open yet')}
          description={t('Please contact support to top up.')}
        />
      </Panel>
    )
  } else {
    content = (
      <div className='flex flex-col gap-4'>
        <Alert className='border-gold/50 bg-gold-soft/40'>
          <TriangleAlert className='text-gold-deep' />
          <AlertTitle>{t('Before you pay')}</AlertTitle>
          <AlertDescription className='text-foreground'>
            <ul className='mt-1 list-disc space-y-1 ps-4 text-[13px] leading-relaxed'>
              {notices.map((notice) => (
                <li key={notice}>{notice}</li>
              ))}
            </ul>
            <p className='mt-1.5 text-[13px]'>{supportLink}</p>
          </AlertDescription>
        </Alert>

        {props.currentOrder ? (
          <UsdtCurrentOrder tradeNo={props.currentOrder} />
        ) : null}

        <div className='grid gap-4 lg:grid-cols-[3fr_2fr]'>
          <Panel title={t('Choose an amount')}>
            <div className='grid grid-cols-2 gap-2.5 sm:grid-cols-3'>
              {presets.map((value) => {
                const active = amount === value && custom === ''
                return (
                  <button
                    key={value}
                    type='button'
                    aria-pressed={active}
                    onClick={() => {
                      setAmount(value)
                      setCustom('')
                    }}
                    className={cn(
                      'bg-background rounded-[10px] border p-3.5 text-start transition-colors outline-none',
                      'focus-visible:border-gold hover:border-foreground/30',
                      active &&
                        'border-gold bg-card ring-gold-soft ring-[3px] hover:border-gold'
                    )}
                  >
                    <span className='num text-xl'>{format.integer(value)}</span>{' '}
                    <span className='text-sm'>{format.unit}</span>
                  </button>
                )
              })}
            </div>
            <div className='mt-3 flex flex-wrap items-center gap-2'>
              <label
                htmlFor='usdt-custom-amount'
                className='text-muted-foreground text-xs'
              >
                {t('Other amount')}
              </label>
              <Input
                id='usdt-custom-amount'
                type='number'
                inputMode='numeric'
                min={minTopup}
                value={custom}
                aria-invalid={custom !== '' && !validAmount}
                placeholder={t('At least {{amount}}', { amount: minTopup })}
                onChange={(event) => {
                  setCustom(event.target.value)
                  setAmount(Number.parseInt(event.target.value) || 0)
                }}
                className='h-8 w-36'
              />
              {custom !== '' && !validAmount ? (
                <span className='text-destructive text-xs'>
                  {t('Top-up amount cannot be less than {{min}}', {
                    min: minTopup,
                  })}
                </span>
              ) : null}
            </div>
          </Panel>

          <Panel title={t('Choose a network')}>
            <div
              role='radiogroup'
              aria-label={t('Choose a network')}
              className='grid grid-cols-2 gap-2.5'
            >
              {networks.map((value) => {
                const info = USDT_NETWORKS[value]
                const active = value === selectedNetwork
                return (
                  <button
                    key={value}
                    type='button'
                    role='radio'
                    aria-checked={active}
                    onClick={() => setNetwork(value)}
                    className={cn(
                      'bg-background flex flex-col gap-0.5 rounded-[10px] border p-3 text-start transition-colors outline-none',
                      'focus-visible:border-gold hover:border-foreground/30',
                      active &&
                        'border-gold bg-card ring-gold-soft ring-[3px] hover:border-gold'
                    )}
                  >
                    <span className='text-sm font-medium'>
                      {usdtNetworkLabel(value)}
                      {info ? (
                        <span className='text-muted-foreground ms-1 text-xs font-normal'>
                          {info.standard}
                        </span>
                      ) : null}
                    </span>
                    {info ? (
                      <span className='text-muted-foreground text-xs'>
                        {t(info.feeKey)}
                      </span>
                    ) : null}
                  </button>
                )
              })}
            </div>
          </Panel>
        </div>

        <Panel bodyClassName='flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between'>
          <div className='flex flex-col gap-1'>
            <span className='text-sm'>
              {t('To pay')}{' '}
              {quoteQuery.isFetching && !quoteQuery.data ? (
                <Loader2 className='inline size-4 animate-spin' />
              ) : (
                <>
                  <b className='num text-xl font-medium'>
                    {quoteQuery.data && validAmount
                      ? `≈ ${quoteQuery.data.usdt} USDT`
                      : '—'}
                  </b>
                  {quoteQuery.data && validAmount ? (
                    <span className='text-muted-foreground ms-1.5'>
                      ({cny(Number(quoteQuery.data.money))})
                    </span>
                  ) : null}
                </>
              )}
            </span>
            <span className='text-muted-foreground text-xs'>
              {t(
                'Rate 1 USDT = {{rate}} · the exact amount is shown in the cashier',
                { rate: cny(rate) }
              )}
            </span>
            {tronExchangeTooSmall ? (
              <span
                role='note'
                className='text-gold-deep flex items-start gap-1 text-xs font-medium'
              >
                <TriangleAlert className='mt-px size-3.5 shrink-0' />
                {t(
                  'Exchanges usually require at least 10 USDT to withdraw on TRON. To pay from an exchange, top up 100 credits or more, or choose another network.'
                )}
              </span>
            ) : null}
          </div>
          <Button
            variant='brand'
            size='xl'
            className='h-11 w-full px-6 sm:w-auto'
            disabled={paying || !validAmount || !selectedNetwork}
            onClick={() => void pay()}
          >
            {paying ? (
              <Loader2 data-icon='inline-start' className='animate-spin' />
            ) : null}
            {t('Pay {{network}} USDT', {
              network: selectedNetwork ? usdtNetworkLabel(selectedNetwork) : '',
            })}
            <ExternalLink data-icon='inline-end' className='size-4' />
          </Button>
        </Panel>

        <section className='flex flex-col gap-2'>
          <h2 className='text-muted-foreground text-[13px] font-medium'>
            {t('USDT orders')}
          </h2>
          <Panel className='px-2 py-1.5 sm:px-2'>
            <StaticDataTable
              className='border-0'
              tableClassName='min-w-[680px]'
              columns={columns}
              data={orders?.items ?? []}
              getRowKey={(o) => o.trade_no}
              empty={
                !ordersQuery.isPending && (orders?.items.length ?? 0) === 0
              }
              emptyContent={<EmptyState title={t('No USDT orders yet')} />}
            />
          </Panel>
          {pageCount > 1 ? (
            <div className='flex items-center justify-end gap-2 text-xs'>
              <Button
                variant='outline'
                size='sm'
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
              >
                {t('Previous page')}
              </Button>
              <span className='num'>
                {page} / {pageCount}
              </span>
              <Button
                variant='outline'
                size='sm'
                disabled={page >= pageCount}
                onClick={() => setPage((p) => p + 1)}
              >
                {t('Next page')}
              </Button>
            </div>
          ) : null}
        </section>
      </div>
    )
  }

  return (
    <SectionPageLayout contained>
      <SectionPageLayout.Title>{t('Crypto top-up')}</SectionPageLayout.Title>
      <SectionPageLayout.Description>
        {t(
          'Pay with USDT · ¥1 = 1 credit · credited automatically after payment'
        )}
      </SectionPageLayout.Description>
      <SectionPageLayout.Content>{content}</SectionPageLayout.Content>
    </SectionPageLayout>
  )
}

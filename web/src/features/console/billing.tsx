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
import { Link, useNavigate } from '@tanstack/react-router'
import dayjs from 'dayjs'
import { Gift, Loader2, Store } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import {
  StaticDataTable,
  type StaticDataTableColumn,
} from '@/components/data-table'
import { EmptyState } from '@/components/empty-state'
import { SectionPageLayout } from '@/components/layout'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { getUserBillingHistory } from '@/features/wallet/api'
import { PaymentConfirmDialog } from '@/features/wallet/components/dialogs/payment-confirm-dialog'
import { DEFAULT_DISCOUNT_RATE } from '@/features/wallet/constants'
import {
  usePayment,
  useRedemption,
  useTopupInfo,
} from '@/features/wallet/hooks'
import {
  calculatePresetPricing,
  getMinTopupAmount,
  getPaymentIcon,
  getPriceTierDiscount,
} from '@/features/wallet/lib'
import type {
  PaymentMethod,
  TopupRecord,
  UserWalletData,
} from '@/features/wallet/types'
import { useStatus } from '@/hooks/use-status'
import { useSystemConfig } from '@/hooks/use-system-config'
import { getSelf } from '@/lib/api'
import { CONTACT_URL } from '@/lib/claude666'
import { requireServerSuccess } from '@/lib/server-error-message'
import { cn } from '@/lib/utils'

import { consoleQueryKeys, getConsoleOverview } from './api'
import { Panel } from './components/panel'
import { ReferralSection } from './components/referral-section'
import { creditedOf, partnerTierBonus } from './lib/first-topup'
import { useConsoleFormat } from './lib/use-console-format'
import { usePaymentReturn } from './lib/use-payment-return'

/** Tiers shown until the server's amount options load (the site's FAQ list). */
const DEFAULT_TIERS = [20, 50, 100, 200, 500, 1000]
const RECORDS_PAGE_SIZE = 10

/**
 * Claude服务站 top-up and billing: tier cards with the price the server will
 * charge (top-up tiers and group discounts included), the enabled payment
 * methods, balance and totals, and the top-up records with bonuses shown apart.
 */
export function ConsoleBillingPage(props: { paidOrder?: string }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const format = useConsoleFormat()
  const queryClient = useQueryClient()
  const { status } = useStatus()
  const { currency } = useSystemConfig()
  const { topupInfo, presetAmounts, loading: topupLoading } = useTopupInfo()
  // The amount options configured in the payment settings, as in the wallet.
  const tiers =
    presetAmounts.length > 0
      ? presetAmounts.map((preset) => preset.value)
      : DEFAULT_TIERS
  const payment = usePayment()
  const { redeeming, redeemCode } = useRedemption()
  const [amount, setAmount] = useState(100)
  const [custom, setCustom] = useState('')
  const [method, setMethod] = useState<PaymentMethod>()
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [code, setCode] = useState('')
  const [page, setPage] = useState(1)

  // Top-up amounts (quota units) to the displayed unit, as in the wallet.
  let rate = currency?.usdExchangeRate || 1
  if (currency?.quotaDisplayType === 'CUSTOM') {
    rate = currency.customCurrencyExchangeRate || 1
  } else if (currency?.quotaDisplayType === 'USD') {
    rate = 1
  }
  const priceRatio = (status?.price as number) || 1
  const minTopup = getMinTopupAmount(topupInfo)
  const methods = useMemo(() => topupInfo?.pay_methods ?? [], [topupInfo])
  // Gateways this page runs itself. The wallet that offered Creem and Waffo
  // now redirects here, so those count as no online top-up.
  const canTopUp = Boolean(
    topupInfo?.enable_online_topup || topupInfo?.enable_stripe_topup
  )
  const hasCardShop = Boolean(topupInfo?.topup_link?.trim())

  const selfQuery = useQuery({
    queryKey: ['console', 'self'],
    queryFn: async () =>
      requireServerSuccess(await getSelf()).data as UserWalletData,
  })
  const recordsQuery = useQuery({
    queryKey: ['console', 'topups', page],
    queryFn: async () =>
      requireServerSuccess(await getUserBillingHistory(page, RECORDS_PAGE_SIZE))
        .data,
    placeholderData: keepPreviousData,
  })
  // Totals for all time; the top-up list only reaches back a limited window.
  const overviewQuery = useQuery({
    queryKey: consoleQueryKeys.overview,
    queryFn: getConsoleOverview,
  })

  // Present only while the user qualifies (see GetPartnerFirstTopUpOffer).
  const offerTiers = topupInfo?.partner_first_topup_tiers ?? []
  const partnerName = topupInfo?.partner_name ?? ''
  const hasOffer = offerTiers.length > 0
  const bonusFor = (value: number) =>
    hasOffer ? partnerTierBonus(offerTiers, value) * rate : 0

  usePaymentReturn(props.paidOrder, {
    onConsumed: () =>
      void navigate({ to: '/billing', search: {}, replace: true }),
    onPending: () =>
      toast.loading(
        t('Payment is processing; this page refreshes once it is credited'),
        { id: 'payment-return' }
      ),
    onSuccess: (result) => {
      const credited = creditedOf(result, format.quotaPerUnit, rate)
      const values = {
        total: format.integer(credited.total),
        bonus: format.integer(credited.bonus),
        unit: format.unit,
        partner: result.partner_name,
      }
      let message = t('Top-up succeeded: {{total}} {{unit}} credited', values)
      if (credited.bonus > 0 && result.partner_name) {
        message = t(
          "Top-up succeeded: {{total}} {{unit}} credited, including {{bonus}} {{unit}} from {{partner}}'s first top-up offer",
          values
        )
      } else if (credited.bonus > 0) {
        message = t(
          'Top-up succeeded: {{total}} {{unit}} credited, including a {{bonus}} {{unit}} bonus',
          values
        )
      }
      toast.success(message, { id: 'payment-return', duration: 10_000 })
      void queryClient.invalidateQueries({ queryKey: ['console'] })
    },
    onUnknown: () =>
      toast.error(
        t('No payment result found. If you have paid, please contact support.'),
        { id: 'payment-return', duration: 10_000 }
      ),
  })

  const { calculatePaymentAmount } = payment
  useEffect(() => {
    if (!topupInfo || amount <= 0) return
    void calculatePaymentAmount(
      amount,
      method?.type ?? methods[0]?.type ?? 'alipay'
    )
  }, [topupInfo, amount, method, methods, calculatePaymentAmount])

  const discountFor = (value: number) =>
    topupInfo?.discount?.[value] ||
    getPriceTierDiscount(topupInfo?.price_tiers, value) ||
    DEFAULT_DISCOUNT_RATE
  const pickTier = (value: number) => {
    setAmount(value)
    setCustom('')
  }
  const pay = (selected: PaymentMethod) => {
    setMethod(selected)
    setConfirmOpen(true)
  }
  const confirmPayment = async () => {
    if (!method) return
    const ok = await payment.processPayment(amount, method.type)
    if (ok) {
      setConfirmOpen(false)
      await queryClient.invalidateQueries({ queryKey: ['console'] })
    }
  }
  const redeem = async () => {
    if (await redeemCode(code)) {
      setCode('')
      await queryClient.invalidateQueries({ queryKey: ['console'] })
      await queryClient.invalidateQueries({
        queryKey: consoleQueryKeys.overview,
      })
    }
  }

  const records = recordsQuery.data
  const pageCount = Math.max(
    1,
    Math.ceil((records?.total ?? 0) / RECORDS_PAGE_SIZE)
  )
  const cny = (value: number) =>
    new Intl.NumberFormat(format.locale, {
      style: 'currency',
      currency: 'CNY',
    }).format(value)

  const columns: StaticDataTableColumn<TopupRecord>[] = [
    {
      id: 'time',
      header: t('Time'),
      cellClassName: 'num whitespace-nowrap',
      cell: (r) =>
        dayjs.unix(r.complete_time || r.create_time).format('YYYY-MM-DD HH:mm'),
    },
    {
      id: 'order',
      header: t('Order number'),
      cellClassName: 'font-mono text-xs',
      cell: (r) => r.trade_no,
    },
    {
      id: 'method',
      header: t('Payment method'),
      cell: (r) =>
        r.payment_method === 'alipay' ? t('Alipay') : r.payment_method,
    },
    {
      id: 'money',
      header: t('Paid'),
      className: 'text-end',
      cellClassName: 'num text-end',
      cell: (r) => cny(r.money),
    },
    {
      id: 'credits',
      header: t('Credited ({{unit}})', { unit: format.unit }),
      className: 'text-end',
      cellClassName: 'num text-end whitespace-nowrap',
      cell: (r) => (
        <>
          {format.integer(r.amount * rate)}
          {r.bonus_quota ? (
            <span className='bg-gold-soft text-gold-deep ms-1.5 rounded-[5px] px-1.5 py-px font-sans text-[11.5px]'>
              {t('+{{amount}} bonus', { amount: format.amount(r.bonus_quota) })}
            </span>
          ) : null}
        </>
      ),
    },
    {
      id: 'status',
      header: t('Status'),
      cell: (r) => {
        let label = t('Expired')
        if (r.status === 'success') label = t('Credited')
        else if (r.status === 'pending') label = t('Awaiting payment')
        return (
          <span className='bg-muted text-muted-foreground inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs'>
            <i
              aria-hidden='true'
              className={cn(
                'size-[7px] rounded-full',
                r.status === 'success' ? 'bg-ok' : 'bg-neutral'
              )}
            />
            {label}
          </span>
        )
      },
    },
  ]

  const pricing = calculatePresetPricing(
    amount,
    priceRatio,
    discountFor(amount),
    rate
  )

  return (
    <SectionPageLayout contained>
      <SectionPageLayout.Title>{t('Top-up & billing')}</SectionPageLayout.Title>
      <SectionPageLayout.Description>
        {t('¥1 = 1 credit · pay as you go · the balance never expires')}
      </SectionPageLayout.Description>
      <SectionPageLayout.Content>
        <div className='flex flex-col gap-4'>
          {hasOffer && canTopUp ? (
            <Alert className='border-gold/40 bg-gold-soft/40'>
              <Gift className='text-gold-deep' />
              <AlertDescription className='text-foreground'>
                {t("{{partner}}'s exclusive first top-up offer: {{tiers}}", {
                  partner: partnerName,
                  tiers: offerTiers
                    .map((tier, index) =>
                      t(
                        index === 0
                          ? 'top up {{min}} {{unit}} or more on your first top-up and get {{bonus}} free'
                          : 'top up {{min}} {{unit}} or more and get {{bonus}} free',
                        {
                          min: format.integer(tier.min_amount * rate),
                          bonus: format.integer(tier.bonus * rate),
                          unit: format.unit,
                        }
                      )
                    )
                    .join(t(', ')),
                })}
              </AlertDescription>
            </Alert>
          ) : null}
          <div className='grid gap-4 lg:grid-cols-[2fr_1fr]'>
            <Panel title={t('Choose an amount')}>
              {topupLoading ? <Skeleton className='h-40 w-full' /> : null}
              {!topupLoading && !canTopUp && hasCardShop ? (
                <EmptyState
                  icon={Store}
                  title={t('Online top-up is not open yet')}
                  description={t(
                    'Buy a top-up card in the Yunmao shop and redeem it to top up.'
                  )}
                  action={
                    <Button size='sm' render={<Link to='/card-topup' />}>
                      {t('Go to Yunmao top-up')}
                    </Button>
                  }
                />
              ) : null}
              {!topupLoading && !canTopUp && !hasCardShop ? (
                <EmptyState
                  title={t('Online top-up is not open yet')}
                  description={t(
                    'Contact support to top up; we credit your account right away.'
                  )}
                  action={
                    <Button
                      variant='outline'
                      size='sm'
                      render={
                        <a
                          href={CONTACT_URL}
                          target='_blank'
                          rel='noopener noreferrer'
                        />
                      }
                    >
                      {t('Contact support')}
                    </Button>
                  }
                />
              ) : null}
              {!topupLoading && canTopUp ? (
                <>
                  <div className='grid grid-cols-2 gap-2.5 sm:grid-cols-3'>
                    {tiers.map((value) => {
                      const tier = calculatePresetPricing(
                        value,
                        priceRatio,
                        discountFor(value),
                        rate
                      )
                      const active = amount === value && custom === ''
                      return (
                        <button
                          key={value}
                          type='button'
                          aria-pressed={active}
                          disabled={value < minTopup}
                          onClick={() => pickTier(value)}
                          className={cn(
                            'bg-background rounded-[10px] border p-3.5 text-start transition-colors outline-none disabled:opacity-40',
                            'focus-visible:border-gold hover:border-foreground/30',
                            active &&
                              'border-gold bg-card ring-gold-soft ring-[3px] hover:border-gold'
                          )}
                        >
                          <span className='num text-xl'>
                            {format.integer(tier.displayValue)}
                          </span>{' '}
                          <span className='text-sm'>{format.unit}</span>
                          {bonusFor(value) > 0 ? (
                            <span className='bg-gold-soft text-gold-deep ms-1.5 rounded-[5px] px-1.5 py-px align-middle text-[11.5px]'>
                              {t('+{{amount}} bonus', {
                                amount: format.integer(bonusFor(value)),
                              })}
                            </span>
                          ) : null}
                          <small className='text-muted-foreground block text-xs'>
                            {cny(tier.actualPrice)}
                            {tier.hasDiscount ? (
                              <span className='text-ok ms-1.5'>
                                {t('save {{amount}}', {
                                  amount: cny(tier.savedAmount),
                                })}
                              </span>
                            ) : null}
                          </small>
                        </button>
                      )
                    })}
                  </div>
                  <div className='mt-3 flex flex-wrap items-center gap-2'>
                    <label
                      htmlFor='custom-amount'
                      className='text-muted-foreground text-xs'
                    >
                      {t('Other amount')}
                    </label>
                    <Input
                      id='custom-amount'
                      type='number'
                      inputMode='numeric'
                      min={minTopup}
                      value={custom}
                      placeholder={t('At least {{amount}}', {
                        amount: minTopup,
                      })}
                      onChange={(event) => {
                        setCustom(event.target.value)
                        const value = Number.parseInt(event.target.value) || 0
                        if (value > 0) setAmount(value)
                      }}
                      className='h-8 w-36'
                    />
                  </div>
                  <div className='mt-4 flex flex-wrap items-center justify-between gap-3 border-t pt-3.5'>
                    <span className='text-sm'>
                      {t('To pay')}{' '}
                      {payment.calculating ? (
                        <Loader2 className='inline size-4 animate-spin' />
                      ) : (
                        <b className='num text-xl font-medium'>
                          {cny(payment.amount || pricing.actualPrice)}
                        </b>
                      )}
                      {hasOffer ? (
                        <span className='text-muted-foreground'>
                          {' · '}
                          {bonusFor(amount) > 0
                            ? t(
                                '{{total}} {{unit}} credited (incl. {{bonus}} bonus)',
                                {
                                  total: format.integer(
                                    pricing.displayValue + bonusFor(amount)
                                  ),
                                  bonus: format.integer(bonusFor(amount)),
                                  unit: format.unit,
                                }
                              )
                            : t('{{total}} {{unit}} credited', {
                                total: format.integer(pricing.displayValue),
                                unit: format.unit,
                              })}
                        </span>
                      ) : null}
                    </span>
                    <span className='flex flex-wrap gap-2'>
                      {methods.map((m) => (
                        <Button
                          key={m.type}
                          onClick={() => pay(m)}
                          disabled={
                            amount < Math.max(minTopup, m.min_topup || 0)
                          }
                        >
                          {getPaymentIcon(m.type, 'size-4', m.icon, m.name)}
                          {t('Pay with {{method}}', {
                            method: m.type === 'alipay' ? t('Alipay') : m.name,
                          })}
                        </Button>
                      ))}
                    </span>
                  </div>
                </>
              ) : null}
            </Panel>

            <Panel title={t('Current balance')}>
              {selfQuery.isPending ? (
                <Skeleton className='h-9 w-36' />
              ) : (
                <div className='num text-[28px] leading-tight font-light'>
                  {format.amount(selfQuery.data?.quota ?? 0)}
                  <small className='text-muted-foreground ms-1 text-[13px]'>
                    {format.unit}
                  </small>
                </div>
              )}
              <p className='text-muted-foreground mt-3 text-xs'>
                {t('Total paid')}{' '}
                <span className='num'>
                  {overviewQuery.data == null
                    ? '—'
                    : cny(overviewQuery.data.total_paid)}
                </span>
                {' · '}
                {t('Total spent')}{' '}
                <span className='num'>
                  {format.amount(selfQuery.data?.used_quota ?? 0)}
                </span>
              </p>
              <div className='text-muted-foreground mt-4 border-t pt-3.5 text-[13px]'>
                {t('Need a bank transfer, an invoice or a contract?')}
                <br />
                <a
                  href={CONTACT_URL}
                  target='_blank'
                  rel='noopener noreferrer'
                  className='text-gold-deep hover:underline'
                >
                  {t('Contact support →')}
                </a>
              </div>
              {topupInfo?.enable_redemption !== false ? (
                <form
                  className='mt-4 flex gap-2 border-t pt-3.5'
                  onSubmit={(event) => {
                    event.preventDefault()
                    void redeem()
                  }}
                >
                  <Input
                    value={code}
                    onChange={(event) => setCode(event.target.value)}
                    placeholder={t('Redemption code')}
                    aria-label={t('Redemption code')}
                    className='h-8 min-w-0 flex-1'
                  />
                  <Button
                    type='submit'
                    size='sm'
                    variant='outline'
                    disabled={redeeming || !code}
                  >
                    {t('Redeem')}
                  </Button>
                </form>
              ) : null}
            </Panel>
          </div>

          <ReferralSection topupInfo={topupInfo} user={selfQuery.data} />

          <section className='flex flex-col gap-2'>
            <h2 className='text-muted-foreground text-[13px] font-medium'>
              {t('Top-up records')}
            </h2>
            <Panel className='px-2 py-1.5 sm:px-2'>
              <StaticDataTable
                className='border-0'
                tableClassName='min-w-[620px]'
                columns={columns}
                data={records?.items ?? []}
                getRowKey={(r) => r.id}
                empty={
                  !recordsQuery.isPending && (records?.items.length ?? 0) === 0
                }
                emptyContent={
                  <EmptyState
                    title={t('No top-ups yet')}
                    description={t(
                      'Pick an amount above to make your first top-up.'
                    )}
                  />
                }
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
        <PaymentConfirmDialog
          open={confirmOpen}
          onOpenChange={setConfirmOpen}
          onConfirm={confirmPayment}
          topupAmount={amount}
          paymentAmount={payment.amount}
          paymentMethod={method}
          calculating={payment.calculating}
          processing={payment.processing}
          discountRate={discountFor(amount)}
          usdExchangeRate={rate}
        />
      </SectionPageLayout.Content>
    </SectionPageLayout>
  )
}

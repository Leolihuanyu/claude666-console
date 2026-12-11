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
import { Link } from '@tanstack/react-router'
import { ExternalLink, ShoppingCart, Store } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { EmptyState } from '@/components/empty-state'
import { SectionPageLayout } from '@/components/layout'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { useRedemption, useTopupInfo } from '@/features/wallet/hooks'
import { getSelf } from '@/lib/api'
import { CONTACT_URL } from '@/lib/claude666'
import { requireServerSuccess } from '@/lib/server-error-message'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth-store'

import { consoleQueryKeys } from './api'
import { Panel } from './components/panel'
import { useConsoleFormat } from './lib/use-console-format'

// Desktop columns by card count: one row up to six, then two even rows.
// Spelled out so Tailwind sees every class.
const DESKTOP_CARD_COLUMNS: Record<number, string> = {
  1: 'lg:grid-cols-1',
  2: 'lg:grid-cols-2',
  3: 'lg:grid-cols-3',
  4: 'lg:grid-cols-4',
  5: 'lg:grid-cols-5',
  6: 'lg:grid-cols-6',
  7: 'lg:grid-cols-4',
  8: 'lg:grid-cols-4',
  9: 'lg:grid-cols-5',
  10: 'lg:grid-cols-5',
  11: 'lg:grid-cols-6',
  12: 'lg:grid-cols-6',
}

/**
 * Claude服务站 card top-up (sidebar 云猫充值): customers buy a redemption code
 * in the shop at `TopUpLink` and redeem it here. The page leads with the shop
 * button and the card values from the `CardTopupFaceValues` option (each
 * opens the shop; none configured hides that block), then the steps beside
 * the redeem box, then a short FAQ. Without that link, or while redemption is
 * off, it only points to support.
 */
export function ConsoleCardTopupPage() {
  const { t } = useTranslation()
  const format = useConsoleFormat()
  const queryClient = useQueryClient()
  const { topupInfo, loading } = useTopupInfo()
  const { redeeming, redeemCode } = useRedemption()
  const [code, setCode] = useState('')

  const shopUrl = topupInfo?.topup_link?.trim() ?? ''
  const faceValues = topupInfo?.card_face_values ?? []
  const open = shopUrl !== '' && topupInfo?.enable_redemption !== false

  const selfQuery = useQuery({
    queryKey: ['console', 'self'],
    queryFn: async () =>
      requireServerSuccess(await getSelf()).data as { quota: number },
    enabled: open,
  })

  const redeem = async () => {
    if (!(await redeemCode(code.trim()))) return
    setCode('')
    await queryClient.invalidateQueries({ queryKey: ['console'] })
    await queryClient.invalidateQueries({ queryKey: consoleQueryKeys.overview })
    // The sidebar shows the balance from the signed-in user, not the query.
    const fresh = queryClient.getQueryData<{ quota: number }>([
      'console',
      'self',
    ])
    const { auth } = useAuthStore.getState()
    if (fresh && auth.user) auth.setUser({ ...auth.user, quota: fresh.quota })
  }

  const supportLink = (
    <a
      href={CONTACT_URL}
      target='_blank'
      rel='noopener noreferrer'
      className='text-gold-deep whitespace-nowrap hover:underline'
    >
      {t('Add our support WeChat →')}
    </a>
  )
  const shopLink = (
    <a href={shopUrl} target='_blank' rel='noopener noreferrer' />
  )

  const steps = [
    {
      title: t('Buy a top-up card'),
      description: t(
        'Click “Buy in the card shop” or a card value, then pay (¥1 = 1 credit).'
      ),
    },
    {
      title: t('Get the card code'),
      description: t(
        'After payment the shop shows the card code (redemption code); copy it.'
      ),
    },
    {
      title: t('Redeem it'),
      description: t(
        'Paste the card code into the redeem box and click Redeem; the credits arrive right away.'
      ),
    },
  ]
  const faqs: { question: string; answer: ReactNode }[] = [
    {
      question: t('Where do I find the card code?'),
      answer: t(
        'The shop shows it on the page right after payment; copy it from there.'
      ),
    },
    {
      question: t('I closed the page. How do I get the code back?'),
      answer: t(
        'Open the card shop and use “Order lookup” with the contact or order number you paid with.'
      ),
    },
    {
      question: t('What if the redemption fails?'),
      answer: (
        <>
          {t(
            'Check that the code is complete with no extra spaces; each code works only once. If it still fails, contact support with your order number.'
          )}{' '}
          {supportLink}
        </>
      ),
    },
    {
      question: t('Can I get an invoice?'),
      answer: (
        <>
          {t('Yes. Contact support for invoices, bank transfers or contracts.')}{' '}
          {supportLink}
        </>
      ),
    },
  ]

  let content: ReactNode
  if (loading) {
    content = (
      <div className='flex flex-col gap-4'>
        <Skeleton className='h-32 w-full rounded-xl' />
        <Skeleton className='h-24 w-full rounded-xl' />
        <Skeleton className='h-56 w-full rounded-xl' />
      </div>
    )
  } else if (!open) {
    content = (
      <Panel>
        <EmptyState
          icon={Store}
          title={t('Card top-up is not open yet')}
          description={t('Please contact support to top up.')}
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
      </Panel>
    )
  } else {
    content = (
      <div className='flex flex-col gap-5'>
        <Panel
          className='ring-gold/30 bg-gold-soft/30 px-5 py-6 sm:px-7'
          bodyClassName='flex flex-col gap-5 md:flex-row md:items-center md:justify-between md:gap-8'
        >
          <div className='flex min-w-0 flex-col gap-2'>
            <h2 className='text-foreground text-lg font-medium'>
              {t('Buy credits in the card shop')}
            </h2>
            <p className='text-muted-foreground text-[13px] leading-relaxed'>
              {t(
                'Pay in the shop, get a card code, and redeem it on this page. The credits arrive right away.'
              )}
            </p>
            <p className='text-muted-foreground mt-1 text-[13px]'>
              {t('Current balance')}{' '}
              {selfQuery.isPending ? (
                '—'
              ) : (
                <span className='num text-foreground text-xl font-light'>
                  {format.amount(selfQuery.data?.quota ?? 0)}
                </span>
              )}{' '}
              {format.unit}
            </p>
          </div>
          <Button
            variant='brand'
            size='xl'
            className='h-12 w-full px-7 text-base md:w-auto'
            render={shopLink}
          >
            <ShoppingCart data-icon='inline-start' />
            {t('Buy in the card shop')}
            <ExternalLink data-icon='inline-end' className='size-4' />
          </Button>
        </Panel>

        {faceValues.length > 0 && (
          <section className='flex flex-col gap-2.5'>
            <div className='flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1'>
              <h2 className='text-muted-foreground text-[13px] font-medium'>
                {t('Card values')}
              </h2>
              <p className='text-muted-foreground text-xs'>
                {t('Click a value to buy it in the card shop')}
              </p>
            </div>
            <ul
              aria-label={t('Card values')}
              className={cn(
                'grid grid-cols-2 gap-3',
                // Three per row on tablets, four when that fills every row.
                faceValues.length % 4 === 0
                  ? 'sm:grid-cols-4'
                  : 'sm:grid-cols-3',
                DESKTOP_CARD_COLUMNS[faceValues.length]
              )}
            >
              {faceValues.map((value) => (
                // An odd last card spans the row on two-column phones.
                <li
                  key={value}
                  className={cn(
                    faceValues.length % 2 === 1 && 'max-sm:last:col-span-2'
                  )}
                >
                  <a
                    href={shopUrl}
                    target='_blank'
                    rel='noopener noreferrer'
                    aria-label={t('Buy a {{amount}} {{unit}} card', {
                      amount: format.integer(value),
                      unit: format.unit,
                    })}
                    className='bg-card ring-foreground/10 hover:ring-gold focus-visible:ring-gold flex h-full items-baseline justify-center rounded-xl px-3.5 py-5 ring-1 transition-shadow outline-none hover:ring-2 focus-visible:ring-2 sm:px-4 sm:py-6'
                  >
                    <span className='num text-[28px] leading-none font-light tracking-tight'>
                      {format.integer(value)}
                    </span>
                    <small className='text-muted-foreground ms-1 text-xs'>
                      {format.unit}
                    </small>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}

        <div className='grid gap-4 lg:grid-cols-2'>
          <Panel title={t('How it works')}>
            <ol className='flex flex-col gap-4'>
              {steps.map((step, index) => (
                <li key={step.title} className='flex gap-3'>
                  <span className='bg-gold-soft text-gold-deep num flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-medium'>
                    {index + 1}
                  </span>
                  <div className='flex flex-col gap-0.5'>
                    <h3 className='text-foreground text-sm font-medium'>
                      {step.title}
                    </h3>
                    <p className='text-muted-foreground text-[13px] leading-relaxed'>
                      {step.description}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </Panel>

          <Panel
            title={t('Redeem a card code')}
            className='h-full'
            bodyClassName='flex h-full flex-col gap-3'
          >
            <form
              className='flex flex-col gap-2.5 sm:flex-row'
              onSubmit={(event) => {
                event.preventDefault()
                void redeem()
              }}
            >
              <Input
                value={code}
                onChange={(event) => setCode(event.target.value)}
                placeholder={t('Paste the card code')}
                aria-label={t('Card code')}
                autoComplete='off'
                className='h-11 min-w-0 font-mono text-sm sm:flex-1'
              />
              <Button
                type='submit'
                size='xl'
                className='sm:min-w-28'
                disabled={redeeming || !code.trim()}
              >
                {t('Redeem')}
              </Button>
            </form>
            <p className='text-muted-foreground text-xs leading-relaxed'>
              {t('Each card code can be redeemed only once.')}{' '}
              {t('Having trouble?')} {supportLink}
            </p>
            <div className='text-muted-foreground mt-auto flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-[13px]'>
              <span>
                {t('Current balance')}{' '}
                {selfQuery.isPending ? (
                  '—'
                ) : (
                  <span className='num text-foreground'>
                    {format.amount(selfQuery.data?.quota ?? 0)}
                  </span>
                )}{' '}
                {format.unit}
              </span>
              <Link to='/billing' className='text-gold-deep hover:underline'>
                {t('Wallet & billing')} →
              </Link>
            </div>
          </Panel>
        </div>

        <Panel title={t('FAQ')}>
          <dl className='grid gap-x-10 gap-y-4 md:grid-cols-2'>
            {faqs.map((faq) => (
              <div key={faq.question} className='flex flex-col gap-1'>
                <dt className='text-foreground text-sm font-medium'>
                  {faq.question}
                </dt>
                <dd className='text-muted-foreground text-[13px] leading-relaxed'>
                  {faq.answer}
                </dd>
              </div>
            ))}
          </dl>
        </Panel>
      </div>
    )
  }

  return (
    <SectionPageLayout contained>
      <SectionPageLayout.Title>{t('Yunmao top-up')}</SectionPageLayout.Title>
      <SectionPageLayout.Description>
        {t(
          'Buy a top-up card in the Yunmao shop and redeem it here · ¥1 = 1 credit'
        )}
      </SectionPageLayout.Description>
      <SectionPageLayout.Content>{content}</SectionPageLayout.Content>
    </SectionPageLayout>
  )
}

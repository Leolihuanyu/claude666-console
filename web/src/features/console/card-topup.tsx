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
import { ExternalLink, KeyRound, ShoppingCart, Store, Ticket } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { EmptyState } from '@/components/empty-state'
import { SectionPageLayout } from '@/components/layout'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { useRedemption, useTopupInfo } from '@/features/wallet/hooks'
import { getSelf } from '@/lib/api'
import { CARD_FACE_VALUES, CONTACT_URL } from '@/lib/claude666'
import { requireServerSuccess } from '@/lib/server-error-message'
import { useAuthStore } from '@/stores/auth-store'

import { consoleQueryKeys } from './api'
import { Panel } from './components/panel'
import { useConsoleFormat } from './lib/use-console-format'

/** A numbered step card; the three stack on narrow screens. */
function StepCard(props: {
  step: number
  icon: ReactNode
  title: string
  description: string
  children?: ReactNode
}) {
  return (
    <Panel className='h-full' bodyClassName='flex h-full flex-col gap-3'>
      <div className='flex items-center gap-2.5'>
        <span className='bg-gold-soft text-gold-deep num flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-medium'>
          {props.step}
        </span>
        <span aria-hidden='true' className='text-gold-deep [&>svg]:size-4'>
          {props.icon}
        </span>
        <h2 className='text-foreground text-[15px] font-medium'>
          {props.title}
        </h2>
      </div>
      <p className='text-muted-foreground text-[13px] leading-relaxed'>
        {props.description}
      </p>
      {props.children}
    </Panel>
  )
}

/**
 * Claude服务站 card top-up (sidebar 云猫充值): customers buy a redemption code
 * in the shop at `TopUpLink` and redeem it here. Without that link, or while
 * redemption is off, the page only points to support.
 */
export function ConsoleCardTopupPage() {
  const { t } = useTranslation()
  const format = useConsoleFormat()
  const queryClient = useQueryClient()
  const { topupInfo, loading } = useTopupInfo()
  const { redeeming, redeemCode } = useRedemption()
  const [code, setCode] = useState('')

  const shopUrl = topupInfo?.topup_link?.trim() ?? ''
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
    const fresh = queryClient.getQueryData<{ quota: number }>(['console', 'self'])
    const { auth } = useAuthStore.getState()
    if (fresh && auth.user) auth.setUser({ ...auth.user, quota: fresh.quota })
  }

  const supportLink = (
    <a
      href={CONTACT_URL}
      target='_blank'
      rel='noopener noreferrer'
      className='text-gold-deep hover:underline'
    >
      {t('Add our support WeChat →')}
    </a>
  )

  let content: ReactNode
  if (loading) {
    content = <Skeleton className='h-56 w-full' />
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
                <a href={CONTACT_URL} target='_blank' rel='noopener noreferrer' />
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
      <div className='flex flex-col gap-4'>
        <ol className='grid gap-4 md:grid-cols-3'>
          <li>
            <StepCard
              step={1}
              icon={<ShoppingCart />}
              title={t('Buy a top-up card')}
              description={t(
                'Click “Go to the card shop”, pick a value and pay (¥1 = 1 credit).'
              )}
            >
              <ul
                aria-label={t('Card values')}
                className='flex flex-wrap gap-1.5'
              >
                {CARD_FACE_VALUES.map((value) => (
                  <li
                    key={value}
                    className='bg-muted num rounded-md px-2 py-0.5 text-xs'
                  >
                    ¥{format.integer(value)}
                  </li>
                ))}
              </ul>
              <Button
                className='mt-auto self-start'
                render={
                  <a href={shopUrl} target='_blank' rel='noopener noreferrer' />
                }
              >
                {t('Go to the card shop')}
                <ExternalLink data-icon='inline-end' />
              </Button>
            </StepCard>
          </li>
          <li>
            <StepCard
              step={2}
              icon={<KeyRound />}
              title={t('Get the card code')}
              description={t(
                'After payment the shop shows the card code (redemption code) automatically; copy it. If you closed the page, find it under “Order lookup” in the shop with the contact or order number you paid with.'
              )}
            />
          </li>
          <li>
            <StepCard
              step={3}
              icon={<Ticket />}
              title={t('Redeem it')}
              description={t(
                'Paste the card code below and click Redeem; the credits arrive right away.'
              )}
            >
              <form
                className='mt-auto flex gap-2'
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
                  className='h-9 min-w-0 flex-1 font-mono text-xs'
                />
                <Button type='submit' disabled={redeeming || !code.trim()}>
                  {t('Redeem')}
                </Button>
              </form>
              <p className='text-muted-foreground text-xs'>
                {t('Current balance')}{' '}
                {selfQuery.isPending ? (
                  '—'
                ) : (
                  <span className='num text-foreground'>
                    {format.amount(selfQuery.data?.quota ?? 0)}
                  </span>
                )}{' '}
                {format.unit}
              </p>
            </StepCard>
          </li>
        </ol>
        <p className='text-muted-foreground text-xs'>
          {t('Each card code can be redeemed only once.')}{' '}
          {t('Having trouble?')} {supportLink}
        </p>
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

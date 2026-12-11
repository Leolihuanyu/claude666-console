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
import { Link } from '@tanstack/react-router'
import { Wallet } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { CONTACT_URL } from '@/lib/claude666'
import { cn } from '@/lib/utils'

import { useConsoleFormat } from '../lib/use-console-format'
import type { ConsoleOverview } from '../types'
import { Panel } from './panel'

/**
 * The balance card of 钱包与账单: balance, totals, bank transfer / invoice
 * support and the redemption code. Beside the amount card it is a column;
 * alone (no online payment) it spans the page as one row with a Top up
 * button to the card top-up page.
 */
export function BalancePanel(props: {
  wide: boolean
  /** Quota units; null while loading. */
  balance: number | null
  usedQuota: number
  /** Top-up totals from the console overview; undefined while loading. */
  totals:
    | Pick<
        ConsoleOverview,
        'total_paid' | 'total_card_paid' | 'total_redeemed_credits'
      >
    | undefined
  showTopUp: boolean
  redemption?: {
    code: string
    onCodeChange: (code: string) => void
    onRedeem: () => void
    redeeming: boolean
  }
}) {
  const { t } = useTranslation()
  const format = useConsoleFormat()
  const cny = (value: number) =>
    new Intl.NumberFormat(format.locale, {
      style: 'currency',
      currency: 'CNY',
    }).format(value)
  const redemption = props.redemption
  // Money paid is money top-ups plus 云猫 cards at face value; other codes
  // are credit, not money, so they are named apart instead of added as ¥.
  const redeemedCredits = props.totals?.total_redeemed_credits ?? 0

  return (
    <Panel
      title={t('Current balance')}
      bodyClassName={cn(
        'flex flex-col gap-4',
        props.wide && 'lg:flex-row lg:items-stretch lg:gap-8'
      )}
    >
      <div className={cn('flex flex-col gap-3', props.wide && 'lg:flex-1')}>
        <div className='flex flex-wrap items-center gap-x-6 gap-y-3'>
          {props.balance == null ? (
            <Skeleton className='h-10 w-40' />
          ) : (
            <div className='num text-[34px] leading-none font-light tracking-tight'>
              {format.amount(props.balance)}
              <small className='text-muted-foreground ms-1.5 text-sm font-normal'>
                {format.unit}
              </small>
            </div>
          )}
          {props.showTopUp ? (
            <Button
              variant='brand'
              size='xl'
              className='w-full sm:w-auto sm:min-w-36'
              render={<Link to='/card-topup' />}
            >
              <Wallet data-icon='inline-start' />
              {t('Top up')}
            </Button>
          ) : null}
        </div>
        <p className='text-muted-foreground text-xs'>
          {t('Total paid')}{' '}
          <span className='num'>
            {props.totals == null
              ? '—'
              : cny(
                  props.totals.total_paid + (props.totals.total_card_paid ?? 0)
                )}
          </span>
          {redeemedCredits > 0 ? (
            <>
              {' '}
              {t('(plus {{amount}} {{unit}} from redemption codes)', {
                amount: format.integer(redeemedCredits),
                unit: format.unit,
              })}
            </>
          ) : null}
          {' · '}
          {t('Total spent')}{' '}
          <span className='num'>{format.amount(props.usedQuota)}</span>
        </p>
      </div>

      <div
        className={cn(
          'text-muted-foreground flex flex-col gap-3.5 border-t pt-3.5 text-[13px]',
          props.wide &&
            'lg:w-[380px] lg:shrink-0 lg:border-t-0 lg:border-s lg:ps-8 lg:pt-0'
        )}
      >
        {redemption ? (
          <form
            className='flex gap-2'
            onSubmit={(event) => {
              event.preventDefault()
              redemption.onRedeem()
            }}
          >
            <Input
              value={redemption.code}
              onChange={(event) => redemption.onCodeChange(event.target.value)}
              placeholder={t('Redemption code')}
              aria-label={t('Redemption code')}
              className='h-9 min-w-0 flex-1'
            />
            <Button
              type='submit'
              size='lg'
              variant='outline'
              disabled={redemption.redeeming || !redemption.code}
            >
              {t('Redeem')}
            </Button>
          </form>
        ) : null}
        <p>
          {t('Need a bank transfer, an invoice or a contract?')}{' '}
          <a
            href={CONTACT_URL}
            target='_blank'
            rel='noopener noreferrer'
            className='text-gold-deep whitespace-nowrap hover:underline'
          >
            {t('Contact support →')}
          </a>
        </p>
      </div>
    </Panel>
  )
}

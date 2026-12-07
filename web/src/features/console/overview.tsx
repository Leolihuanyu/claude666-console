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
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'

import { CopyButton } from '@/components/copy-button'
import { EmptyState } from '@/components/empty-state'
import { EnterpriseBadge } from '@/components/enterprise-badge'
import { ErrorState } from '@/components/error-state'
import { SectionPageLayout } from '@/components/layout'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { ToolSetup } from '@/features/dashboard/components/home/tool-setup'
import { TOOL_GUIDE_URL, apiBaseUrl, isEnterpriseGroup } from '@/lib/claude666'
import { useAuthStore } from '@/stores/auth-store'

import { consoleQueryKeys, getConsoleOverview, getServiceStatus } from './api'
import { Kpi, Panel, StatusDot } from './components/panel'
import { SpendChart, SpendLegend } from './components/spend-chart'
import {
  cacheHitRate,
  compareWithLastMonth,
  daysOfBalance,
  familySeries,
  monthByModel,
  successRate,
} from './lib/overview'
import { type ConsoleFormat, useConsoleFormat } from './lib/use-console-format'
import type { ServiceStatus } from './types'

const CHART_DAYS = 14

function greetingKey(hour: number): string {
  if (hour < 5) return 'Good evening'
  if (hour < 11) return 'Good morning'
  if (hour < 13) return 'Good noon'
  if (hour < 18) return 'Good afternoon'
  return 'Good evening'
}

const FAMILY_LABEL: Record<string, string> = {
  claude: 'Claude',
  gpt: 'GPT',
  gemini: 'Gemini',
}

function ServiceStatusPanel(props: {
  status?: ServiceStatus
  loading: boolean
}) {
  const { t } = useTranslation()
  const families = props.status?.families ?? []
  const degraded = families.some((f) => f.status === 'degraded')
  const known = families.some((f) => f.status !== 'unknown')
  let summary = t('No recent traffic')
  if (known) summary = degraded ? t('Partly degraded') : t('All operational')
  let summaryState: 'ok' | 'degraded' | 'unknown' = 'unknown'
  if (known) summaryState = degraded ? 'degraded' : 'ok'

  return (
    <Panel
      title={t('Service status')}
      action={
        props.loading ? null : (
          <span className='bg-muted text-muted-foreground inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-normal'>
            <StatusDot state={summaryState} />
            {summary}
          </span>
        )
      }
    >
      {props.loading ? (
        <Skeleton className='h-28 w-full' />
      ) : (
        <ul>
          {families.map((family) => {
            let detail = t('No data')
            if (family.status === 'degraded') detail = t('Degraded')
            else if (family.median_ttft_ms > 0) {
              detail = `${(family.median_ttft_ms / 1000).toFixed(1)}s`
            } else if (family.status === 'ok') detail = t('Operational')
            return (
              <li
                key={family.family}
                className='flex items-center justify-between border-b border-dashed py-2 last:border-b-0'
              >
                <span>{FAMILY_LABEL[family.family]}</span>
                <span className='num text-muted-foreground inline-flex items-center gap-2'>
                  <StatusDot state={family.status} />
                  {detail}
                </span>
              </li>
            )
          })}
        </ul>
      )}
      <p className='text-muted-foreground/80 mt-2.5 text-xs'>
        {t(
          'Median time to first token across all customers, last {{minutes}} minutes · updated every minute',
          { minutes: props.status?.window_minutes ?? 15 }
        )}
      </p>
    </Panel>
  )
}

function ConnectionPanel() {
  const { t } = useTranslation()
  const baseUrl =
    typeof window === 'undefined' ? '' : apiBaseUrl(window.location.origin)
  return (
    <Panel
      title={t('Connection')}
      action={
        <a
          href={TOOL_GUIDE_URL}
          target='_blank'
          rel='noopener noreferrer'
          className='text-gold-deep text-xs font-normal hover:underline'
        >
          {t('Setup for each tool →')}
        </a>
      }
    >
      <div className='bg-background mb-3 flex items-center justify-between gap-2 rounded-lg border px-3 py-1.5'>
        <span className='text-muted-foreground shrink-0 text-xs'>Base URL</span>
        <code className='min-w-0 flex-1 truncate font-mono text-[13px]'>
          {baseUrl}
        </code>
        <CopyButton
          value={baseUrl}
          variant='ghost'
          className='size-7 shrink-0'
          iconClassName='size-3.5'
          tooltip={t('Copy')}
          aria-label={t('Copy Base URL')}
        />
      </div>
      <ToolSetup />
    </Panel>
  )
}

function MonthByModelPanel(props: {
  rows: { model: string; quota: number }[]
  format: ConsoleFormat
}) {
  const { t } = useTranslation()
  return (
    <Panel title={t('This month by model')} action={props.format.unit}>
      {props.rows.length === 0 ? (
        <p className='text-muted-foreground py-6 text-center text-sm'>
          {t('Nothing spent this month yet.')}
        </p>
      ) : (
        <table className='w-full text-sm'>
          <tbody>
            {props.rows.slice(0, 8).map((row) => (
              <tr key={row.model} className='border-b last:border-b-0'>
                <td className='py-2 pe-3 font-mono text-[13px] break-all'>
                  {row.model}
                </td>
                <td className='num py-2 text-end'>
                  {props.format.amount(row.quota)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Panel>
  )
}

/**
 * Claude服务站 customer overview: balance and how long it lasts, this month
 * against last month, today's requests and tokens, 14 days of spend by model
 * family, service status, connection details and this month's spend by model.
 */
export function ConsoleOverviewPage() {
  const { t } = useTranslation()
  const format = useConsoleFormat()
  const user = useAuthStore((s) => s.auth.user)
  const overviewQuery = useQuery({
    queryKey: consoleQueryKeys.overview,
    queryFn: getConsoleOverview,
    refetchInterval: 60_000,
  })
  const statusQuery = useQuery({
    queryKey: consoleQueryKeys.serviceStatus,
    queryFn: getServiceStatus,
    refetchInterval: 60_000,
  })
  const data = overviewQuery.data
  const loading = overviewQuery.isPending
  const name = user?.display_name || user?.username || ''

  const days = data
    ? daysOfBalance(data.quota, data.daily, data.today_date)
    : null
  const month = data ? compareWithLastMonth(data.daily, data.today_date) : null
  const success = data ? successRate(data.today) : null
  const cache = data ? cacheHitRate(data.today) : null
  const neverUsed = data
    ? data.used_quota === 0 && data.daily.length === 0
    : false

  let balanceNote: string = t('Lasts as long as you have balance; no expiry')
  if (data && data.quota <= 0) {
    balanceNote = t('Balance used up. Top up to keep calling.')
  } else if (days != null) {
    balanceNote = t('About {{days}} days left at the last 7 days of use', {
      days,
    })
  }

  let monthNote = t('No spend last month to compare')
  let monthTone = ''
  if (month?.change != null) {
    let sign = '±'
    if (month.change > 0) sign = '+'
    else if (month.change < 0) sign = '−'
    monthNote = t('{{change}} vs. the same days last month', {
      change: `${sign}${format.percent(Math.abs(month.change))}`,
    })
    monthTone = month.change > 0 ? 'text-down' : 'text-ok'
  }

  return (
    <SectionPageLayout contained>
      <SectionPageLayout.Title>{t('Overview')}</SectionPageLayout.Title>
      <SectionPageLayout.Description>
        {t(greetingKey(new Date().getHours()))}
        {name ? `，${name}` : ''}
      </SectionPageLayout.Description>
      <SectionPageLayout.Actions>
        <Button variant='outline' render={<Link to='/keys' />}>
          {t('Create API key')}
        </Button>
        <Button render={<Link to='/billing' />}>{t('Top up')}</Button>
      </SectionPageLayout.Actions>
      <SectionPageLayout.Content>
        {overviewQuery.isError ? (
          <ErrorState onRetry={() => void overviewQuery.refetch()} />
        ) : (
          <div className='flex flex-col gap-4'>
            {isEnterpriseGroup(user?.group) && (
              <div
                data-slot='enterprise-notice'
                className='border-gold/35 flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl border px-4 py-2.5 text-sm'
              >
                <EnterpriseBadge />
                <span className='text-muted-foreground'>
                  {t(
                    'Your API keys use your dedicated enterprise group. Top-ups and changes go through your account manager.'
                  )}
                </span>
              </div>
            )}
            <div className='grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4'>
              <Kpi
                loading={loading}
                label={t('Balance')}
                value={data ? format.amount(data.quota) : ''}
                unit={format.unit}
                note={balanceNote}
              />
              <Kpi
                loading={loading}
                label={t('Spent this month')}
                value={month ? format.amount(month.current) : ''}
                unit={format.unit}
                note={<span className={monthTone}>{monthNote}</span>}
              />
              <Kpi
                loading={loading}
                label={t('Requests today')}
                value={data ? format.integer(data.today.requests) : ''}
                note={
                  success == null
                    ? t('No requests yet today')
                    : t('Success rate {{rate}}', {
                        rate: format.percent(success),
                      })
                }
              />
              <Kpi
                loading={loading}
                label={t('Tokens today')}
                value={
                  data
                    ? format.tokens(
                        data.today.input_tokens + data.today.output_tokens
                      )
                    : ''
                }
                note={
                  cache == null
                    ? t('Cache hits show up after the first call')
                    : t('Cache hit rate {{rate}}', {
                        rate: format.percent(cache),
                      })
                }
              />
            </div>

            {neverUsed ? (
              <Panel title={t('Get started in three steps')}>
                <ToolSetup numbered />
              </Panel>
            ) : null}

            <div className='grid gap-4 lg:grid-cols-[2fr_1fr]'>
              <Panel
                title={t('Spend over the last {{days}} days ({{unit}})', {
                  days: CHART_DAYS,
                  unit: format.unit,
                })}
                action={<SpendLegend />}
              >
                {loading || !data ? (
                  <Skeleton className='aspect-[700/204] w-full' />
                ) : null}
                {data && data.daily.length === 0 ? (
                  <EmptyState
                    title={t('No usage yet')}
                    description={t(
                      'Once your tools start calling, daily spend by model shows up here.'
                    )}
                  />
                ) : null}
                {data && data.daily.length > 0 ? (
                  <SpendChart
                    days={familySeries(data.daily, data.today_date, CHART_DAYS)}
                    format={format}
                  />
                ) : null}
              </Panel>
              <ServiceStatusPanel
                status={statusQuery.data}
                loading={statusQuery.isPending}
              />
            </div>

            <div className='grid gap-4 lg:grid-cols-[2fr_1fr]'>
              {neverUsed ? null : <ConnectionPanel />}
              <MonthByModelPanel
                rows={data ? monthByModel(data.daily, data.today_date) : []}
                format={format}
              />
            </div>
          </div>
        )}
      </SectionPageLayout.Content>
    </SectionPageLayout>
  )
}

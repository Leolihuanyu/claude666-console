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
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { VChart } from '@visactor/react-vchart'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { ErrorState } from '@/components/error-state'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import dayjs from '@/lib/dayjs'
import { useChartTheme } from '@/lib/use-chart-theme'
import { VCHART_OPTION } from '@/lib/vchart'

import { consoleQueryKeys, getUsageHours } from '../api'
import {
  bucketUsage,
  defaultGranularity,
  granularityDisabled,
  hourOffsetSeconds,
  MAX_HOUR_DAYS,
  type UsageGranularity,
  type UsagePoint,
} from '../lib/usage-chart'
import type { ConsoleFormat } from '../lib/use-console-format'
import { FilterSelect } from './filter-select'
import { Panel } from './panel'

type UsageMetric = 'quota' | 'requests' | 'input_tokens' | 'output_tokens'

const GRANULARITIES: UsageGranularity[] = ['hour', 'day', 'week']

/** Reads a theme color for the canvas, which cannot resolve CSS variables. */
function cssColor(name: string, fallback: string): string {
  if (typeof document === 'undefined') return fallback
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim()
  return value || fallback
}

function pointTitle(point: UsagePoint, granularity: UsageGranularity): string {
  const start = dayjs.unix(point.start)
  if (granularity === 'hour') {
    return `${start.format('YYYY-MM-DD HH:00')} – ${start.add(1, 'hour').format('HH:00')}`
  }
  if (granularity === 'day') return start.format('YYYY-MM-DD')
  const sunday = start.add(6 - ((start.day() + 6) % 7), 'day')
  return `${start.format('YYYY-MM-DD')} ~ ${sunday.format('MM-DD')}`
}

/**
 * Usage over time for the usage page, with the page's filters: one line of
 * the chosen metric per hour, day or week, zero where nothing was called.
 * Spend is shown first because the page exists to check charges. The range
 * picks the granularity until the user picks one; hours stop at 31 days.
 */
export function UsageChart(props: {
  /** The page's query parameters, as sent to `/api/log/self/summary`. */
  params: Record<string, unknown>
  /** Start and end of the range in Unix seconds, end not after now. */
  start: number
  end: number
  /** Changes with the time range, so a new range gets its default again. */
  rangeKey: string
  format: ConsoleFormat
}) {
  const { t } = useTranslation()
  const { resolvedTheme, themeReady } = useChartTheme()
  const [metric, setMetric] = useState<UsageMetric>('quota')
  const [chosen, setChosen] = useState<{
    rangeKey: string
    granularity: UsageGranularity
  } | null>(null)

  const fallback = defaultGranularity(props.start, props.end)
  const granularity =
    chosen &&
    chosen.rangeKey === props.rangeKey &&
    !granularityDisabled(chosen.granularity, props.start, props.end)
      ? chosen.granularity
      : fallback

  const params = useMemo(
    () => ({
      ...props.params,
      offset: hourOffsetSeconds(dayjs().utcOffset()),
    }),
    [props.params]
  )
  const hoursQuery = useQuery({
    queryKey: consoleQueryKeys.usageHours(params),
    queryFn: () => getUsageHours(params),
    placeholderData: keepPreviousData,
  })

  const metricLabels: Record<UsageMetric, string> = {
    quota: t('Spent ({{unit}})', { unit: props.format.unit }),
    requests: t('Requests'),
    input_tokens: t('Input tokens'),
    output_tokens: t('Output tokens'),
  }
  const granularityLabels: Record<UsageGranularity, string> = {
    hour: t('By hour'),
    day: t('By day'),
    week: t('By week'),
  }

  const metricLabel = metricLabels[metric]

  const points = useMemo(
    () =>
      bucketUsage(hoursQuery.data ?? [], props.start, props.end, granularity),
    [hoursQuery.data, props.start, props.end, granularity]
  )

  const spec = useMemo(() => {
    const format = props.format
    const valueOf = (point: UsagePoint) =>
      metric === 'quota' ? format.amountOf(point.quota) : point[metric]
    const amountFormat = new Intl.NumberFormat(format.locale, {
      maximumFractionDigits: 2,
    })
    const formatValue = (value: number) => {
      if (metric === 'quota') return amountFormat.format(value)
      if (metric === 'requests') return format.integer(value)
      return format.tokens(value)
    }
    const tickLabel = granularity === 'hour' ? 'MM-DD HH:00' : 'MM-DD'
    const values = points.map((point) => ({
      x: dayjs.unix(point.start).format(tickLabel),
      title: pointTitle(point, granularity),
      value: valueOf(point),
    }))
    const dark = resolvedTheme === 'dark'
    const lineColor = cssColor('--gold', dark ? '#c9a66c' : '#b08d57')
    const textColor = cssColor('--neutral', dark ? '#66728f' : '#9a9a9f')
    const gridColor = cssColor('--hairline', dark ? '#1c2540' : '#e4e4e0')
    const tooltipContent = [
      {
        key: metricLabel,
        value: (d: { value: number }) => formatValue(d.value),
      },
    ]
    return {
      type: 'area' as const,
      data: [{ id: 'usage', values }],
      xField: 'x',
      yField: 'value',
      theme: dark ? 'dark' : 'light',
      background: 'transparent',
      color: [lineColor],
      padding: { top: 8, right: 4, bottom: 0, left: 0 },
      line: { style: { lineWidth: 1.75, curveType: 'monotone' } },
      area: {
        style: { fill: lineColor, fillOpacity: 0.12, curveType: 'monotone' },
      },
      // Single points stay hidden; on hover the crosshair marks them.
      point: { visible: values.length <= 1 },
      crosshair: {
        xField: { visible: true, line: { style: { stroke: gridColor } } },
      },
      tooltip: {
        mark: {
          title: { value: (d: { title: string }) => d.title },
          content: tooltipContent,
        },
        dimension: {
          title: {
            value: (d: { title: string } | undefined) => d?.title ?? '',
          },
          content: tooltipContent,
        },
      },
      axes: [
        {
          orient: 'bottom',
          label: { style: { fill: textColor, fontSize: 10 } },
          tick: { visible: false },
          domainLine: { style: { stroke: gridColor } },
        },
        {
          orient: 'left',
          // Counts have no fractions; without this small ranges repeat ticks.
          tick: { noDecimals: metric !== 'quota' },
          label: {
            formatMethod: (value: number | string) =>
              formatValue(Number(value)),
            style: { fill: textColor, fontSize: 10 },
          },
          grid: { visible: true, style: { stroke: gridColor } },
          min: 0,
        },
      ],
    }
  }, [points, metric, metricLabel, granularity, props.format, resolvedTheme])

  const hourDisabled = granularityDisabled('hour', props.start, props.end)

  return (
    <Panel>
      <div className='mb-3 flex flex-wrap items-center justify-between gap-2'>
        <h2 className='text-muted-foreground text-[13px] font-medium'>
          {t('Usage trend')}
        </h2>
        <div className='flex flex-wrap items-center gap-2'>
          <FilterSelect
            label={t('Metric')}
            value={metric}
            className='h-8'
            onChange={(value) => setMetric(value as UsageMetric)}
            options={(Object.keys(metricLabels) as UsageMetric[]).map(
              (key) => ({ value: key, label: metricLabels[key] })
            )}
          />
          <Tabs
            value={granularity}
            onValueChange={(value) =>
              setChosen({
                rangeKey: props.rangeKey,
                granularity: value as UsageGranularity,
              })
            }
          >
            <TabsList aria-label={t('Granularity')}>
              {GRANULARITIES.map((g) => (
                <TabsTrigger
                  key={g}
                  value={g}
                  disabled={granularityDisabled(g, props.start, props.end)}
                  className='px-2.5 text-xs'
                >
                  {granularityLabels[g]}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        </div>
      </div>
      {hoursQuery.isError ? (
        <ErrorState onRetry={() => void hoursQuery.refetch()} />
      ) : (
        <div className='h-56 w-full min-w-0 sm:h-64'>
          {hoursQuery.isPending || !themeReady ? (
            <Skeleton className='h-full w-full' />
          ) : (
            <VChart
              key={`usage-${resolvedTheme}`}
              spec={spec}
              option={VCHART_OPTION}
            />
          )}
        </div>
      )}
      {hourDisabled ? (
        <p className='text-muted-foreground mt-2 text-xs'>
          {t('The hourly view covers ranges of up to {{days}} days.', {
            days: MAX_HOUR_DAYS,
          })}
        </p>
      ) : null}
    </Panel>
  )
}

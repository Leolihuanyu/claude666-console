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
import { Link } from '@tanstack/react-router'
import dayjs from 'dayjs'
import { Download, Loader2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import {
  StaticDataTable,
  type StaticDataTableColumn,
} from '@/components/data-table'
import { EmptyState } from '@/components/empty-state'
import { ErrorState } from '@/components/error-state'
import { SectionPageLayout } from '@/components/layout'
import { Button } from '@/components/ui/button'
import { getApiKeys } from '@/features/keys/api'
import {
  type UsageLog,
  usageLogSchema,
} from '@/features/usage-logs/data/schema'
import { downloadCsv, toCsvLine } from '@/features/usage-logs/lib/export'
import { parseLogOther } from '@/features/usage-logs/lib/format'
import { useStatus } from '@/hooks/use-status'
import { api, getUserModels } from '@/lib/api'
import { handleServerError } from '@/lib/handle-server-error'
import { requireServerSuccess } from '@/lib/server-error-message'
import { cn } from '@/lib/utils'

import { consoleQueryKeys, getUsageSummary } from './api'
import { BillingDetailDialog } from './components/billing-detail-dialog'
import { CustomRangeDialog } from './components/custom-range-dialog'
import { FilterSelect } from './components/filter-select'
import { Kpi, Panel } from './components/panel'
import { UsageChart } from './components/usage-chart'
import { LOG_TYPE_ERROR, usageCsvHeader, usageCsvRow } from './lib/usage-csv'
import {
  type CustomRange,
  customRangeLabel,
  customRangeTimestamps,
  DEFAULT_MAX_RANGE_DAYS,
  presetRangeStart,
  type UsagePreset,
} from './lib/usage-range'
import { useConsoleFormat } from './lib/use-console-format'

type StatusKey = 'all' | 'success' | 'failed'

const PAGE_SIZE = 20
const EXPORT_PAGE_SIZE = 100
/** Rows an export reads at most; the server stops counting at 10,000 too. */
const EXPORT_LIMIT = 10_000
const ALL = '__all'

interface LogPage {
  items: UsageLog[]
  total: number
}

async function getUsageLogs(params: Record<string, unknown>): Promise<LogPage> {
  const res = await api.get('/api/log/self', { params })
  const data = requireServerSuccess(res.data).data as {
    items?: unknown[]
    total?: number
  }
  return {
    items: (data?.items ?? []).map((item) => usageLogSchema.parse(item)),
    total: data?.total ?? 0,
  }
}

/**
 * Claude服务站 usage details: every request with its tokens, duration and
 * charge, filterable by time, model, key and status, exportable as CSV. A row
 * opens how its charge was computed.
 */
export function ConsoleUsagePage() {
  const { t } = useTranslation()
  const format = useConsoleFormat()
  const siteStatus = useStatus().status
  const maxRangeDays = siteStatus?.log_max_range_days || DEFAULT_MAX_RANGE_DAYS
  const [range, setRange] = useState<UsagePreset | CustomRange>('7d')
  const [customOpen, setCustomOpen] = useState(false)
  const [model, setModel] = useState(ALL)
  const [keyName, setKeyName] = useState(ALL)
  const [status, setStatus] = useState<StatusKey>('all')
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState<UsageLog | null>(null)
  const [exporting, setExporting] = useState(false)

  const filterParams = useMemo(() => {
    const params: Record<string, unknown> =
      typeof range === 'string'
        ? {
            start_timestamp: presetRangeStart(range, new Date()),
            end_timestamp: dayjs().add(1, 'hour').unix(),
          }
        : customRangeTimestamps(range)
    if (model !== ALL) params.model_name = model
    if (keyName !== ALL) params.token_name = keyName
    if (status === 'success') params.type = 2
    else if (status === 'failed') params.type = LOG_TYPE_ERROR
    else params.types = `2,${LOG_TYPE_ERROR}`
    return params
    // The hour boundary is recomputed when a filter changes, not every render.
  }, [range, model, keyName, status])

  const modelsQuery = useQuery({
    queryKey: ['console', 'user-models'],
    queryFn: async () => requireServerSuccess(await getUserModels()).data ?? [],
    staleTime: 5 * 60_000,
  })
  const keysQuery = useQuery({
    queryKey: ['console', 'key-names'],
    queryFn: async () => {
      const res = requireServerSuccess(await getApiKeys({ p: 1, size: 100 }))
      return (res.data?.items ?? []).map((key) => key.name)
    },
    staleTime: 60_000,
  })
  const summaryQuery = useQuery({
    queryKey: consoleQueryKeys.usageSummary(filterParams),
    queryFn: () => getUsageSummary(filterParams),
    placeholderData: keepPreviousData,
  })
  const logsQuery = useQuery({
    queryKey: ['console', 'usage-logs', filterParams, page],
    queryFn: () =>
      getUsageLogs({ ...filterParams, p: page, page_size: PAGE_SIZE }),
    placeholderData: keepPreviousData,
  })

  const resetPage =
    <T,>(setter: (value: T) => void) =>
    (value: T) => {
      setter(value)
      setPage(1)
    }

  const exportCsv = async () => {
    if (exporting) return
    setExporting(true)
    try {
      const lines = [toCsvLine(usageCsvHeader(t, format.unit))]
      let exported = 0
      for (let p = 1; exported < EXPORT_LIMIT; p++) {
        const result = await getUsageLogs({
          ...filterParams,
          p,
          page_size: EXPORT_PAGE_SIZE,
        })
        for (const log of result.items) {
          lines.push(
            toCsvLine(
              usageCsvRow(
                log,
                t,
                (ts) => dayjs.unix(ts).format('YYYY-MM-DD HH:mm:ss'),
                format.amountOf
              )
            )
          )
        }
        exported += result.items.length
        if (result.items.length < EXPORT_PAGE_SIZE) break
      }
      downloadCsv(`usage-${dayjs().format('YYYYMMDD-HHmm')}.csv`, lines)
      if (exported >= EXPORT_LIMIT) {
        toast.info(
          t(
            'Exported the newest {{count}} requests. Narrow the time range for the rest.',
            {
              count: format.integer(EXPORT_LIMIT),
            }
          )
        )
      }
    } catch (error) {
      handleServerError(error, t('Export failed'))
    } finally {
      setExporting(false)
    }
  }

  const summary = summaryQuery.data
  const logs = logsQuery.data
  const pageCount = Math.max(1, Math.ceil((logs?.total ?? 0) / PAGE_SIZE))
  const filtered =
    range !== '7d' || model !== ALL || keyName !== ALL || status !== 'all'

  const columns: StaticDataTableColumn<UsageLog>[] = [
    {
      id: 'time',
      header: t('Time'),
      cell: (log) => (
        <span className='num whitespace-nowrap'>
          {dayjs.unix(log.created_at).format('MM-DD HH:mm:ss')}
        </span>
      ),
    },
    {
      id: 'model',
      header: t('Model'),
      cell: (log) => (
        <span
          className={cn(
            'rounded-[5px] px-1.5 py-px font-mono text-[11.5px] whitespace-nowrap',
            log.model_name.startsWith('claude')
              ? 'bg-gold-soft text-gold-deep'
              : 'bg-muted text-muted-foreground'
          )}
        >
          {log.model_name || '—'}
        </span>
      ),
    },
    {
      id: 'key',
      header: t('API Key'),
      cell: (log) => (
        <span className='block max-w-36 truncate'>
          {log.token_name.startsWith('playground')
            ? t('Conversation')
            : log.token_name || '—'}
        </span>
      ),
    },
    ...(
      [
        ['input', t('Input'), (log: UsageLog) => log.prompt_tokens],
        [
          'cache',
          t('Cache'),
          (log: UsageLog) => parseLogOther(log.other)?.cache_tokens ?? 0,
        ],
        ['output', t('Output'), (log: UsageLog) => log.completion_tokens],
      ] as const
    ).map(([id, header, value]): StaticDataTableColumn<UsageLog> => ({
      id,
      header,
      className: 'text-end',
      cellClassName: 'num text-end',
      cell: (log) =>
        log.type === LOG_TYPE_ERROR ? '—' : format.integer(value(log)),
    })),
    {
      id: 'duration',
      header: t('Duration'),
      className: 'text-end',
      cellClassName: 'num text-end',
      cell: (log) => `${log.use_time ?? 0}s`,
    },
    {
      id: 'charge',
      header: t('Charge ({{unit}})', { unit: format.unit }),
      className: 'text-end',
      cellClassName: 'num text-end',
      cell: (log) =>
        log.type === LOG_TYPE_ERROR ? (
          <span className='text-down font-sans whitespace-nowrap'>
            {t('Failed · not charged')}
          </span>
        ) : (
          format.precise(log.quota)
        ),
    },
  ]

  return (
    <SectionPageLayout contained>
      <SectionPageLayout.Title>{t('Usage details')}</SectionPageLayout.Title>
      <SectionPageLayout.Description>
        {t('Check the tokens and charge of every request here')}
      </SectionPageLayout.Description>
      <SectionPageLayout.Actions>
        <Button variant='outline' onClick={exportCsv} disabled={exporting}>
          {exporting ? (
            <Loader2 className='animate-spin' data-icon='inline-start' />
          ) : (
            <Download data-icon='inline-start' />
          )}
          {t('Export CSV')}
        </Button>
      </SectionPageLayout.Actions>
      <SectionPageLayout.Content>
        <div className='flex flex-col gap-4'>
          <div className='grid grid-cols-2 gap-2 sm:flex sm:flex-wrap'>
            <FilterSelect
              label={t('Time range')}
              value={typeof range === 'string' ? range : 'custom'}
              valueLabel={
                typeof range === 'string' ? undefined : customRangeLabel(range)
              }
              onChange={(v: string) => {
                // The custom range applies only once the dialog confirms it,
                // so cancelling keeps the range in effect.
                if (v === 'custom') {
                  setCustomOpen(true)
                  return
                }
                setRange(v as UsagePreset)
                setPage(1)
              }}
              options={[
                { value: 'today', label: t('Today') },
                { value: '7d', label: t('Last 7 days') },
                { value: '30d', label: t('Last 30 days') },
                { value: 'month', label: t('Month to date') },
                { value: 'custom', label: t('Custom…') },
              ]}
            />
            <FilterSelect
              label={t('Model')}
              value={model}
              onChange={resetPage(setModel)}
              options={[
                { value: ALL, label: t('All models') },
                ...(modelsQuery.data ?? []).map((m) => ({
                  value: m,
                  label: m,
                })),
              ]}
            />
            <FilterSelect
              label={t('API Key')}
              value={keyName}
              onChange={resetPage(setKeyName)}
              options={[
                { value: ALL, label: t('All API keys') },
                ...[...new Set(keysQuery.data ?? [])].map((k) => ({
                  value: k,
                  label: k,
                })),
              ]}
            />
            <FilterSelect
              label={t('Status')}
              value={status}
              onChange={resetPage((v: string) => setStatus(v as StatusKey))}
              options={[
                { value: 'all', label: t('All statuses') },
                { value: 'success', label: t('Succeeded') },
                { value: 'failed', label: t('Failed') },
              ]}
            />
          </div>

          <div className='grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4'>
            <Kpi
              loading={summaryQuery.isPending}
              label={t('Requests')}
              value={summary ? format.integer(summary.requests) : ''}
              note={
                summary && summary.failed > 0
                  ? t('{{count}} failed, not charged', {
                      count: format.integer(summary.failed),
                    })
                  : null
              }
            />
            <Kpi
              loading={summaryQuery.isPending}
              label={t('Input tokens')}
              value={summary ? format.tokens(summary.input_tokens) : ''}
              note={
                summary && summary.cache_read_tokens > 0
                  ? t('Of which {{tokens}} read from cache', {
                      tokens: format.tokens(summary.cache_read_tokens),
                    })
                  : null
              }
            />
            <Kpi
              loading={summaryQuery.isPending}
              label={t('Output tokens')}
              value={summary ? format.tokens(summary.output_tokens) : ''}
            />
            <Kpi
              loading={summaryQuery.isPending}
              label={t('Spent')}
              value={summary ? format.amount(summary.quota) : ''}
              unit={format.unit}
            />
          </div>

          <UsageChart
            params={filterParams}
            start={Number(filterParams.start_timestamp)}
            end={Math.min(Number(filterParams.end_timestamp), dayjs().unix())}
            rangeKey={
              typeof range === 'string'
                ? range
                : `${range.start.getTime()}-${range.end.getTime()}`
            }
            format={format}
          />

          {logsQuery.isError ? (
            <ErrorState onRetry={() => void logsQuery.refetch()} />
          ) : (
            <Panel className='px-2 py-1.5 sm:px-2'>
              <StaticDataTable
                className='border-0'
                tableClassName='min-w-[760px]'
                columns={columns}
                data={logs?.items ?? []}
                getRowKey={(log) => log.id}
                getRowClassName={() => 'cursor-pointer hover:bg-muted/50'}
                renderRow={(log) => (
                  <tr
                    key={log.id}
                    tabIndex={0}
                    className='hover:bg-muted/50 focus-visible:bg-muted/50 cursor-pointer border-b outline-none last:border-b-0'
                    onClick={() => setSelected(log)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault()
                        setSelected(log)
                      }
                    }}
                  >
                    {columns.map((column) => (
                      <td
                        key={column.id}
                        className={cn(
                          'px-2.5 py-2.5 align-middle',
                          typeof column.cellClassName === 'string'
                            ? column.cellClassName
                            : undefined
                        )}
                      >
                        {column.cell?.(log, 0)}
                      </td>
                    ))}
                  </tr>
                )}
                empty={!logsQuery.isPending && (logs?.items.length ?? 0) === 0}
                emptyContent={
                  <EmptyState
                    title={
                      filtered
                        ? t('No requests match these filters')
                        : t('No requests yet')
                    }
                    description={
                      filtered
                        ? t('Try a longer time range or clear the filters.')
                        : t(
                            'Calls made with your API keys or in Conversation show up here.'
                          )
                    }
                    action={
                      filtered ? undefined : (
                        <Button
                          variant='outline'
                          size='sm'
                          render={<Link to='/keys' />}
                        >
                          {t('Get an API key')}
                        </Button>
                      )
                    }
                  />
                }
              />
            </Panel>
          )}

          <div className='text-muted-foreground flex flex-wrap items-center justify-between gap-2 text-xs'>
            <span>
              {t(
                'Click a row to see how it was charged: official price × tokens × group ratio = charge.'
              )}
            </span>
            {pageCount > 1 ? (
              <span className='flex items-center gap-2'>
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
              </span>
            ) : null}
          </div>
        </div>
        <CustomRangeDialog
          open={customOpen}
          onOpenChange={setCustomOpen}
          initial={
            typeof range === 'string'
              ? {
                  start: dayjs
                    .unix(Number(filterParams.start_timestamp))
                    .toDate(),
                  end: new Date(),
                }
              : range
          }
          maxDays={maxRangeDays}
          onApply={(next) => {
            setRange(next)
            setPage(1)
          }}
        />
        <BillingDetailDialog
          log={selected}
          onOpenChange={(open) => !open && setSelected(null)}
          format={format}
        />
      </SectionPageLayout.Content>
    </SectionPageLayout>
  )
}

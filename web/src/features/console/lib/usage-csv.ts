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
import type { UsageLog } from '@/features/usage-logs/data/schema'
import { parseLogOther } from '@/features/usage-logs/lib/format'

type Translate = (key: string, options?: Record<string, unknown>) => string

/** Log type of a failed request (error log); it is never charged. */
export const LOG_TYPE_ERROR = 5

/** Column titles of the usage CSV, the same columns as the usage table. */
export function usageCsvHeader(t: Translate, unit: string): string[] {
  return [
    t('Time'),
    t('Model'),
    t('API key'),
    t('Input tokens'),
    t('Cache read tokens'),
    t('Output tokens'),
    t('Duration (s)'),
    t('Charge ({{unit}})', { unit }),
    t('Status'),
    t('Request ID'),
  ]
}

/**
 * One request as CSV cells. Amounts are plain numbers (no unit, no grouping
 * separators) so spreadsheets sum them; a failed request is charged 0.
 */
export function usageCsvRow(
  log: UsageLog,
  t: Translate,
  formatTime: (timestamp: number) => string,
  quotaToAmount: (quota: number) => number
): string[] {
  const failed = log.type === LOG_TYPE_ERROR
  const other = parseLogOther(log.other ?? '')
  return [
    formatTime(log.created_at),
    log.model_name ?? '',
    log.token_name ?? '',
    failed ? '' : String(log.prompt_tokens ?? 0),
    failed ? '' : String(other?.cache_tokens ?? 0),
    failed ? '' : String(log.completion_tokens ?? 0),
    String(log.use_time ?? 0),
    failed ? '0' : String(Number(quotaToAmount(log.quota ?? 0).toFixed(6))),
    failed ? t('Failed · not charged') : t('Succeeded'),
    log.request_id ?? '',
  ]
}

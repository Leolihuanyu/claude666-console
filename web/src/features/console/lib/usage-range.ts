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
import dayjs from '@/lib/dayjs'

/*
 * Time ranges of the usage page. Presets and custom ranges both use the
 * browser's local time zone; the server only sees Unix timestamps.
 */

export type UsagePreset = 'today' | '7d' | '30d' | 'month'

/** A custom range picked to the minute; both ends are inclusive. */
export interface CustomRange {
  start: Date
  end: Date
}

export type CustomRangeError = 'end-before-start' | 'future' | 'too-long'

/** Fallback when the status has no `log_max_range_days` (server default). */
export const DEFAULT_MAX_RANGE_DAYS = 365

const DAY_SECONDS = 24 * 60 * 60

/** Unix start of a preset range, counted from local midnight. */
export function presetRangeStart(range: UsagePreset, now: Date): number {
  const today = dayjs(now)
  if (range === 'today') return today.startOf('day').unix()
  if (range === '7d') return today.subtract(6, 'day').startOf('day').unix()
  if (range === '30d') return today.subtract(29, 'day').startOf('day').unix()
  return today.startOf('month').unix()
}

/**
 * Query timestamps of a custom range. The server keeps logs with
 * `created_at <= end_timestamp`, so the end minute is counted whole.
 */
export function customRangeTimestamps(range: CustomRange): {
  start_timestamp: number
  end_timestamp: number
} {
  return {
    start_timestamp: dayjs(range.start).startOf('minute').unix(),
    end_timestamp: dayjs(range.end).endOf('minute').unix(),
  }
}

/**
 * Why a custom range cannot be searched, or null. The length check repeats
 * `limitLogTimeRange` in controller/log.go (time after now does not count), so
 * a range accepted here is never refused by `/api/log/self`.
 */
export function customRangeError(
  range: CustomRange,
  now: Date,
  maxDays: number
): CustomRangeError | null {
  const { start_timestamp: start, end_timestamp: end } =
    customRangeTimestamps(range)
  if (end < start) return 'end-before-start'
  if (dayjs(range.end).isAfter(now, 'minute')) return 'future'
  const nowSeconds = dayjs(now).unix()
  if (Math.min(end, nowSeconds) - start > maxDays * DAY_SECONDS) {
    return 'too-long'
  }
  return null
}

/** `YYYY-MM-DD ~ YYYY-MM-DD` for whole days, otherwise with minutes. */
export function customRangeLabel(range: CustomRange): string {
  const start = dayjs(range.start)
  const end = dayjs(range.end)
  const wholeDays =
    start.isSame(start.startOf('day'), 'minute') &&
    end.isSame(end.endOf('day'), 'minute')
  const pattern = wholeDays ? 'YYYY-MM-DD' : 'YYYY-MM-DD HH:mm'
  return `${start.format(pattern)} ~ ${end.format(pattern)}`
}

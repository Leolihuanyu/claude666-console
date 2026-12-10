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
import type { Dayjs } from 'dayjs'

import dayjs from '@/lib/dayjs'

import type { UsageHour } from '../types'

/*
 * Usage chart of the usage page. The server sums logs per hour
 * (`/api/log/self/hours`); days and weeks are added up here in the browser's
 * local time, so they follow daylight saving changes a fixed server-side
 * offset would get wrong.
 */

export type UsageGranularity = 'hour' | 'day' | 'week'

/** One point of the chart; `start` is the Unix time its period begins. */
export type UsagePoint = UsageHour

const DAY_SECONDS = 24 * 60 * 60
/** 744 hourly points; more makes the line unreadable and slow to draw. */
export const MAX_HOUR_DAYS = 31
const HOUR_DEFAULT_DAYS = 7
const WEEK_DEFAULT_DAYS = 180
/** Two weekly points or fewer say nothing a daily chart does not. */
const MIN_WEEK_DAYS = 14

/**
 * The `offset` query parameter of `/api/log/self/hours`: the part of the UTC
 * offset that is not whole hours, so server hours start on local hours.
 */
export function hourOffsetSeconds(utcOffsetMinutes: number): number {
  return (((utcOffsetMinutes * 60) % 3600) + 3600) % 3600
}

export function defaultGranularity(
  start: number,
  end: number
): UsageGranularity {
  const span = end - start
  if (span <= HOUR_DEFAULT_DAYS * DAY_SECONDS) return 'hour'
  if (span <= WEEK_DEFAULT_DAYS * DAY_SECONDS) return 'day'
  return 'week'
}

export function granularityDisabled(
  granularity: UsageGranularity,
  start: number,
  end: number
): boolean {
  const span = end - start
  if (granularity === 'hour') return span > MAX_HOUR_DAYS * DAY_SECONDS
  if (granularity === 'week') return span <= MIN_WEEK_DAYS * DAY_SECONDS
  return false
}

function mondayOf(time: Dayjs): Dayjs {
  const day = time.startOf('day')
  return day.subtract((day.day() + 6) % 7, 'day')
}

/**
 * Points from `start` to `end` (Unix seconds) at the given granularity, with
 * zero for periods without usage. Weeks run Monday to Sunday; the first one
 * begins on the range's first day.
 */
export function bucketUsage(
  hours: UsageHour[],
  start: number,
  end: number,
  granularity: UsageGranularity
): UsagePoint[] {
  const first = dayjs
    .unix(start)
    .startOf(granularity === 'hour' ? 'hour' : 'day')
  const keyOf = (time: Dayjs): number => {
    if (granularity === 'hour') return time.startOf('hour').unix()
    if (granularity === 'day') return time.startOf('day').unix()
    return Math.max(mondayOf(time).unix(), first.unix())
  }

  const points = new Map<number, UsagePoint>()
  let cursor = first
  while (cursor.unix() <= end) {
    const key = cursor.unix()
    points.set(key, {
      start: key,
      requests: 0,
      input_tokens: 0,
      output_tokens: 0,
      quota: 0,
    })
    if (granularity === 'week') cursor = mondayOf(cursor).add(1, 'week')
    else cursor = cursor.add(1, granularity)
  }

  for (const hour of hours) {
    const point = points.get(keyOf(dayjs.unix(hour.start)))
    if (!point) continue
    point.requests += hour.requests
    point.input_tokens += hour.input_tokens
    point.output_tokens += hour.output_tokens
    point.quota += hour.quota
  }
  return [...points.values()]
}

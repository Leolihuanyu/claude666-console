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
import { describe, expect, test } from 'vitest'

import type { UsageHour } from '../../types'
import {
  bucketUsage,
  defaultGranularity,
  granularityDisabled,
  hourOffsetSeconds,
} from '../usage-chart'

const unix = (d: Date) => d.getTime() / 1000
const at = (day: number, hour = 0, minute = 0) =>
  unix(new Date(2026, 11, day, hour, minute))
const hour = (start: number, requests: number, quota = 0): UsageHour => ({
  start,
  requests,
  input_tokens: requests * 10,
  output_tokens: requests,
  quota,
})

describe('bucketUsage', () => {
  test('hours without usage are filled with zero up to the range end', () => {
    const points = bucketUsage(
      [hour(at(10, 1), 3)],
      at(10, 0),
      at(10, 3, 20),
      'hour'
    )
    expect(points.map((p) => [p.start, p.requests])).toEqual([
      [at(10, 0), 0],
      [at(10, 1), 3],
      [at(10, 2), 0],
      [at(10, 3), 0],
    ])
  })

  test('days add up their hours in local time', () => {
    const points = bucketUsage(
      [hour(at(8, 23), 2, 100), hour(at(9, 0), 1, 50), hour(at(9, 13), 4, 7)],
      at(8),
      at(9, 23, 59),
      'day'
    )
    expect(points).toEqual([
      {
        start: at(8),
        requests: 2,
        input_tokens: 20,
        output_tokens: 2,
        quota: 100,
      },
      {
        start: at(9),
        requests: 5,
        input_tokens: 50,
        output_tokens: 5,
        quota: 57,
      },
    ])
  })

  test('weeks start on Monday and the first week is cut at the range start', () => {
    // 2026-12-02 is a Wednesday; 2026-12-07 a Monday.
    const points = bucketUsage(
      [hour(at(3, 5), 1), hour(at(7, 5), 2)],
      at(2),
      at(10, 12),
      'week'
    )
    expect(points.map((p) => [p.start, p.requests])).toEqual([
      [at(2), 1],
      [at(7), 2],
    ])
  })

  test('totals of every granularity equal the server hours', () => {
    const hours = [hour(at(1, 3), 2, 9), hour(at(5, 22), 7, 11)]
    for (const g of ['hour', 'day', 'week'] as const) {
      const points = bucketUsage(hours, at(1), at(6), g)
      expect(points.reduce((s, p) => s + p.quota, 0)).toBe(20)
      expect(points.reduce((s, p) => s + p.requests, 0)).toBe(9)
    }
  })
})

describe('granularity rules', () => {
  test('ranges up to 7 days default to hours, longer ones to days', () => {
    expect(defaultGranularity(at(4), at(10, 15))).toBe('hour')
    expect(defaultGranularity(at(1), at(10, 15))).toBe('day')
  })

  test('ranges over 180 days default to weeks', () => {
    expect(defaultGranularity(at(10) - 200 * 86400, at(10))).toBe('week')
  })

  test('hours are disabled beyond 31 days of points', () => {
    expect(granularityDisabled('hour', at(10) - 31 * 86400, at(10))).toBe(false)
    expect(granularityDisabled('hour', at(10) - 32 * 86400, at(10))).toBe(true)
  })

  test('weeks are disabled for ranges of two weeks or less', () => {
    expect(granularityDisabled('week', at(1), at(10))).toBe(true)
    expect(granularityDisabled('week', at(10) - 30 * 86400, at(10))).toBe(false)
  })
})

describe('hourOffsetSeconds', () => {
  test('whole-hour zones need no offset, half-hour zones need 1800', () => {
    expect(hourOffsetSeconds(9 * 60)).toBe(0)
    expect(hourOffsetSeconds(-5 * 60)).toBe(0)
    expect(hourOffsetSeconds(5 * 60 + 30)).toBe(1800)
    expect(hourOffsetSeconds(-(3 * 60 + 30))).toBe(1800)
    expect(hourOffsetSeconds(5 * 60 + 45)).toBe(2700)
  })
})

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

import {
  customRangeError,
  customRangeLabel,
  customRangeTimestamps,
  presetRangeStart,
} from '../usage-range'

const now = new Date(2026, 11, 10, 15, 30, 20)
const at = (day: number, hour = 0, minute = 0) =>
  new Date(2026, 11, day, hour, minute)

describe('presetRangeStart', () => {
  test('last 7 days starts at local midnight six days ago', () => {
    expect(presetRangeStart('7d', now)).toBe(at(4).getTime() / 1000)
  })

  test('month to date starts at the first of the month', () => {
    expect(presetRangeStart('month', now)).toBe(at(1).getTime() / 1000)
  })
})

describe('customRangeTimestamps', () => {
  test('end covers its whole minute because the server filter is inclusive', () => {
    expect(customRangeTimestamps({ start: at(1), end: at(8, 23, 59) })).toEqual(
      {
        start_timestamp: at(1).getTime() / 1000,
        end_timestamp: at(8, 23, 59).getTime() / 1000 + 59,
      }
    )
  })
})

describe('customRangeError', () => {
  test('end before start is rejected', () => {
    expect(customRangeError({ start: at(8), end: at(1) }, now, 365)).toBe(
      'end-before-start'
    )
  })

  test('start and end in the same minute are accepted', () => {
    expect(customRangeError({ start: at(8, 9), end: at(8, 9) }, now, 365)).toBe(
      null
    )
  })

  test('end in the current minute is accepted', () => {
    expect(
      customRangeError({ start: at(1), end: at(10, 15, 30) }, now, 365)
    ).toBe(null)
  })

  test('end after the current minute is rejected as future', () => {
    expect(
      customRangeError({ start: at(1), end: at(10, 15, 31) }, now, 365)
    ).toBe('future')
  })

  test('range longer than the server limit is rejected', () => {
    expect(customRangeError({ start: at(1), end: at(8, 23, 59) }, now, 7)).toBe(
      'too-long'
    )
  })

  test('range of exactly the limit is accepted', () => {
    expect(customRangeError({ start: at(1), end: at(7, 23, 59) }, now, 7)).toBe(
      null
    )
  })
})

describe('customRangeLabel', () => {
  test('whole days show dates only', () => {
    expect(customRangeLabel({ start: at(1), end: at(8, 23, 59) })).toBe(
      '2026-12-01 ~ 2026-12-08'
    )
  })

  test('partial days show minutes', () => {
    expect(customRangeLabel({ start: at(1, 9), end: at(8, 18, 5) })).toBe(
      '2026-12-01 09:00 ~ 2026-12-08 18:05'
    )
  })
})

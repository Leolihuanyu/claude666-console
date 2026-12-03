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

import type { UsageLog } from '@/features/usage-logs/data/schema'

import {
  type ChatTurn,
  MAX_THREADS,
  groupThreads,
  parseThreads,
  serializeThreads,
  threadQuota,
} from '../../chat/threads'
import type { DailySpend, TodayStats } from '../../types'
import { buildBillingBreakdown } from '../billing'
import { creditedOf, partnerTierBonus } from '../first-topup'
import {
  cacheHitRate,
  compareWithLastMonth,
  daysOfBalance,
  familySeries,
  lastDates,
  monthByModel,
  successRate,
} from '../overview'
import { usageCsvRow } from '../usage-csv'

function spend(
  date: string,
  quota: number,
  model = 'claude-sonnet-4-5',
  family: DailySpend['family'] = 'claude'
): DailySpend {
  return {
    date,
    model_name: model,
    family,
    count: 1,
    quota,
    token_used: 0,
    cache_read_tokens: 0,
  }
}

function today(overrides: Partial<TodayStats>): TodayStats {
  return {
    requests: 0,
    failed: 0,
    input_tokens: 0,
    output_tokens: 0,
    cache_read_tokens: 0,
    quota: 0,
    ...overrides,
  }
}

describe('overview figures', () => {
  test('lastDates crosses month and year boundaries', () => {
    expect(lastDates('2026-01-02', 4)).toEqual([
      '2025-12-30',
      '2025-12-31',
      '2026-01-01',
      '2026-01-02',
    ])
  })

  test('familySeries fills missing days and splits by family', () => {
    const series = familySeries(
      [
        spend('2026-12-02', 30),
        spend('2026-12-02', 5, 'gpt-5', 'gpt'),
        spend('2026-11-30', 7, 'gemini-2.5-pro', 'gemini'),
        spend('2026-11-01', 999), // outside the window
      ],
      '2026-12-02',
      3
    )
    expect(series).toEqual([
      { date: '2026-11-30', claude: 0, gpt: 0, gemini: 7, other: 0 },
      { date: '2026-12-01', claude: 0, gpt: 0, gemini: 0, other: 0 },
      { date: '2026-12-02', claude: 30, gpt: 5, gemini: 0, other: 0 },
    ])
  })

  test('daysOfBalance divides by the 7-day average and stays null without spend', () => {
    const daily = [
      spend('2026-12-02', 40),
      spend('2026-11-28', 30),
      spend('2026-11-26', 70), // first of the 7 days
      spend('2026-11-25', 1000), // 8 days ago, ignored
    ]
    // 140 over 7 days = 20 a day
    expect(daysOfBalance(370, daily, '2026-12-02')).toBe(18)
    expect(daysOfBalance(370, [], '2026-12-02')).toBeNull()
    expect(daysOfBalance(-5, daily, '2026-12-02')).toBe(0)
  })

  test('compareWithLastMonth uses the same days of last month', () => {
    const daily = [
      spend('2026-12-01', 50),
      spend('2026-12-02', 42),
      spend('2026-11-01', 60),
      spend('2026-11-02', 40),
      spend('2026-11-03', 500), // after the same period
    ]
    expect(compareWithLastMonth(daily, '2026-12-02')).toEqual({
      current: 92,
      previous: 100,
      change: -0.08,
    })
  })

  test('compareWithLastMonth clamps to a shorter last month and handles January', () => {
    const march = compareWithLastMonth(
      [spend('2026-02-28', 10), spend('2026-03-31', 20)],
      '2026-03-31'
    )
    expect(march).toEqual({ current: 20, previous: 10, change: 1 })
    const january = compareWithLastMonth(
      [spend('2025-12-05', 10), spend('2026-01-05', 5)],
      '2026-01-05'
    )
    expect(january.change).toBe(-0.5)
    expect(
      compareWithLastMonth([spend('2026-12-01', 5)], '2026-12-02').change
    ).toBeNull()
  })

  test('monthByModel sums this month per model, largest first', () => {
    expect(
      monthByModel(
        [
          spend('2026-12-01', 5, 'gpt-5', 'gpt'),
          spend('2026-12-02', 8),
          spend('2026-12-01', 4),
          spend('2026-11-30', 100, 'gpt-5', 'gpt'),
        ],
        '2026-12-02'
      )
    ).toEqual([
      { model: 'claude-sonnet-4-5', quota: 12 },
      { model: 'gpt-5', quota: 5 },
    ])
  })

  test('success and cache rates are null without traffic', () => {
    expect(successRate(today({ requests: 200, failed: 1 }))).toBe(0.995)
    expect(successRate(today({}))).toBeNull()
    expect(
      cacheHitRate(today({ input_tokens: 1000, cache_read_tokens: 610 }))
    ).toBe(0.61)
    expect(cacheHitRate(today({}))).toBeNull()
  })
})

describe('billing breakdown', () => {
  const quotaPerUnit = 500_000

  test('anthropic usage itemizes input, cache read, cache write and output', () => {
    // 3 USD/M input, 0.3 cache read, 3.75 cache write, 15 output; group 1.5
    const breakdown = buildBillingBreakdown(
      { prompt_tokens: 1000, completion_tokens: 2000, quota: 26_475 },
      {
        claude: true,
        model_ratio: 1.5,
        completion_ratio: 5,
        cache_ratio: 0.1,
        cache_creation_ratio: 1.25,
        cache_tokens: 10_000,
        cache_creation_tokens: 2000,
        group_ratio: 1.5,
      },
      quotaPerUnit
    )
    expect(breakdown?.mode).toBe('per-token')
    expect(
      breakdown?.lines.map((l) => [l.kind, l.quantity, l.unitPriceUSD])
    ).toEqual([
      ['input', 1000, 3],
      ['cache-read', 10_000, expect.closeTo(0.3, 10)],
      ['cache-write', 2000, 3.75],
      ['output', 2000, 15],
    ])
    // (0.003 + 0.003 + 0.0075 + 0.03) × 1.5 = 0.06525 USD
    expect(breakdown?.computedUSD).toBeCloseTo(0.06525, 10)
    expect(breakdown?.chargedUSD).toBeCloseTo(0.05295, 10)
    expect(breakdown?.differs).toBe(true)
  })

  test('openai usage takes cached tokens out of the plain input', () => {
    const breakdown = buildBillingBreakdown(
      { prompt_tokens: 1000, completion_tokens: 100, quota: 625 },
      {
        model_ratio: 0.625,
        completion_ratio: 8,
        cache_ratio: 0.1,
        cache_tokens: 600,
        group_ratio: 1,
      },
      quotaPerUnit
    )
    expect(breakdown?.lines.map((l) => [l.kind, l.quantity])).toEqual([
      ['input', 400],
      ['cache-read', 600],
      ['output', 100],
    ])
    // 400×1.25 + 600×0.125 + 100×10 = 1575 per million = 0.001575 USD
    expect(breakdown?.computedUSD).toBeCloseTo(0.001575, 10)
  })

  test('user exclusive ratio wins over the group ratio; per-call uses the model price', () => {
    const breakdown = buildBillingBreakdown(
      { prompt_tokens: 0, completion_tokens: 0, quota: 40_000 },
      { model_price: 0.1, group_ratio: 1, user_group_ratio: 0.8 },
      quotaPerUnit
    )
    expect(breakdown?.mode).toBe('per-call')
    expect(breakdown?.groupRatio).toBe(0.8)
    expect(breakdown?.computedUSD).toBeCloseTo(0.08, 10)
    expect(breakdown?.differs).toBe(false)
  })

  test('tiered expressions are not itemized and missing data gives null', () => {
    expect(
      buildBillingBreakdown(
        { prompt_tokens: 1, completion_tokens: 1, quota: 1 },
        { billing_mode: 'tiered_expr' },
        quotaPerUnit
      )?.mode
    ).toBe('dynamic')
    expect(
      buildBillingBreakdown(
        { prompt_tokens: 1, completion_tokens: 1, quota: 1 },
        null,
        quotaPerUnit
      )
    ).toBeNull()
  })
})

describe('usage CSV', () => {
  const t = (key: string) => key
  const base = {
    id: 1,
    user_id: 2,
    created_at: 1_796_220_000,
    content: '',
    username: 'demo',
    token_name: '=cmd|calc',
    model_name: 'claude-sonnet-4-5',
    quota: 206_000,
    prompt_tokens: 48_210,
    completion_tokens: 1204,
    use_time: 6,
    is_stream: true,
    channel: 1,
    channel_name: '',
    token_id: 3,
    group: 'default',
    ip: '',
    other: '{"cache_tokens":41900}',
    request_id: 'req-1',
    upstream_request_id: '',
  } satisfies Omit<UsageLog, 'type'>

  test('a successful request carries tokens and the charge in display units', () => {
    expect(
      usageCsvRow(
        { ...base, type: 2 },
        t,
        () => '12-02 21:14',
        (q) => q / 500_000
      )
    ).toEqual([
      '12-02 21:14',
      'claude-sonnet-4-5',
      '=cmd|calc',
      '48210',
      '41900',
      '1204',
      '6',
      '0.412',
      'Succeeded',
      'req-1',
    ])
  })

  test('a failed request shows no tokens and is charged 0', () => {
    const row = usageCsvRow(
      { ...base, type: 5, quota: 0 },
      t,
      () => 'x',
      (q) => q
    )
    expect(row.slice(3, 9)).toEqual([
      '',
      '',
      '',
      '6',
      '0',
      'Failed · not charged',
    ])
  })
})

describe('conversation history', () => {
  const turn = (id: string, extra: Partial<ChatTurn> = {}): ChatTurn => ({
    id,
    role: 'assistant',
    content: 'x',
    createdAt: 0,
    ...extra,
  })
  const thread = (id: string, updatedAt: number, turns = [turn(id)]) => ({
    id,
    title: id,
    model: 'claude-sonnet-4-5',
    createdAt: updatedAt,
    updatedAt,
    turns,
  })

  test('groups by local day: today, yesterday, previous 7 days, earlier', () => {
    const now = new Date(2026, 11, 2, 15, 0)
    const at = (d: number, h = 9, month = 11) =>
      new Date(2026, month, d, h).getTime()
    const groups = groupThreads(
      [
        thread('old', at(20, 9, 10)),
        thread('week', at(28, 9, 10)),
        thread('yesterday', at(1, 23)),
        thread('today-early', at(2, 0)),
        thread('today-late', at(2, 14)),
      ],
      now
    )
    expect(groups.map((g) => [g.key, g.threads.map((t) => t.id)])).toEqual([
      ['today', ['today-late', 'today-early']],
      ['yesterday', ['yesterday']],
      ['week', ['week']],
      ['older', ['old']],
    ])
  })

  test('saved history drops malformed entries and empty or excess conversations', () => {
    const many = Array.from({ length: MAX_THREADS + 5 }, (_, i) =>
      thread(`t${i}`, i)
    )
    const saved = JSON.parse(
      serializeThreads([...many, thread('empty', 9999, [])])
    ) as { id: string }[]
    expect(saved).toHaveLength(MAX_THREADS)
    expect(saved[0].id).toBe(`t${MAX_THREADS + 4}`)
    expect(saved.some((t) => t.id === 'empty')).toBe(false)

    const parsed = parseThreads(
      JSON.stringify([
        thread('a', 1, [
          turn('ok', { status: 'streaming' }),
          { id: 'bad', role: 'tool' } as unknown as ChatTurn,
        ]),
        { id: 5 },
      ])
    )
    expect(parsed).toHaveLength(1)
    expect(parsed[0].turns).toEqual([turn('ok', { status: 'done' })])
    expect(parseThreads('not json')).toEqual([])
  })

  test('the conversation total adds up charged replies', () => {
    expect(
      threadQuota(
        thread('a', 1, [
          turn('1', { usage: { input: 1, output: 1, quota: 300 } }),
          turn('2'),
          turn('3', { usage: { input: 1, output: 1, quota: 200 } }),
        ])
      )
    ).toBe(500)
    expect(threadQuota(undefined)).toBe(0)
  })
})

describe('partner first top-up offer', () => {
  const tiers = [
    { min_amount: 100, bonus: 30 },
    { min_amount: 1000, bonus: 300 },
  ]

  test.each([
    [99, 0],
    [100, 30],
    [150, 30],
    [999, 30],
    [1000, 300],
    [5000, 300],
  ])(
    'a top-up of %i gets the highest reached tier only: %i',
    (amount, bonus) => {
      expect(partnerTierBonus(tiers, amount)).toBe(bonus)
    }
  )

  test('no tiers means no bonus', () => {
    expect(partnerTierBonus(undefined, 1000)).toBe(0)
    expect(partnerTierBonus([], 1000)).toBe(0)
  })

  test('credited amount adds the stored bonus quota to the top-up', () => {
    expect(
      creditedOf({ amount: 100, bonus_quota: 30 * 500_000 }, 500_000, 1)
    ).toEqual({ total: 130, bonus: 30 })
    expect(creditedOf({ amount: 150, bonus_quota: 0 }, 500_000, 1)).toEqual({
      total: 150,
      bonus: 0,
    })
  })
})

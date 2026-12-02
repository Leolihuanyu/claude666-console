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
import type { DailySpend, ModelFamily, TodayStats } from '../types'

/** Spend of one day split by family, in quota units. */
export type FamilyDay = { date: string } & Record<ModelFamily, number>

function shiftDate(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number)
  const shifted = new Date(Date.UTC(y, m - 1, d + days))
  return shifted.toISOString().slice(0, 10)
}

/** The `count` dates ending with `today` (YYYY-MM-DD), oldest first. */
export function lastDates(today: string, count: number): string[] {
  return Array.from({ length: count }, (_, i) =>
    shiftDate(today, i - count + 1)
  )
}

/** Daily spend per family over the `days` days ending today, gaps as zero. */
export function familySeries(
  daily: DailySpend[],
  today: string,
  days: number
): FamilyDay[] {
  const byDate = new Map<string, FamilyDay>(
    lastDates(today, days).map((date) => [
      date,
      { date, claude: 0, gpt: 0, gemini: 0, other: 0 },
    ])
  )
  for (const row of daily) {
    const day = byDate.get(row.date)
    if (day) day[row.family] += row.quota
  }
  return [...byDate.values()]
}

function sumBetween(daily: DailySpend[], from: string, to: string): number {
  let total = 0
  for (const row of daily) {
    if (row.date >= from && row.date <= to) total += row.quota
  }
  return total
}

/**
 * Whole days the balance lasts at the average daily spend of the last 7 days
 * (today included). Null when nothing was spent, so the page says nothing
 * rather than "forever".
 */
export function daysOfBalance(
  balance: number,
  daily: DailySpend[],
  today: string
): number | null {
  const spent = sumBetween(daily, shiftDate(today, -6), today)
  if (spent <= 0) return null
  return Math.max(0, Math.floor(balance / (spent / 7)))
}

export interface MonthComparison {
  /** Spend from the 1st of this month through today. */
  current: number
  /** Spend over the same days of last month (clamped to its length). */
  previous: number
  /** (current - previous) / previous, or null without spend last month. */
  change: number | null
}

/**
 * This month so far against the same period of last month: with today the
 * 31st and last month 30 days long, last month counts in full.
 */
export function compareWithLastMonth(
  daily: DailySpend[],
  today: string
): MonthComparison {
  const [y, m, d] = today.split('-').map(Number)
  const monthStart = `${today.slice(0, 7)}-01`
  const prevYear = m === 1 ? y - 1 : y
  const prevMonth = m === 1 ? 12 : m - 1
  const prevLength = new Date(Date.UTC(prevYear, prevMonth, 0)).getUTCDate()
  const prefix = `${prevYear}-${String(prevMonth).padStart(2, '0')}`
  const prevStart = `${prefix}-01`
  const prevEnd = `${prefix}-${String(Math.min(d, prevLength)).padStart(2, '0')}`

  const current = sumBetween(daily, monthStart, today)
  const previous = sumBetween(daily, prevStart, prevEnd)
  return {
    current,
    previous,
    change: previous > 0 ? (current - previous) / previous : null,
  }
}

/** This month's spend per model, largest first. */
export function monthByModel(
  daily: DailySpend[],
  today: string
): { model: string; quota: number }[] {
  const monthStart = `${today.slice(0, 7)}-01`
  const totals = new Map<string, number>()
  for (const row of daily) {
    if (row.date < monthStart || row.date > today) continue
    totals.set(row.model_name, (totals.get(row.model_name) ?? 0) + row.quota)
  }
  return [...totals.entries()]
    .map(([model, quota]) => ({ model, quota }))
    .filter((row) => row.quota > 0)
    .sort((a, b) => b.quota - a.quota)
}

/** Share of today's requests that succeeded, or null without requests. */
export function successRate(today: TodayStats): number | null {
  if (today.requests <= 0) return null
  return (today.requests - today.failed) / today.requests
}

/** Share of today's input tokens read from cache, or null without input. */
export function cacheHitRate(today: TodayStats): number | null {
  if (today.input_tokens <= 0) return null
  return Math.min(1, today.cache_read_tokens / today.input_tokens)
}

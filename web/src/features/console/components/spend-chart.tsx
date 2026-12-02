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
import { useTranslation } from 'react-i18next'

import type { FamilyDay } from '../lib/overview'
import type { ConsoleFormat } from '../lib/use-console-format'

/** Stack order bottom-up and colors, as in the console design. */
const FAMILY_SERIES = [
  { key: 'claude', label: 'Claude', color: 'var(--foreground)' },
  { key: 'gpt', label: 'GPT', color: 'var(--gold)' },
  { key: 'gemini', label: 'Gemini', color: 'var(--neutral)' },
  { key: 'other', labelKey: 'Other', color: 'var(--hairline)' },
] as const

const WIDTH = 700
const HEIGHT = 170
const TOP = 16

/** Rounds the axis maximum up to 1, 2 or 5 × a power of ten. */
function niceMax(value: number): number {
  if (value <= 0) return 1
  const power = 10 ** Math.floor(Math.log10(value))
  const step = [1, 2, 5, 10].find((m) => m * power >= value) ?? 10
  return step * power
}

/**
 * Stacked daily spend by family. A plain SVG instead of VChart: the design is
 * a static 14-bar stack with hairline grid lines; a <title> per bar gives the
 * day's numbers on hover and to screen readers.
 */
export function SpendChart(props: {
  days: FamilyDay[]
  format: ConsoleFormat
}) {
  const { t } = useTranslation()
  const amounts = props.days.map((day) =>
    FAMILY_SERIES.map((series) => props.format.amountOf(day[series.key]))
  )
  const max = niceMax(
    Math.max(0, ...amounts.map((a) => a.reduce((s, v) => s + v, 0)))
  )
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * max)
  const slot = WIDTH / Math.max(1, props.days.length)
  const barWidth = slot * 0.56

  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${HEIGHT + 34}`}
      className='h-auto w-full'
      role='img'
      aria-label={t('Daily spend over the last {{days}} days', {
        days: props.days.length,
      })}
    >
      {ticks.map((tick) => {
        const y = TOP + HEIGHT - (tick / max) * HEIGHT
        return (
          <g key={tick}>
            <line x1={0} x2={WIDTH} y1={y} y2={y} stroke='var(--hairline)' />
            {tick > 0 ? (
              <text
                x={WIDTH}
                y={y - 4}
                textAnchor='end'
                fontSize={10}
                fill='var(--neutral)'
                className='num'
              >
                {props.format.integer(tick)}
              </text>
            ) : null}
          </g>
        )
      })}
      {props.days.map((day, i) => {
        const x = i * slot + (slot - barWidth) / 2
        let y = TOP + HEIGHT
        const total = amounts[i].reduce((s, v) => s + v, 0)
        const label = `${day.date} · ${props.format.amount(
          FAMILY_SERIES.reduce((s, series) => s + day[series.key], 0)
        )} ${props.format.unit}`
        return (
          <g key={day.date}>
            <title>{label}</title>
            {total === 0 ? (
              <rect
                x={x}
                y={y - 1}
                width={barWidth}
                height={1}
                fill='var(--hairline)'
              />
            ) : null}
            {FAMILY_SERIES.map((series, j) => {
              const h = (amounts[i][j] / max) * HEIGHT
              if (h <= 0) return null
              y -= h
              return (
                <rect
                  key={series.key}
                  x={x}
                  y={y}
                  width={barWidth}
                  height={h}
                  fill={series.color}
                />
              )
            })}
            {i % 2 === props.days.length % 2 ? null : (
              <text
                x={x + barWidth / 2}
                y={HEIGHT + 30}
                textAnchor='middle'
                fontSize={11}
                fill='var(--neutral)'
                className='num'
              >
                {day.date.slice(5)}
              </text>
            )}
          </g>
        )
      })}
    </svg>
  )
}

/** Legend row matching FAMILY_SERIES. */
export function SpendLegend() {
  const { t } = useTranslation()
  return (
    <span className='flex flex-wrap gap-x-3.5 gap-y-1 text-xs font-normal'>
      {FAMILY_SERIES.map((series) => (
        <span key={series.key} className='inline-flex items-center'>
          <i
            aria-hidden='true'
            className='me-1.5 inline-block size-2 rounded-[2px]'
            style={{ background: series.color }}
          />
          {'label' in series ? series.label : t(series.labelKey)}
        </span>
      ))}
    </span>
  )
}

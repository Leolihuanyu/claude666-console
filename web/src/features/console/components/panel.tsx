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
import type { ReactNode } from 'react'

import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

/**
 * A console panel: white card with a quiet label row, as in the console
 * design. Composes Card; the dashboard StatCard carries icons, gradients and
 * sparklines the design leaves out.
 */
export function Panel(props: {
  title?: ReactNode
  action?: ReactNode
  className?: string
  bodyClassName?: string
  children: ReactNode
}) {
  return (
    <Card className={cn('gap-0 rounded-xl px-5 py-4', props.className)}>
      {props.title != null || props.action != null ? (
        <div className='text-muted-foreground mb-3 flex items-center justify-between gap-3 text-[13px] font-medium'>
          <h2 className='min-w-0 truncate'>{props.title}</h2>
          {props.action}
        </div>
      ) : null}
      <div className={cn('min-w-0', props.bodyClassName)}>{props.children}</div>
    </Card>
  )
}

/** A key figure: label, a large light number with its unit, one note line. */
export function Kpi(props: {
  label: ReactNode
  value: ReactNode
  unit?: ReactNode
  note?: ReactNode
  loading?: boolean
}) {
  return (
    <Panel title={props.label}>
      {props.loading ? (
        <Skeleton className='h-9 w-32' />
      ) : (
        <div className='num text-[26px] leading-tight font-light tracking-tight sm:text-[28px]'>
          {props.value}
          {props.unit ? (
            <small className='text-muted-foreground/80 ms-1 text-[13px] font-normal'>
              {props.unit}
            </small>
          ) : null}
        </div>
      )}
      <div className='text-muted-foreground mt-1 min-h-[18px] text-xs'>
        {props.loading ? null : props.note}
      </div>
    </Panel>
  )
}

/** Status dot: green when fine, warm red when not, gray without data. */
export function StatusDot(props: { state: 'ok' | 'degraded' | 'unknown' }) {
  return (
    <i
      aria-hidden='true'
      className={cn(
        'inline-block size-[7px] shrink-0 rounded-full',
        props.state === 'ok' && 'bg-ok',
        props.state === 'degraded' && 'bg-down',
        props.state === 'unknown' && 'bg-neutral'
      )}
    />
  )
}

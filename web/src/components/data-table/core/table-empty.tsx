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
import { Database } from 'lucide-react'
import * as React from 'react'
import { useTranslation } from 'react-i18next'

import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'
import { TableRow, TableCell } from '@/components/ui/table'

type TableEmptyRowProps = {
  colSpan: number
  className?: string
  children: React.ReactNode
}

type EmptyViewportBox = { left: number; width: number }

/**
 * Full-width table row for empty / placeholder content.
 *
 * A colSpan cell is as wide as the whole table, so on a table wider than its
 * scroll container (column min-widths, horizontal scroll) centred content
 * lands off to the right of what the user sees. The content is therefore
 * pinned to the scroll container's visible width with `position: sticky`.
 * Until that width is measured it falls back to the plain full-cell layout.
 */
export function TableEmptyRow(props: TableEmptyRowProps) {
  const cellRef = React.useRef<HTMLTableCellElement>(null)
  const [box, setBox] = React.useState<EmptyViewportBox | null>(null)

  React.useLayoutEffect(() => {
    const cell = cellRef.current
    // Table renders the scroll wrapper as table-container; the split-header
    // view renders its own scroll area as table-scroll.
    const scrollport = cell?.closest<HTMLElement>(
      '[data-slot=table-container],[data-slot=table-scroll]'
    )
    if (!cell || !scrollport) return

    const measure = () => {
      const style = window.getComputedStyle(cell)
      const paddingLeft = Number.parseFloat(style.paddingLeft) || 0
      const paddingRight = Number.parseFloat(style.paddingRight) || 0
      const width = scrollport.clientWidth - paddingLeft - paddingRight
      setBox(width > 0 ? { left: paddingLeft, width } : null)
    }

    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(scrollport)
    return () => observer.disconnect()
  }, [])

  return (
    <TableRow>
      <TableCell
        ref={cellRef}
        colSpan={props.colSpan}
        className={props.className}
      >
        <div
          data-slot='table-empty-viewport'
          style={
            box
              ? { position: 'sticky', left: box.left, width: box.width }
              : undefined
          }
        >
          {props.children}
        </div>
      </TableCell>
    </TableRow>
  )
}

interface TableEmptyProps {
  /**
   * Number of columns to span
   */
  colSpan: number
  /**
   * Custom title for empty state
   * @default 'No Data'
   */
  title?: string
  /**
   * Custom description for empty state
   * @default 'No records found. Try adjusting your filters.'
   */
  description?: string
  /**
   * Custom icon component
   * @default Database icon
   */
  icon?: React.ReactNode
  /**
   * Additional content to display (e.g., buttons)
   */
  children?: React.ReactNode
}

/**
 * Generic table empty state component
 * Displays a centered empty state message when table has no data
 */
export function TableEmpty({
  colSpan,
  title,
  description,
  icon,
  children,
}: TableEmptyProps) {
  const { t } = useTranslation()
  const resolvedTitle = title ?? t('No Data')
  const resolvedDescription =
    description ?? t('No records found. Try adjusting your filters.')
  return (
    <TableEmptyRow colSpan={colSpan} className='h-[400px] p-0'>
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant='icon'>
            {icon || <Database className='size-6' />}
          </EmptyMedia>
          <EmptyTitle>{resolvedTitle}</EmptyTitle>
          <EmptyDescription>{resolvedDescription}</EmptyDescription>
        </EmptyHeader>
        {children}
      </Empty>
    </TableEmptyRow>
  )
}

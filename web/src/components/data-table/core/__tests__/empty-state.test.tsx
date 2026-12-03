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
import { getCoreRowModel, useReactTable } from '@tanstack/react-table'
import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { StaticDataTable } from '../../static/static-data-table'
import { DataTableView } from '../data-table-view'

type Row = { id: number; name: string }

const VISIBLE_WIDTH = 600

// jsdom has no layout: give every table scroll container a fixed visible
// width so the empty state has something to size itself against.
beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(
    function (this: HTMLElement) {
      const slot = this.dataset.slot
      return slot === 'table-container' || slot === 'table-scroll'
        ? VISIBLE_WIDTH
        : 0
    }
  )
})

afterEach(() => {
  vi.restoreAllMocks()
})

function WideTable(props: { rows: Row[]; splitHeader?: boolean }) {
  const table = useReactTable<Row>({
    data: props.rows,
    columns: [
      { accessorKey: 'id', header: 'ID', size: 900 },
      { accessorKey: 'name', header: 'Name', size: 900 },
    ],
    getCoreRowModel: getCoreRowModel(),
  })
  return (
    <DataTableView
      table={table}
      applyHeaderSize
      splitHeader={props.splitHeader}
      emptyTitle='Nothing here'
    />
  )
}

function getViewport(text: string) {
  return screen.getByText(text).closest('[data-slot=table-empty-viewport]')
}

// The content box is the visible width minus the empty cell's own padding,
// starting at the cell's left padding.
function expectedViewportStyle(viewport: Element | null) {
  const cell = viewport?.closest('td')
  if (!cell) throw new Error('empty state is not inside a table cell')
  const style = window.getComputedStyle(cell)
  const paddingLeft = Number.parseFloat(style.paddingLeft) || 0
  const paddingRight = Number.parseFloat(style.paddingRight) || 0
  return {
    position: 'sticky',
    left: `${paddingLeft}px`,
    width: `${VISIBLE_WIDTH - paddingLeft - paddingRight}px`,
  }
}

it('pins the data table empty state to the visible width when the table is wider than its container', () => {
  render(<WideTable rows={[]} />)

  const viewport = getViewport('Nothing here')
  expect(viewport).toHaveStyle(expectedViewportStyle(viewport))
})

it('pins the empty state to the visible width of a split-header scroll area', () => {
  render(<WideTable rows={[]} splitHeader />)

  const viewport = getViewport('Nothing here')
  expect(viewport).toHaveStyle(expectedViewportStyle(viewport))
})

it('pins the static table empty content to the visible width', () => {
  render(
    <StaticDataTable<Row>
      columns={[
        { id: 'id', header: 'ID', cell: (row) => row.id },
        { id: 'name', header: 'Name', cell: (row) => row.name },
      ]}
      data={[]}
      emptyContent='No partners yet'
    />
  )

  const viewport = getViewport('No partners yet')
  expect(viewport).toHaveStyle(expectedViewportStyle(viewport))
})

it('renders data rows without an empty-state viewport when the table has data', () => {
  render(<WideTable rows={[{ id: 1, name: 'alpha' }]} />)

  expect(screen.getByText('alpha')).toBeVisible()
  expect(document.querySelector('[data-slot=table-empty-viewport]')).toBeNull()
})

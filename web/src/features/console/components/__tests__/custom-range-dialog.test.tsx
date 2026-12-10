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
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'

import { CustomRangeDialog } from '../custom-range-dialog'

afterEach(cleanup)

function renderDialog(onApply = vi.fn()) {
  render(
    <CustomRangeDialog
      open
      onOpenChange={vi.fn()}
      initial={{
        start: new Date(2026, 11, 1),
        end: new Date(2026, 11, 8, 23, 59),
      }}
      maxDays={30}
      onApply={onApply}
    />
  )
  return {
    start: screen.getByLabelText('Start Time'),
    end: screen.getByLabelText('End Time'),
    confirm: screen.getByRole('button', { name: 'Confirm' }),
  }
}

it('confirming the initial range applies it as local dates', async () => {
  const onApply = vi.fn()
  const view = renderDialog(onApply)

  expect(view.start).toHaveValue('2026-12-01T00:00')
  await userEvent.click(view.confirm)

  expect(onApply).toHaveBeenCalledWith({
    start: new Date(2026, 11, 1),
    end: new Date(2026, 11, 8, 23, 59),
  })
})

it('end before start shows an error and disables confirm', () => {
  const view = renderDialog()

  fireEvent.change(view.end, { target: { value: '2026-11-30T00:00' } })

  expect(screen.getByRole('alert')).toHaveTextContent(
    'End time must be after start time'
  )
  expect(view.end).toHaveAttribute('aria-invalid', 'true')
  expect(view.confirm).toBeDisabled()
})

it('a range longer than the limit names the limit and disables confirm', () => {
  const view = renderDialog()

  fireEvent.change(view.start, { target: { value: '2026-10-01T00:00' } })

  expect(screen.getByRole('alert')).toHaveTextContent(
    'The time range cannot exceed 30 days'
  )
  expect(view.confirm).toBeDisabled()
})

it('an end after now is refused as future', () => {
  const view = renderDialog()

  fireEvent.change(view.end, { target: { value: '2999-01-01T00:00' } })

  expect(screen.getByRole('alert')).toHaveTextContent(
    'The end time cannot be in the future'
  )
  expect(view.confirm).toBeDisabled()
})

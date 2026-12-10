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
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Dialog } from '@/components/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import dayjs from '@/lib/dayjs'

import { type CustomRange, customRangeError } from '../lib/usage-range'

const INPUT_FORMAT = 'YYYY-MM-DDTHH:mm'

function parseInput(value: string): Date | null {
  if (!value) return null
  // datetime-local values are ISO local times, which dayjs parses natively.
  const date = dayjs(value)
  return date.isValid() ? date.toDate() : null
}

/**
 * Asks for a custom usage time range to the minute, in local time. It opens
 * from the time-range select, which has no trigger of its own to anchor the
 * popover of `CompactDateTimeRangePicker`, and that picker's presets would
 * repeat the select's options.
 */
export function CustomRangeDialog(props: {
  open: boolean
  onOpenChange: (open: boolean) => void
  initial: CustomRange
  maxDays: number
  onApply: (range: CustomRange) => void
}) {
  const { t } = useTranslation()
  const [wasOpen, setWasOpen] = useState(props.open)
  const [draftStart, setDraftStart] = useState(() =>
    dayjs(props.initial.start).format(INPUT_FORMAT)
  )
  const [draftEnd, setDraftEnd] = useState(() =>
    dayjs(props.initial.end).format(INPUT_FORMAT)
  )

  // Each opening starts again from the range in effect.
  if (props.open !== wasOpen) {
    setWasOpen(props.open)
    if (props.open) {
      setDraftStart(dayjs(props.initial.start).format(INPUT_FORMAT))
      setDraftEnd(dayjs(props.initial.end).format(INPUT_FORMAT))
    }
  }

  const start = parseInput(draftStart)
  const end = parseInput(draftEnd)
  const now = new Date()
  const error =
    start && end ? customRangeError({ start, end }, now, props.maxDays) : null
  let errorText: string | null = null
  if (error === 'end-before-start') {
    errorText = t('End time must be after start time')
  } else if (error === 'future') {
    errorText = t('The end time cannot be in the future')
  } else if (error === 'too-long') {
    errorText = t('The time range cannot exceed {{days}} days', {
      days: props.maxDays,
    })
  }
  const nowInput = dayjs(now).format(INPUT_FORMAT)

  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={t('Custom time range')}
      description={t(
        'Times are in your local time zone. The range can be up to {{days}} days.',
        { days: props.maxDays }
      )}
      contentClassName='sm:max-w-md'
      footer={
        <>
          <Button variant='outline' onClick={() => props.onOpenChange(false)}>
            {t('Cancel')}
          </Button>
          <Button
            disabled={!start || !end || error !== null}
            onClick={() => {
              if (!start || !end) return
              props.onApply({ start, end })
              props.onOpenChange(false)
            }}
          >
            {t('Confirm')}
          </Button>
        </>
      }
    >
      <div className='flex flex-col gap-3'>
        <div className='grid gap-3 sm:grid-cols-2'>
          <div className='flex flex-col gap-1.5'>
            <Label htmlFor='usage-range-start'>{t('Start Time')}</Label>
            <Input
              id='usage-range-start'
              type='datetime-local'
              value={draftStart}
              max={nowInput}
              aria-invalid={
                error === 'end-before-start' || error === 'too-long'
              }
              onChange={(event) => setDraftStart(event.target.value)}
              className='num'
            />
          </div>
          <div className='flex flex-col gap-1.5'>
            <Label htmlFor='usage-range-end'>{t('End Time')}</Label>
            <Input
              id='usage-range-end'
              type='datetime-local'
              value={draftEnd}
              max={nowInput}
              aria-invalid={error !== null}
              onChange={(event) => setDraftEnd(event.target.value)}
              className='num'
            />
          </div>
        </div>
        {errorText ? (
          <p role='alert' className='text-destructive text-sm'>
            {errorText}
          </p>
        ) : null}
      </div>
    </Dialog>
  )
}

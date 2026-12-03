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
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { getTopUpResult } from '../../api'
import type { TopUpResult } from '../first-topup'
import { usePaymentReturn } from '../use-payment-return'

vi.mock('../../api', () => ({ getTopUpResult: vi.fn() }))

const mockedResult = vi.mocked(getTopUpResult)

function result(status: TopUpResult['status']): TopUpResult {
  return {
    trade_no: 'USR1NOabc',
    status,
    amount: 100,
    money: 100,
    bonus_quota: status === 'success' ? 15_000_000 : 0,
  }
}

function handlers() {
  return {
    onSuccess: vi.fn(),
    onPending: vi.fn(),
    onUnknown: vi.fn(),
    onConsumed: vi.fn(),
  }
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
  vi.clearAllMocks()
})

it('does nothing without an order number', async () => {
  const h = handlers()
  renderHook(() => usePaymentReturn(undefined, h))
  await act(async () => {
    await vi.runAllTimersAsync()
  })
  expect(mockedResult).not.toHaveBeenCalled()
  expect(h.onConsumed).not.toHaveBeenCalled()
})

it('reports a credited order once and drops the order number from the URL', async () => {
  mockedResult.mockResolvedValue(result('success'))
  const h = handlers()
  const { rerender } = renderHook(({ order }) => usePaymentReturn(order, h), {
    initialProps: { order: 'USR1NOabc' as string | undefined },
  })
  await act(async () => {
    await vi.runAllTimersAsync()
  })
  // The page navigates the parameter away; that must not ask again.
  rerender({ order: undefined })
  await act(async () => {
    await vi.runAllTimersAsync()
  })

  expect(mockedResult).toHaveBeenCalledTimes(1)
  expect(mockedResult).toHaveBeenCalledWith('USR1NOabc')
  expect(h.onConsumed).toHaveBeenCalledTimes(1)
  expect(h.onSuccess).toHaveBeenCalledTimes(1)
  expect(h.onSuccess).toHaveBeenCalledWith(result('success'))
  expect(h.onPending).not.toHaveBeenCalled()
  expect(h.onUnknown).not.toHaveBeenCalled()
})

it('polls a pending order every 3 seconds until it is credited', async () => {
  mockedResult
    .mockResolvedValueOnce(result('pending'))
    .mockResolvedValueOnce(result('pending'))
    .mockResolvedValueOnce(result('success'))
  const h = handlers()
  renderHook(() => usePaymentReturn('USR1NOabc', h))

  await act(async () => {
    await vi.advanceTimersByTimeAsync(0)
  })
  expect(h.onPending).toHaveBeenCalledTimes(1)
  await act(async () => {
    await vi.advanceTimersByTimeAsync(2_999)
  })
  expect(mockedResult).toHaveBeenCalledTimes(1)
  await act(async () => {
    await vi.advanceTimersByTimeAsync(6_001)
  })

  expect(mockedResult).toHaveBeenCalledTimes(3)
  expect(h.onPending).toHaveBeenCalledTimes(1)
  expect(h.onSuccess).toHaveBeenCalledTimes(1)
  expect(h.onUnknown).not.toHaveBeenCalled()
})

it('gives up after 60 seconds of pending', async () => {
  mockedResult.mockResolvedValue(result('pending'))
  const h = handlers()
  renderHook(() => usePaymentReturn('USR1NOabc', h))

  await act(async () => {
    await vi.advanceTimersByTimeAsync(61_000)
  })

  expect(h.onUnknown).toHaveBeenCalledTimes(1)
  expect(h.onSuccess).not.toHaveBeenCalled()
  // 0 s, 3 s, …, 60 s: polling stops once a minute has passed.
  expect(mockedResult.mock.calls.length).toBeLessThanOrEqual(21)
  await act(async () => {
    await vi.advanceTimersByTimeAsync(30_000)
  })
  expect(h.onUnknown).toHaveBeenCalledTimes(1)
})

it.each([['failed'], ['not_found']] as const)(
  'tells the user to contact support when the order is %s',
  async (status) => {
    mockedResult.mockResolvedValue(result(status))
    const h = handlers()
    renderHook(() => usePaymentReturn('USR1NOabc', h))
    await act(async () => {
      await vi.runAllTimersAsync()
    })
    expect(h.onUnknown).toHaveBeenCalledTimes(1)
    expect(h.onPending).not.toHaveBeenCalled()
  }
)

it('treats a failed lookup like an unknown result', async () => {
  mockedResult.mockRejectedValue(new Error('network'))
  const h = handlers()
  renderHook(() => usePaymentReturn('USR1NOabc', h))
  await act(async () => {
    await vi.runAllTimersAsync()
  })
  expect(h.onUnknown).toHaveBeenCalledTimes(1)
})

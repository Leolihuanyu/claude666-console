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
import { useEffect, useRef } from 'react'

import { getTopUpResult } from '../api'
import {
  PAYMENT_POLL_INTERVAL_MS,
  PAYMENT_POLL_LIMIT_MS,
  type TopUpResult,
} from './first-topup'

export type PaymentReturnHandlers = {
  /** The order is credited. */
  onSuccess: (result: TopUpResult) => void
  /** The order is still pending on the first look; polling continues. */
  onPending: () => void
  /** Failed, not found, unreadable, or still pending after the poll limit. */
  onUnknown: () => void
  /** Called once the order number has been read, to drop it from the URL. */
  onConsumed: () => void
}

/**
 * After the Alipay cashier sends the browser back with `?paid=<trade_no>`,
 * look the order up (own orders only) and report how it ended exactly once:
 * a pending order is polled every 3 s for up to 60 s.
 */
export function usePaymentReturn(
  tradeNo: string | undefined,
  handlers: PaymentReturnHandlers
) {
  // The URL loses the order number right away, so the first value is kept.
  const orderRef = useRef(tradeNo)
  const handlersRef = useRef(handlers)
  handlersRef.current = handlers

  useEffect(() => {
    const order = orderRef.current
    if (!order) return
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const startedAt = Date.now()
    handlersRef.current.onConsumed()

    const check = async (first: boolean) => {
      let result: TopUpResult | null = null
      try {
        result = await getTopUpResult(order)
      } catch {
        result = null
      }
      if (cancelled) return
      if (result?.status === 'success') {
        handlersRef.current.onSuccess(result)
        return
      }
      const waited = Date.now() - startedAt
      if (result?.status === 'pending' && waited < PAYMENT_POLL_LIMIT_MS) {
        if (first) handlersRef.current.onPending()
        timer = setTimeout(() => void check(false), PAYMENT_POLL_INTERVAL_MS)
        return
      }
      handlersRef.current.onUnknown()
    }
    void check(true)

    return () => {
      cancelled = true
      if (timer) clearTimeout(timer)
    }
  }, [])
}

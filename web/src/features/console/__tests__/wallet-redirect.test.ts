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
import { isRedirect } from '@tanstack/react-router'
import { expect, it } from 'vitest'

import { Route } from '@/routes/_authenticated/wallet/index'

function redirectOf(search: { paid?: string; show_history?: boolean }) {
  try {
    // oxlint-disable-next-line typescript/no-explicit-any -- beforeLoad receives the full router context; only search matters here
    ;(Route.options.beforeLoad as (ctx: any) => void)({ search })
  } catch (error) {
    if (isRedirect(error)) return error.options
    throw error
  }
  return undefined
}

it('an old /wallet link redirects to the top-up and billing page', () => {
  expect(redirectOf({ show_history: true })).toMatchObject({
    to: '/billing',
    search: {},
    replace: true,
  })
})

it('the Alipay return keeps its order number on the way to /billing', () => {
  expect(redirectOf({ paid: 'USR1NOabc' })).toMatchObject({
    to: '/billing',
    search: { paid: 'USR1NOabc' },
  })
})

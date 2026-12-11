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
import { createFileRoute, redirect } from '@tanstack/react-router'
import { z } from 'zod'

const walletSearchSchema = z.object({
  show_history: z.boolean().optional(),
  paid: z.string().max(255).optional(),
})

// Claude服务站: upstream's wallet is replaced by the customer top-up page
// (钱包与账单), which also holds the referral program. Old links, including
// /api/alipay/return's ?paid=<trade_no>, land there.
export const Route = createFileRoute('/_authenticated/wallet/')({
  validateSearch: walletSearchSchema,
  beforeLoad: ({ search }) => {
    throw redirect({
      to: '/billing',
      search: search.paid ? { paid: search.paid } : {},
      replace: true,
    })
  },
})

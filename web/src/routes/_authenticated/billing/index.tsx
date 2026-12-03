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
import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'

import { ConsoleBillingPage } from '@/features/console/billing'

const billingSearchSchema = z.object({
  /** Order number the Alipay return sends back, read once for the notice. */
  paid: z.string().max(255).optional(),
})

// Claude服务站: customer top-up and billing (sidebar 充值与账单).
export const Route = createFileRoute('/_authenticated/billing/')({
  component: RouteComponent,
  validateSearch: billingSearchSchema,
})

function RouteComponent() {
  const { paid } = Route.useSearch()
  return <ConsoleBillingPage paidOrder={paid} />
}

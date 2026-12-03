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
import type { TFunction } from 'i18next'
import { z } from 'zod'

import { AFF_CODE_PATTERN, normalizeAffCode } from './format'

// Same bounds as SavePartner in model/partner.go.
export function getPartnerFormSchema(t: TFunction) {
  return z.object({
    user_id: z
      .number({ message: t('Enter a user ID') })
      .int()
      .positive(t('Enter a user ID')),
    commission_rate: z
      .number()
      .min(0, t('Commission rate must be between 0 and 100'))
      .max(100, t('Commission rate must be between 0 and 100')),
    commission_months: z
      .number()
      .int()
      .min(1, t('Commission months must be between 1 and 120'))
      .max(120, t('Commission months must be between 1 and 120')),
    tier_bonus_enabled: z.boolean(),
    enabled: z.boolean(),
    // Counted in characters like the server (utf8.RuneCountInString).
    public_name: z
      .string()
      .trim()
      .refine(
        (value) => [...value].length <= 32,
        t('Display name must be at most 32 characters')
      ),
  })
}

export type PartnerFormValues = z.infer<ReturnType<typeof getPartnerFormSchema>>

export function getAffCodeFormSchema(t: TFunction) {
  return z.object({
    aff_code: z
      .string()
      .refine(
        (value) => AFF_CODE_PATTERN.test(normalizeAffCode(value)),
        t('Invite code must be 3 to 32 letters, digits, underscores or hyphens')
      ),
  })
}

export function getAdjustmentFormSchema(t: TFunction) {
  return z.object({
    month: z.string().regex(/^\d{4}-\d{2}$/, t('Month must look like 2026-01')),
    adjustment: z.number({ message: t('Enter an amount') }),
    remark: z.string().max(255, t('Remark is too long')),
  })
}

export function getPayFormSchema(t: TFunction) {
  return z.object({
    month: z.string().regex(/^\d{4}-\d{2}$/, t('Month must look like 2026-01')),
    paid_on: z
      .string()
      .regex(
        /^\d{4}-\d{2}-\d{2}$/,
        t('Payment date must look like 2026-01-15')
      ),
  })
}

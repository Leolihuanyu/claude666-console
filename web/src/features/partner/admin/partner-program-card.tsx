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
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { z } from 'zod'

import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import {
  getSystemOptions,
  updateSystemOption,
} from '@/features/system-settings/api'
import { handleServerError } from '@/lib/handle-server-error'
import { createServerError } from '@/lib/server-error-message'

const TIERS_KEY = 'PartnerFirstTopUpTiers'
const REFERRAL_KEY = 'PartnerReferralBonusEnabled'
const FIRST_TOPUP_KEY = 'PartnerAlipayFirstTopUpBonusEnabled'

const programQueryKey = ['partner', 'admin', 'program-options'] as const

const programSchema = z.object({
  tiers: z.string(),
  referral: z.boolean(),
  firstTopUp: z.boolean(),
})
type ProgramValues = z.infer<typeof programSchema>

/**
 * Program-wide options of the partner program (root only, since they are
 * system options). The server validates the tier JSON when it is saved.
 */
export function PartnerProgramCard() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const optionsQuery = useQuery({
    queryKey: programQueryKey,
    queryFn: async () => {
      const response = await getSystemOptions()
      if (!response.success) {
        throw createServerError(response, t('Failed to load settings'))
      }
      const value = (key: string) =>
        response.data.find((option) => option.key === key)?.value ?? ''
      return {
        tiers: value(TIERS_KEY),
        referral: value(REFERRAL_KEY) === 'true',
        firstTopUp: value(FIRST_TOPUP_KEY) === 'true',
      }
    },
  })
  const form = useForm<ProgramValues>({
    resolver: zodResolver(programSchema),
    defaultValues: { tiers: '', referral: false, firstTopUp: false },
  })
  useEffect(() => {
    if (optionsQuery.data) form.reset(optionsQuery.data)
  }, [optionsQuery.data, form])

  const saveMutation = useMutation({
    mutationFn: async (values: ProgramValues) => {
      const initial = optionsQuery.data
      const updates: { key: string; value: string }[] = []
      if (values.tiers.trim() !== initial?.tiers.trim()) {
        updates.push({ key: TIERS_KEY, value: values.tiers.trim() || '[]' })
      }
      if (values.referral !== initial?.referral) {
        updates.push({ key: REFERRAL_KEY, value: String(values.referral) })
      }
      if (values.firstTopUp !== initial?.firstTopUp) {
        updates.push({ key: FIRST_TOPUP_KEY, value: String(values.firstTopUp) })
      }
      for (const update of updates) {
        const response = await updateSystemOption(update)
        if (!response.success) {
          throw createServerError(response, t('Failed to save settings'))
        }
      }
    },
    onSuccess: async () => {
      toast.success(t('Settings saved'))
      await queryClient.invalidateQueries({ queryKey: programQueryKey })
    },
    onError: (error: Error) => handleServerError(error),
  })

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('Program settings')}</CardTitle>
      </CardHeader>
      <CardContent>
        <Form {...form}>
          <form
            className='space-y-4'
            onSubmit={(event) =>
              void form.handleSubmit((values) => saveMutation.mutate(values))(
                event
              )
            }
          >
            <FormField
              control={form.control}
              name='tiers'
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('First top-up tiers')}</FormLabel>
                  <FormControl>
                    <Textarea
                      {...field}
                      rows={3}
                      className='font-mono text-xs'
                    />
                  </FormControl>
                  <FormDescription>
                    {t(
                      'JSON in 积分, e.g. [{"min_amount":100,"bonus":30}]. A partner invitee whose first paid top-up reaches min_amount gets bonus; only the highest reached tier applies. [] turns it off.'
                    )}
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name='referral'
              render={({ field }) => (
                <FormItem className='flex items-center justify-between gap-3'>
                  <div>
                    <FormLabel>{t('Also pay referral rewards')}</FormLabel>
                    <FormDescription>
                      {t(
                        'Off: partner invitees and partners do not get the regular referral rewards.'
                      )}
                    </FormDescription>
                  </div>
                  <FormControl>
                    <Switch
                      checked={field.value}
                      onCheckedChange={field.onChange}
                    />
                  </FormControl>
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name='firstTopUp'
              render={({ field }) => (
                <FormItem className='flex items-center justify-between gap-3'>
                  <div>
                    <FormLabel>
                      {t('Also pay the Alipay first top-up bonus')}
                    </FormLabel>
                    <FormDescription>
                      {t(
                        'Off: partner invitees get the tier bonus instead of the Alipay first top-up bonus.'
                      )}
                    </FormDescription>
                  </div>
                  <FormControl>
                    <Switch
                      checked={field.value}
                      onCheckedChange={field.onChange}
                    />
                  </FormControl>
                </FormItem>
              )}
            />
            <Button
              type='submit'
              size='sm'
              disabled={!optionsQuery.data || saveMutation.isPending}
            >
              {t('Save')}
            </Button>
          </form>
        </Form>
      </CardContent>
    </Card>
  )
}

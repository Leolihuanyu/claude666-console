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
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Dialog } from '@/components/dialog'
import { Button } from '@/components/ui/button'
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { Separator } from '@/components/ui/separator'
import { Switch } from '@/components/ui/switch'
import { generateAffiliateLink } from '@/features/wallet/lib/affiliate'
import { handleServerError } from '@/lib/handle-server-error'
import { createServerError } from '@/lib/server-error-message'

import { partnerQueryKeys, savePartner, setPartnerAffCode } from '../api'
import { normalizeAffCode } from '../lib/format'
import {
  getAffCodeFormSchema,
  getPartnerFormSchema,
  type PartnerFormValues,
} from '../lib/schema'
import type { PartnerListItem } from '../types'

const NEW_PARTNER: PartnerFormValues = {
  user_id: 0,
  commission_rate: 8,
  commission_months: 6,
  tier_bonus_enabled: true,
  enabled: true,
  public_name: '',
}

type PartnerFormDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The partner being edited; null adds a new one. */
  partner: PartnerListItem | null
}

export function PartnerFormDialog(props: PartnerFormDialogProps) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const editing = props.partner
  const form = useForm<PartnerFormValues>({
    resolver: zodResolver(getPartnerFormSchema(t)),
    defaultValues: NEW_PARTNER,
  })
  const codeForm = useForm<{ aff_code: string }>({
    resolver: zodResolver(getAffCodeFormSchema(t)),
    defaultValues: { aff_code: '' },
  })

  useEffect(() => {
    if (!props.open) return
    form.reset(
      editing
        ? {
            user_id: editing.user_id,
            commission_rate: editing.commission_rate,
            commission_months: editing.commission_months,
            tier_bonus_enabled: editing.tier_bonus_enabled,
            enabled: editing.enabled,
            public_name: editing.public_name ?? '',
          }
        : NEW_PARTNER
    )
    codeForm.reset({ aff_code: editing?.aff_code ?? '' })
  }, [props.open, editing, form, codeForm])

  const saveMutation = useMutation({
    mutationFn: async (values: PartnerFormValues) => {
      const response = await savePartner(values)
      if (!response.success) {
        throw createServerError(response, t('Failed to save partner'))
      }
    },
    onSuccess: async () => {
      toast.success(t('Partner saved'))
      await queryClient.invalidateQueries({ queryKey: partnerQueryKeys.list })
      props.onOpenChange(false)
    },
    onError: (error: Error) => handleServerError(error),
  })

  const codeMutation = useMutation({
    mutationFn: async (code: string) => {
      if (!editing) return ''
      const response = await setPartnerAffCode(editing.user_id, code)
      if (!response.success || !response.data) {
        throw createServerError(response, t('Failed to save invite code'))
      }
      return response.data.aff_code
    },
    onSuccess: async (code) => {
      toast.success(t('Invite code saved'))
      codeForm.reset({ aff_code: code })
      await queryClient.invalidateQueries({ queryKey: partnerQueryKeys.list })
    },
    onError: (error: Error) => {
      codeForm.setError('aff_code', { message: error.message })
      handleServerError(error)
    },
  })

  const codePreview = normalizeAffCode(codeForm.watch('aff_code') ?? '')

  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={editing ? t('Edit partner') : t('Add partner')}
      description={
        editing
          ? `${editing.username} (ID ${editing.user_id})`
          : t('Turn an existing user into a partner.')
      }
      contentClassName='sm:max-w-lg'
    >
      <Form {...form}>
        <form
          className='space-y-4'
          onSubmit={(event) =>
            void form.handleSubmit((values) => saveMutation.mutate(values))(
              event
            )
          }
        >
          {editing ? null : (
            <FormField
              control={form.control}
              name='user_id'
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('User ID')}</FormLabel>
                  <FormControl>
                    <Input
                      type='number'
                      min={1}
                      value={field.value || ''}
                      onChange={(event) =>
                        field.onChange(Number.parseInt(event.target.value) || 0)
                      }
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          )}
          <div className='grid grid-cols-2 gap-3'>
            <FormField
              control={form.control}
              name='commission_rate'
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('Commission rate (%)')}</FormLabel>
                  <FormControl>
                    <Input
                      type='number'
                      step='0.01'
                      value={field.value}
                      onChange={(event) =>
                        field.onChange(Number.parseFloat(event.target.value))
                      }
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name='commission_months'
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('Commission months')}</FormLabel>
                  <FormControl>
                    <Input
                      type='number'
                      step='1'
                      value={field.value}
                      onChange={(event) =>
                        field.onChange(Number.parseInt(event.target.value))
                      }
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>
          <FormField
            control={form.control}
            name='public_name'
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('Public display name')}</FormLabel>
                <FormControl>
                  <Input
                    {...field}
                    maxLength={32}
                    placeholder={editing?.aff_code || t('Invite code')}
                  />
                </FormControl>
                <FormDescription>
                  {t(
                    'Shown to invitees with the first top-up offer on the top-up page. Leave empty to show the invite code. Do not use a username or email.'
                  )}
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name='tier_bonus_enabled'
            render={({ field }) => (
              <FormItem className='flex items-center justify-between gap-3'>
                <div>
                  <FormLabel>{t('First top-up tier bonus')}</FormLabel>
                  <FormDescription>
                    {t(
                      "Users who sign up with this partner's link get the tier bonus on their first top-up."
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
            name='enabled'
            render={({ field }) => (
              <FormItem className='flex items-center justify-between gap-3'>
                <div>
                  <FormLabel>{t('Partner enabled')}</FormLabel>
                  <FormDescription>
                    {t(
                      'A disabled partner loses the partner center and invites like a regular user.'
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
          <div className='flex justify-end'>
            <Button type='submit' disabled={saveMutation.isPending}>
              {t('Save')}
            </Button>
          </div>
        </form>
      </Form>

      {editing ? (
        <>
          <Separator className='my-4' />
          <Form {...codeForm}>
            <form
              className='space-y-3'
              onSubmit={(event) =>
                void codeForm.handleSubmit((values) =>
                  codeMutation.mutate(normalizeAffCode(values.aff_code))
                )(event)
              }
            >
              <FormField
                control={codeForm.control}
                name='aff_code'
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('Invite code')}</FormLabel>
                    <div className='flex gap-2'>
                      <FormControl>
                        <Input {...field} className='font-mono' />
                      </FormControl>
                      <Button
                        type='submit'
                        variant='outline'
                        disabled={codeMutation.isPending}
                      >
                        {t('Save code')}
                      </Button>
                    </div>
                    <FormDescription>
                      {t(
                        'Letters are saved in lower case and links match them in any case. The old code stops working; users already invited stay with this partner.'
                      )}
                    </FormDescription>
                    <p className='text-muted-foreground font-mono text-xs break-all'>
                      {generateAffiliateLink(codePreview)}
                    </p>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </form>
          </Form>
        </>
      ) : null}
    </Dialog>
  )
}

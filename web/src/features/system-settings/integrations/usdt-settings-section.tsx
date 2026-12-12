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
import { useEffect, useMemo } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'

import { Checkbox } from '@/components/ui/checkbox'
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
import { Switch } from '@/components/ui/switch'
import { USDT_NETWORKS } from '@/features/console/lib/usdt'

import {
  SettingsForm,
  SettingsSwitchContent,
  SettingsSwitchItem,
} from '../components/settings-form-layout'
import { SettingsPageFormActions } from '../components/settings-page-context'
import { SettingsSection } from '../components/settings-section'
import { useUpdateOption } from '../hooks/use-update-option'

// Same rules as setting.ValidateUsdtOption.
const usdtSchema = z.object({
  UsdtEnabled: z.boolean(),
  UsdtGatewayAddress: z
    .string()
    .trim()
    .refine((value) => value === '' || /^https?:\/\/[^/\s]+/i.test(value), {
      message: 'The epusdt address must be an http(s) URL',
    }),
  UsdtPid: z.string().trim(),
  // Never sent back by the server; blank keeps the stored secret.
  UsdtSecret: z.string().trim(),
  UsdtMinTopUp: z.coerce.number().int().min(1),
  UsdtCnyRate: z.coerce.number().positive(),
  UsdtNetworks: z
    .array(z.string())
    .min(1, { message: 'Choose at least one USDT network' }),
})

type UsdtFormInput = z.input<typeof usdtSchema>
type UsdtFormValues = z.output<typeof usdtSchema>

export type UsdtSettingsDefaults = {
  UsdtEnabled: boolean
  UsdtGatewayAddress: string
  UsdtPid: string
  UsdtMinTopUp: number
  UsdtCnyRate: number
  UsdtNetworks: string
}

const NETWORK_ORDER = Object.keys(USDT_NETWORKS)

function toFormValues(defaults: UsdtSettingsDefaults): UsdtFormValues {
  const configured = new Set(
    defaults.UsdtNetworks.split(',').map((part) => part.trim().toLowerCase())
  )
  return {
    UsdtEnabled: defaults.UsdtEnabled,
    UsdtGatewayAddress: defaults.UsdtGatewayAddress,
    UsdtPid: defaults.UsdtPid,
    UsdtSecret: '',
    UsdtMinTopUp: defaults.UsdtMinTopUp,
    UsdtCnyRate: defaults.UsdtCnyRate,
    UsdtNetworks: NETWORK_ORDER.filter((network) => configured.has(network)),
  }
}

/**
 * Claude服务站: USDT top-up through a self-hosted epusdt. The secret is
 * write-only like the other payment keys.
 */
export function UsdtSettingsSection(props: { defaults: UsdtSettingsDefaults }) {
  const { t } = useTranslation()
  const updateOption = useUpdateOption()
  const initial = useMemo(() => toFormValues(props.defaults), [props.defaults])
  const form = useForm<UsdtFormInput, unknown, UsdtFormValues>({
    resolver: zodResolver(usdtSchema),
    defaultValues: initial,
  })

  useEffect(() => {
    form.reset(initial)
  }, [initial, form])

  const onSubmit = async (values: UsdtFormValues) => {
    const updates: { key: string; value: string | boolean | number }[] = []
    if (values.UsdtGatewayAddress !== initial.UsdtGatewayAddress) {
      updates.push({ key: 'UsdtGatewayAddress', value: values.UsdtGatewayAddress })
    }
    if (values.UsdtPid !== initial.UsdtPid) {
      updates.push({ key: 'UsdtPid', value: values.UsdtPid })
    }
    if (values.UsdtSecret) {
      updates.push({ key: 'UsdtSecret', value: values.UsdtSecret })
    }
    if (values.UsdtMinTopUp !== initial.UsdtMinTopUp) {
      updates.push({ key: 'UsdtMinTopUp', value: String(values.UsdtMinTopUp) })
    }
    if (values.UsdtCnyRate !== initial.UsdtCnyRate) {
      updates.push({ key: 'UsdtCnyRate', value: String(values.UsdtCnyRate) })
    }
    const networks = values.UsdtNetworks.join(',')
    if (networks !== initial.UsdtNetworks.join(',')) {
      updates.push({ key: 'UsdtNetworks', value: networks })
    }
    // Switched last so the gateway is complete when it turns on.
    if (values.UsdtEnabled !== initial.UsdtEnabled) {
      updates.push({ key: 'UsdtEnabled', value: values.UsdtEnabled })
    }
    for (const update of updates) {
      await updateOption.mutateAsync(update)
    }
    form.setValue('UsdtSecret', '')
  }

  return (
    <SettingsSection title={t('USDT top-up (epusdt)')}>
      <Form {...form}>
        <SettingsForm onSubmit={form.handleSubmit(onSubmit)}>
          <SettingsPageFormActions
            onSave={form.handleSubmit(onSubmit)}
            isSaving={updateOption.isPending}
          />
          <p className='text-muted-foreground text-sm'>
            {t(
              'Customers pay USDT in the epusdt cashier. epusdt calls back {{notify}}; the order is credited with the same first top-up, referral and partner bonuses as Alipay.',
              { notify: '<ServerAddress>/api/usdt/notify' }
            )}
          </p>
          <FormField
            control={form.control}
            name='UsdtEnabled'
            render={({ field }) => (
              <SettingsSwitchItem>
                <SettingsSwitchContent>
                  <FormLabel>{t('Enable USDT top-up')}</FormLabel>
                  <FormDescription>
                    {t(
                      'The crypto top-up page appears only while this is on and the address, PID and secret are set.'
                    )}
                  </FormDescription>
                </SettingsSwitchContent>
                <FormControl>
                  <Switch
                    checked={field.value}
                    onCheckedChange={field.onChange}
                  />
                </FormControl>
              </SettingsSwitchItem>
            )}
          />
          <div className='grid gap-4 md:grid-cols-2'>
            <FormField
              control={form.control}
              name='UsdtGatewayAddress'
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('epusdt address')}</FormLabel>
                  <FormControl>
                    <Input placeholder='http://127.0.0.1:8000' {...field} />
                  </FormControl>
                  <FormDescription>
                    {t(
                      'Where the console reaches epusdt. Use loopback or https: payments are confirmed by status query only over these.'
                    )}
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name='UsdtPid'
              render={({ field }) => (
                <FormItem>
                  <FormLabel>PID</FormLabel>
                  <FormControl>
                    <Input autoComplete='off' {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name='UsdtSecret'
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('Secret')}</FormLabel>
                  <FormControl>
                    <Input
                      type='password'
                      autoComplete='new-password'
                      placeholder={t('Leave blank unless updating')}
                      {...field}
                    />
                  </FormControl>
                  <FormDescription>
                    {t('The API key secret of this PID in epusdt')}
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name='UsdtMinTopUp'
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('Minimum top-up (credits)')}</FormLabel>
                  <FormControl>
                    <Input
                      type='number'
                      min={1}
                      step={1}
                      {...field}
                      value={field.value as number}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name='UsdtCnyRate'
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('Rate (CNY per USDT)')}</FormLabel>
                  <FormControl>
                    <Input
                      type='number'
                      min={0}
                      step={0.01}
                      {...field}
                      value={field.value as number}
                    />
                  </FormControl>
                  <FormDescription>
                    {t(
                      'Shown to customers only. Keep it equal to the fixed rate in epusdt, which sets the amount to pay.'
                    )}
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>
          <FormField
            control={form.control}
            name='UsdtNetworks'
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('Networks')}</FormLabel>
                <div className='flex flex-wrap gap-x-6 gap-y-2'>
                  {NETWORK_ORDER.map((network) => (
                    <label
                      key={network}
                      className='flex items-center gap-2 text-sm'
                    >
                      <Checkbox
                        checked={field.value.includes(network)}
                        onCheckedChange={(checked) =>
                          field.onChange(
                            checked
                              ? NETWORK_ORDER.filter(
                                  (value) =>
                                    value === network ||
                                    field.value.includes(value)
                                )
                              : field.value.filter((value) => value !== network)
                          )
                        }
                      />
                      {USDT_NETWORKS[network].label}
                    </label>
                  ))}
                </div>
                <FormDescription>
                  {t('Each network must also be enabled in epusdt with a receiving wallet.')}
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />
        </SettingsForm>
      </Form>
    </SettingsSection>
  )
}

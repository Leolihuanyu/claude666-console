/*
Claude服务站 changes to new-api, distributed under the same
GNU Affero General Public License v3.0 (see LICENSE and NOTICE).
*/
import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useMemo } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import * as z from 'zod'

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
import { Textarea } from '@/components/ui/textarea'
import { parseTopBanner, serializeTopBanner } from '@/lib/top-banner'

import { SettingsForm } from '../components/settings-form-layout'
import { SettingsPageFormActions } from '../components/settings-page-context'
import { SettingsSection } from '../components/settings-section'
import { useUpdateOption } from '../hooks/use-update-option'

// Same limits as setting/top_banner.go.
const topBannerSchema = z.object({
  title: z.string().max(200),
  content: z.string().max(5000),
})

type TopBannerFormValues = z.infer<typeof topBannerSchema>

/** Decode the stored option; a value the form cannot read starts empty. */
function toFormValues(raw: string): TopBannerFormValues {
  try {
    const banner = parseTopBanner(raw ? JSON.parse(raw) : null)
    return { title: banner?.title ?? '', content: banner?.content ?? '' }
  } catch {
    return { title: '', content: '' }
  }
}

type TopBannerSectionProps = {
  defaultValue: string
}

export function TopBannerSection(props: TopBannerSectionProps) {
  const { t } = useTranslation()
  const updateOption = useUpdateOption()
  const initialValues = useMemo(
    () => toFormValues(props.defaultValue ?? ''),
    [props.defaultValue]
  )
  const form = useForm<TopBannerFormValues>({
    resolver: zodResolver(topBannerSchema),
    defaultValues: initialValues,
  })

  useEffect(() => {
    form.reset(initialValues)
  }, [initialValues, form])

  const onSubmit = async (values: TopBannerFormValues) => {
    const value = serializeTopBanner(values)
    if (value === serializeTopBanner(initialValues)) return
    await updateOption.mutateAsync({ key: 'TopBanner', value })
  }

  return (
    <SettingsSection title={t('Top banner')}>
      <Form {...form}>
        <SettingsForm onSubmit={form.handleSubmit(onSubmit)}>
          <SettingsPageFormActions
            onSave={form.handleSubmit(onSubmit)}
            isSaving={updateOption.isPending}
            saveLabel='Save banner'
          />
          <p className='text-muted-foreground text-sm'>
            {t(
              'Shown above every console and public page. Leave both fields empty to hide it. Visitors can close it; it shows again after the text changes.'
            )}
          </p>
          <FormField
            control={form.control}
            name='title'
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('Banner title')}</FormLabel>
                <FormControl>
                  <Input {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name='content'
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('Banner content')}</FormLabel>
                <FormControl>
                  <Textarea rows={8} {...field} />
                </FormControl>
                <FormDescription>
                  {t('Markdown or plain text. Line breaks are kept.')}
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

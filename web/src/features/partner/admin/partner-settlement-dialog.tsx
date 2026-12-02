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
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import type { z } from 'zod'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Dialog } from '@/components/dialog'
import { ErrorState } from '@/components/error-state'
import { LoadingState } from '@/components/loading-state'
import { Button } from '@/components/ui/button'
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { handleServerError } from '@/lib/handle-server-error'
import { createServerError } from '@/lib/server-error-message'

import {
  getPartnerReport,
  markPartnerMonthPaid,
  markPartnerMonthUnpaid,
  partnerQueryKeys,
  setPartnerAdjustment,
} from '../api'
import { PartnerMonthsTable } from '../components/partner-months-table'
import { PartnerSummaryGrid } from '../components/partner-summary-grid'
import { PartnerTopUpsTable } from '../components/partner-topups-table'
import { getAdjustmentFormSchema, getPayFormSchema } from '../lib/schema'
import type { PartnerListItem } from '../types'

type AdjustmentValues = z.infer<ReturnType<typeof getAdjustmentFormSchema>>
type PayValues = z.infer<ReturnType<typeof getPayFormSchema>>

function chinaToday(): string {
  return new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10)
}

type PartnerSettlementDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  partner: PartnerListItem | null
}

export function PartnerSettlementDialog(props: PartnerSettlementDialogProps) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const userId = props.partner?.user_id ?? 0
  const [undoMonth, setUndoMonth] = useState<string | null>(null)

  const reportQuery = useQuery({
    queryKey: partnerQueryKeys.report(userId),
    enabled: props.open && userId > 0,
    queryFn: async () => {
      const response = await getPartnerReport(userId)
      if (!response.success || !response.data) {
        throw createServerError(response, t('Failed to load partner center'))
      }
      return response.data
    },
  })

  const adjustmentForm = useForm<AdjustmentValues>({
    resolver: zodResolver(getAdjustmentFormSchema(t)),
    defaultValues: { month: '', adjustment: 0, remark: '' },
  })
  const payForm = useForm<PayValues>({
    resolver: zodResolver(getPayFormSchema(t)),
    defaultValues: { month: '', paid_on: chinaToday() },
  })

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['partner', 'admin'] })
  }

  const adjustmentMutation = useMutation({
    mutationFn: async (values: AdjustmentValues) => {
      const response = await setPartnerAdjustment(
        userId,
        values.month,
        values.adjustment,
        values.remark
      )
      if (!response.success) {
        throw createServerError(response, t('Failed to save adjustment'))
      }
    },
    onSuccess: async () => {
      toast.success(t('Adjustment saved'))
      await refresh()
    },
    onError: (error: Error) => handleServerError(error),
  })

  const payMutation = useMutation({
    mutationFn: async (values: PayValues) => {
      const response = await markPartnerMonthPaid(
        userId,
        values.month,
        values.paid_on
      )
      if (!response.success) {
        throw createServerError(response, t('Failed to mark as paid'))
      }
    },
    onSuccess: async () => {
      toast.success(t('Marked as paid'))
      await refresh()
    },
    onError: (error: Error) => handleServerError(error),
  })

  const undoMutation = useMutation({
    mutationFn: async (month: string) => {
      const response = await markPartnerMonthUnpaid(userId, month)
      if (!response.success) {
        throw createServerError(response, t('Failed to mark as unpaid'))
      }
    },
    onSuccess: async () => {
      setUndoMonth(null)
      toast.success(t('Marked as unpaid'))
      await refresh()
    },
    onError: (error: Error) => handleServerError(error),
  })

  const report = reportQuery.data

  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={t('Partner settlements')}
      description={
        props.partner
          ? `${props.partner.username} (ID ${props.partner.user_id})`
          : undefined
      }
      contentClassName='sm:max-w-5xl'
    >
      {reportQuery.isPending ? <LoadingState /> : null}
      {reportQuery.isError ? (
        <ErrorState onRetry={() => void reportQuery.refetch()} />
      ) : null}
      {report ? (
        <div className='space-y-5'>
          <PartnerSummaryGrid summary={report.summary} />

          <div className='grid gap-4 md:grid-cols-2'>
            <Form {...adjustmentForm}>
              <form
                className='space-y-3 rounded-lg border p-3'
                onSubmit={(event) =>
                  void adjustmentForm.handleSubmit((values) =>
                    adjustmentMutation.mutate(values)
                  )(event)
                }
              >
                <h3 className='text-sm font-medium'>
                  {t('Record an adjustment')}
                </h3>
                <p className='text-muted-foreground text-xs'>
                  {t(
                    'In yuan of top-ups; use a negative amount for refunds and chargebacks. The commission changes by the same rate.'
                  )}
                </p>
                <div className='grid grid-cols-2 gap-2'>
                  <FormField
                    control={adjustmentForm.control}
                    name='month'
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{t('Settlement month')}</FormLabel>
                        <FormControl>
                          <Input type='month' {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={adjustmentForm.control}
                    name='adjustment'
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{t('Adjustment (¥)')}</FormLabel>
                        <FormControl>
                          <Input
                            type='number'
                            step='0.01'
                            value={field.value}
                            onChange={(event) =>
                              field.onChange(
                                Number.parseFloat(event.target.value)
                              )
                            }
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>
                <FormField
                  control={adjustmentForm.control}
                  name='remark'
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('Remark')}</FormLabel>
                      <FormControl>
                        <Input {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <Button
                  type='submit'
                  size='sm'
                  disabled={adjustmentMutation.isPending}
                >
                  {t('Save adjustment')}
                </Button>
              </form>
            </Form>

            <Form {...payForm}>
              <form
                className='space-y-3 rounded-lg border p-3'
                onSubmit={(event) =>
                  void payForm.handleSubmit((values) =>
                    payMutation.mutate(values)
                  )(event)
                }
              >
                <h3 className='text-sm font-medium'>
                  {t('Mark a month paid')}
                </h3>
                <p className='text-muted-foreground text-xs'>
                  {t(
                    'Only a finished month can be paid. Its amounts are frozen at the current rate.'
                  )}
                </p>
                <div className='grid grid-cols-2 gap-2'>
                  <FormField
                    control={payForm.control}
                    name='month'
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{t('Settlement month')}</FormLabel>
                        <FormControl>
                          <Input type='month' {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={payForm.control}
                    name='paid_on'
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{t('Payment date')}</FormLabel>
                        <FormControl>
                          <Input type='date' {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>
                <Button
                  type='submit'
                  size='sm'
                  disabled={payMutation.isPending}
                >
                  {t('Mark paid')}
                </Button>
              </form>
            </Form>
          </div>

          <section className='space-y-2'>
            <h3 className='text-sm font-medium'>{t('Monthly settlements')}</h3>
            <PartnerMonthsTable
              months={report.months}
              renderActions={(month) =>
                month.status === 'paid' ? (
                  <Button
                    variant='ghost'
                    size='sm'
                    onClick={() => setUndoMonth(month.month)}
                  >
                    {t('Mark unpaid')}
                  </Button>
                ) : (
                  <div className='flex gap-1'>
                    <Button
                      variant='ghost'
                      size='sm'
                      onClick={() =>
                        adjustmentForm.reset({
                          month: month.month,
                          adjustment: month.adjustment,
                          remark: month.remark,
                        })
                      }
                    >
                      {t('Adjust')}
                    </Button>
                    <Button
                      variant='ghost'
                      size='sm'
                      onClick={() => payForm.setValue('month', month.month)}
                    >
                      {t('Pay out')}
                    </Button>
                  </div>
                )
              }
            />
          </section>

          <section className='space-y-2'>
            <h3 className='text-sm font-medium'>{t('Top-up details')}</h3>
            <PartnerTopUpsTable topups={report.topups} />
          </section>
        </div>
      ) : null}

      <ConfirmDialog
        open={undoMonth !== null}
        onOpenChange={(open) => {
          if (!open) setUndoMonth(null)
        }}
        title={t('Mark unpaid')}
        desc={t('Mark {{month}} as unpaid again?', { month: undoMonth ?? '' })}
        handleConfirm={() => {
          if (undoMonth) undoMutation.mutate(undoMonth)
        }}
        isLoading={undoMutation.isPending}
      />
    </Dialog>
  )
}

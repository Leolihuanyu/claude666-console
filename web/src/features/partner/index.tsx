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
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'

import { CopyButton } from '@/components/copy-button'
import { ErrorState } from '@/components/error-state'
import { SectionPageLayout } from '@/components/layout'
import { LoadingState } from '@/components/loading-state'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { generateAffiliateLink } from '@/features/wallet/lib/affiliate'
import { toIntlLocale } from '@/i18n/languages'
import { createServerError } from '@/lib/server-error-message'

import { getSelfPartnerReport, partnerQueryKeys } from './api'
import { PartnerMonthsTable } from './components/partner-months-table'
import { PartnerSummaryGrid } from './components/partner-summary-grid'
import { PartnerTopUpsTable } from './components/partner-topups-table'
import { formatCNY } from './lib/format'

/**
 * Claude服务站 partner center. It does not depend on the wallet referral
 * switch (ReferralInviterBonus); the server answers only active partners.
 */
export function PartnerCenter() {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const reportQuery = useQuery({
    queryKey: partnerQueryKeys.self,
    queryFn: async () => {
      const response = await getSelfPartnerReport()
      if (!response.success || !response.data) {
        throw createServerError(response, t('Failed to load partner center'))
      }
      return response.data
    },
  })
  const report = reportQuery.data
  const link = report ? generateAffiliateLink(report.aff_code) : ''

  return (
    <SectionPageLayout>
      <SectionPageLayout.Title>{t('Partner Center')}</SectionPageLayout.Title>
      <SectionPageLayout.Content>
        {reportQuery.isPending ? <LoadingState /> : null}
        {reportQuery.isError ? (
          <ErrorState onRetry={() => void reportQuery.refetch()} />
        ) : null}
        {report ? (
          <div className='space-y-4 sm:space-y-6'>
            <Card>
              <CardHeader>
                <CardTitle>{t('Your invite link')}</CardTitle>
              </CardHeader>
              <CardContent className='space-y-3'>
                <div className='flex items-center gap-2'>
                  <Input
                    value={link}
                    readOnly
                    aria-label={t('Your invite link')}
                    className='h-9 min-w-0 flex-1 font-mono text-xs'
                  />
                  <CopyButton
                    value={link}
                    variant='outline'
                    className='size-9 shrink-0'
                    iconClassName='size-4'
                    tooltip={t('Copy invite link')}
                    aria-label={t('Copy invite link')}
                  />
                </div>
                <p className='text-muted-foreground text-sm'>
                  {t(
                    'You earn {{rate}}% of what users who sign up with this link pay in their first {{months}} months. Commission is settled by calendar month and paid by Alipay before the 15th of the next month once the unpaid amount reaches {{min}}; smaller amounts carry over.',
                    {
                      rate: report.partner.commission_rate,
                      months: report.partner.commission_months,
                      min: formatCNY(report.summary.min_payout, locale),
                    }
                  )}
                </p>
              </CardContent>
            </Card>

            <PartnerSummaryGrid summary={report.summary} />

            <section className='space-y-2'>
              <h2 className='text-base font-medium'>
                {t('Monthly settlements')}
              </h2>
              <PartnerMonthsTable months={report.months} />
            </section>

            <section className='space-y-2'>
              <h2 className='text-base font-medium'>{t('Top-up details')}</h2>
              <PartnerTopUpsTable topups={report.topups} />
            </section>
          </div>
        ) : null}
      </SectionPageLayout.Content>
    </SectionPageLayout>
  )
}

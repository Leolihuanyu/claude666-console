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
import { Panel } from '@/features/console/components/panel'
import { generateAffiliateLink } from '@/features/wallet/lib/affiliate'
import { createServerError } from '@/lib/server-error-message'

import { getSelfPartnerReport, partnerQueryKeys } from './api'
import { PartnerMonthsTable } from './components/partner-months-table'
import { PartnerSummaryGrid } from './components/partner-summary-grid'
import { PartnerTopUpsTable } from './components/partner-topups-table'

/**
 * Claude服务站 partner center. It does not depend on the wallet referral
 * switch (ReferralInviterBonus); the server answers only active partners.
 */
export function PartnerCenter() {
  const { t } = useTranslation()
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
    <SectionPageLayout contained>
      <SectionPageLayout.Title>{t('Partner Center')}</SectionPageLayout.Title>
      <SectionPageLayout.Description>
        {t(
          'Share your link; you earn a share of what the people you bring in pay'
        )}
      </SectionPageLayout.Description>
      <SectionPageLayout.Content>
        {reportQuery.isPending ? <LoadingState /> : null}
        {reportQuery.isError ? (
          <ErrorState onRetry={() => void reportQuery.refetch()} />
        ) : null}
        {report ? (
          <div className='flex flex-col gap-4'>
            <Panel title={t('Your invite link')}>
              <div className='bg-background flex items-center gap-2 rounded-lg border px-3 py-1.5'>
                <code className='min-w-0 flex-1 truncate font-mono text-[13px]'>
                  {link}
                </code>
                <CopyButton
                  value={link}
                  variant='ghost'
                  className='size-7 shrink-0'
                  iconClassName='size-3.5'
                  tooltip={t('Copy invite link')}
                  aria-label={t('Copy invite link')}
                />
              </div>
              <p className='text-muted-foreground mt-3 text-sm'>
                {t(
                  'Users who sign up with this link earn you {{rate}}% of every paid top-up in their first {{months}} months. Commission is settled by calendar month and paid to you by Alipay before the 15th of the next month.',
                  {
                    rate: report.partner.commission_rate,
                    months: report.partner.commission_months,
                  }
                )}
              </p>
            </Panel>

            <PartnerSummaryGrid summary={report.summary} />

            <section className='flex flex-col gap-2'>
              <h2 className='text-muted-foreground text-[13px] font-medium'>
                {t('Monthly settlements')}
              </h2>
              <PartnerMonthsTable months={report.months} />
            </section>

            <section className='flex flex-col gap-2'>
              <h2 className='text-muted-foreground text-[13px] font-medium'>
                {t('Top-up details')}
              </h2>
              <PartnerTopUpsTable topups={report.topups} />
            </section>
          </div>
        ) : null}
      </SectionPageLayout.Content>
    </SectionPageLayout>
  )
}

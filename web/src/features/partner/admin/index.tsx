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
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { StaticDataTable } from '@/components/data-table'
import { ErrorState } from '@/components/error-state'
import { SectionPageLayout } from '@/components/layout'
import { LoadingState } from '@/components/loading-state'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { toIntlLocale } from '@/i18n/languages'
import { ROLE } from '@/lib/roles'
import { createServerError } from '@/lib/server-error-message'
import { useAuthStore } from '@/stores/auth-store'

import { listPartners, partnerQueryKeys } from '../api'
import { formatCNY } from '../lib/format'
import type { PartnerListItem } from '../types'
import { PartnerFormDialog } from './partner-form-dialog'
import { PartnerProgramCard } from './partner-program-card'
import { PartnerSettlementDialog } from './partner-settlement-dialog'

type DialogState =
  | { kind: 'none' }
  | { kind: 'form'; partner: PartnerListItem | null }
  | { kind: 'settlement'; partner: PartnerListItem }

export function PartnersAdmin() {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const isRoot = useAuthStore(
    (s) => (s.auth.user?.role ?? 0) >= ROLE.SUPER_ADMIN
  )
  const [dialog, setDialog] = useState<DialogState>({ kind: 'none' })
  const listQuery = useQuery({
    queryKey: partnerQueryKeys.list,
    queryFn: async () => {
      const response = await listPartners()
      if (!response.success) {
        throw createServerError(response, t('Failed to load partners'))
      }
      return response.data ?? []
    },
  })
  const close = (open: boolean) => {
    if (!open) setDialog({ kind: 'none' })
  }

  // SectionPageLayout renders only its slots, so the dialogs sit beside it.
  return (
    <>
      <SectionPageLayout>
        <SectionPageLayout.Title>{t('Partners')}</SectionPageLayout.Title>
        <SectionPageLayout.Actions>
          <Button onClick={() => setDialog({ kind: 'form', partner: null })}>
            {t('Add partner')}
          </Button>
        </SectionPageLayout.Actions>
        <SectionPageLayout.Content>
          <div className='space-y-6'>
            {listQuery.isPending ? <LoadingState /> : null}
            {listQuery.isError ? (
              <ErrorState onRetry={() => void listQuery.refetch()} />
            ) : null}
            {listQuery.data ? (
              <StaticDataTable
                data={listQuery.data}
                getRowKey={(row) => row.user_id}
                empty={listQuery.data.length === 0}
                emptyContent={t('No partners yet')}
                columns={[
                  {
                    id: 'user',
                    header: t('User'),
                    cell: (row) => (
                      <div>
                        <div className='font-medium'>{row.username}</div>
                        <div className='text-muted-foreground text-xs'>
                          ID {row.user_id}
                          {row.public_name ? ` · ${row.public_name}` : null}
                        </div>
                      </div>
                    ),
                  },
                  {
                    id: 'code',
                    header: t('Invite code'),
                    cell: (row) => (
                      <span className='font-mono'>{row.aff_code}</span>
                    ),
                  },
                  {
                    id: 'terms',
                    header: t('Terms'),
                    cell: (row) =>
                      t('{{rate}}% for {{months}} months', {
                        rate: row.commission_rate,
                        months: row.commission_months,
                      }),
                  },
                  {
                    id: 'tier',
                    header: t('First top-up tier bonus'),
                    cell: (row) =>
                      row.tier_bonus_enabled ? t('On') : t('Off'),
                  },
                  {
                    id: 'status',
                    header: t('Status'),
                    cell: (row) =>
                      row.enabled ? (
                        <Badge variant='secondary'>{t('Enabled')}</Badge>
                      ) : (
                        <Badge variant='outline'>{t('Disabled')}</Badge>
                      ),
                  },
                  {
                    id: 'invitees',
                    header: t('Invited sign-ups'),
                    cell: (row) => row.invitee_count,
                  },
                  {
                    id: 'unpaid',
                    header: t('Unpaid'),
                    cell: (row) => formatCNY(row.unpaid_amount, locale),
                  },
                  {
                    id: 'actions',
                    header: t('Actions'),
                    cell: (row) => (
                      <div className='flex gap-1'>
                        <Button
                          variant='ghost'
                          size='sm'
                          onClick={() =>
                            setDialog({ kind: 'form', partner: row })
                          }
                        >
                          {t('Edit')}
                        </Button>
                        <Button
                          variant='ghost'
                          size='sm'
                          onClick={() =>
                            setDialog({ kind: 'settlement', partner: row })
                          }
                        >
                          {t('Settlements')}
                        </Button>
                      </div>
                    ),
                  },
                ]}
              />
            ) : null}
            {isRoot ? <PartnerProgramCard /> : null}
          </div>
        </SectionPageLayout.Content>
      </SectionPageLayout>

      <PartnerFormDialog
        open={dialog.kind === 'form'}
        onOpenChange={close}
        partner={dialog.kind === 'form' ? dialog.partner : null}
      />
      <PartnerSettlementDialog
        open={dialog.kind === 'settlement'}
        onOpenChange={close}
        partner={dialog.kind === 'settlement' ? dialog.partner : null}
      />
    </>
  )
}

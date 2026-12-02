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
import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'

import { LegalLinks } from '@/components/legal-links'
import { SidebarFooter } from '@/components/ui/sidebar'
import { formatQuota } from '@/lib/format'
import { useAuthStore } from '@/stores/auth-store'

/**
 * Claude服务站: the signed-in account at the foot of the sidebar (initial,
 * name and balance), linking to the account settings. Hidden when the
 * sidebar is collapsed to icons.
 */
export function SidebarAccount() {
  const { t } = useTranslation()
  const user = useAuthStore((s) => s.auth.user)
  if (!user) return null
  const name = user.display_name || user.username
  return (
    <SidebarFooter className='border-t px-3 py-3 group-data-[collapsible=icon]:hidden'>
      <Link
        to='/profile'
        className='hover:bg-sidebar-accent flex min-w-0 items-center gap-2.5 rounded-lg px-1.5 py-1 transition-colors'
      >
        <span
          aria-hidden='true'
          className='bg-foreground text-background flex size-[30px] shrink-0 items-center justify-center rounded-full text-xs font-semibold uppercase'
        >
          {name.slice(0, 1)}
        </span>
        <span className='min-w-0 text-sm leading-tight'>
          <span className='block truncate'>{name}</span>
          <small className='text-muted-foreground num block truncate text-xs'>
            {t('Balance {{amount}}', { amount: formatQuota(user.quota ?? 0) })}
          </small>
        </span>
      </Link>
      <LegalLinks className='px-1.5 pt-1 text-[11px]' />
    </SidebarFooter>
  )
}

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

import { PRIVACY_URL, TERMS_URL } from '@/lib/claude666'
import { cn } from '@/lib/utils'

/**
 * Terms · Privacy · Open-source licenses. The last one is required by the
 * AGPL: every page offering the console links to its license and source.
 */
export function LegalLinks(props: { className?: string }) {
  const { t } = useTranslation()
  const linkClass = 'hover:text-foreground transition-colors'
  return (
    <nav
      aria-label={t('Legal')}
      className={cn(
        'text-muted-foreground flex flex-wrap items-center gap-x-1.5 text-xs',
        props.className
      )}
    >
      <a
        href={TERMS_URL}
        target='_blank'
        rel='noopener noreferrer'
        className={linkClass}
      >
        {t('Terms of service')}
      </a>
      <span aria-hidden='true'>·</span>
      <a
        href={PRIVACY_URL}
        target='_blank'
        rel='noopener noreferrer'
        className={linkClass}
      >
        {t('Privacy policy')}
      </a>
      <span aria-hidden='true'>·</span>
      <Link to='/open-source' className={linkClass}>
        {t('Open-source licenses')}
      </Link>
    </nav>
  )
}

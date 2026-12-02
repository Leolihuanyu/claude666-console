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
import { LeoMark } from '@/components/leo-mark'
import { useSystemConfig } from '@/hooks/use-system-config'
import { SOURCE_URL, UPSTREAM_SOURCE_URL } from '@/lib/claude666'

const AGPL_URL = 'https://www.gnu.org/licenses/agpl-3.0.html'

function ExternalLink(props: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={props.href}
      target='_blank'
      rel='noopener noreferrer'
      className='text-gold-deep break-all hover:underline'
    >
      {props.children}
    </a>
  )
}

/**
 * Open-source licenses: the AGPL-3.0 notice, the upstream project and its
 * required attribution (NOTICE, AGPLv3 §7(b)), and where to get this
 * console's source (§13). Linked from the sign-in page and the console.
 */
export function OpenSourceLicenses() {
  const { t } = useTranslation()
  const { systemName } = useSystemConfig()
  return (
    <div className='bg-background min-h-svh px-4 py-10 sm:py-16'>
      <article className='mx-auto flex max-w-2xl flex-col gap-6 text-sm leading-7'>
        <Link to='/' className='flex w-fit items-center gap-2.5'>
          <LeoMark className='size-7' />
          <b className='text-[15px] font-semibold'>{systemName}</b>
        </Link>
        <h1 className='text-[22px] font-semibold'>
          {t('Open-source licenses')}
        </h1>
        <p>
          {t(
            'The {{name}} console is a modified version of the open-source project new-api by QuantumNous and its contributors. It is distributed under the GNU Affero General Public License v3.0 (AGPL-3.0), like the original.',
            { name: systemName }
          )}
        </p>
        <section className='bg-card rounded-xl border px-5 py-4'>
          <p className='font-medium'>
            Frontend design and development by New API contributors.
          </p>
          <p className='text-muted-foreground'>
            {t('Original project')}:{' '}
            <ExternalLink href={UPSTREAM_SOURCE_URL}>
              {UPSTREAM_SOURCE_URL}
            </ExternalLink>
          </p>
        </section>
        <section className='flex flex-col gap-2'>
          <h2 className='text-base font-medium'>{t('Source code')}</h2>
          <p>
            {t(
              'The complete source of this console, including our changes, is available here. Our changes are listed in CLAUDE666.md at the root of the repository.'
            )}
          </p>
          <p>
            <ExternalLink href={SOURCE_URL}>{SOURCE_URL}</ExternalLink>
          </p>
        </section>
        <section className='flex flex-col gap-2'>
          <h2 className='text-base font-medium'>{t('License')}</h2>
          <p>
            {t(
              'You may use, modify and redistribute this software under the AGPL-3.0. It comes without any warranty. The full license text, the NOTICE file and the third-party licenses are in the repository.'
            )}
          </p>
          <p>
            <ExternalLink href={AGPL_URL}>{AGPL_URL}</ExternalLink>
          </p>
        </section>
        <LegalLinks className='border-t pt-5' />
      </article>
    </div>
  )
}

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
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'

import { LegalLinks } from '@/components/legal-links'
import { LeoMark } from '@/components/leo-mark'
import { useSystemConfig } from '@/hooks/use-system-config'

import { startLionAnimation } from './lion/lion-animation'

type AuthLayoutProps = {
  children: React.ReactNode
}

/** The grid lion behind the brand panel, gold lines and porcelain nodes. */
function LionCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const anchorRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!canvasRef.current || !anchorRef.current) return
    return startLionAnimation(canvasRef.current, anchorRef.current)
  }, [])
  return (
    <>
      <canvas
        ref={canvasRef}
        aria-hidden='true'
        className='pointer-events-none absolute inset-0 size-full [--lion-dot:236,234,228] [--lion-gold:201,166,108] [--lion-line:201,166,108] [--lion-pulse:232,204,150] [--lion-stream:201,166,108]'
      />
      <div
        ref={anchorRef}
        aria-hidden='true'
        className='pointer-events-none absolute top-[4%] right-[-20%] aspect-[568/784] w-[70%] [--lion-opacity:.35] lg:right-[4%] lg:w-[min(440px,62%)] lg:[--lion-opacity:.75]'
      />
    </>
  )
}

/**
 * Claude服务站 sign-in, sign-up and password pages: the brand panel on the
 * left (ink, grid lion, what the service promises, who runs it) and the form
 * on the right, with the terms, privacy and open-source license links below.
 */
export function AuthLayout({ children }: AuthLayoutProps) {
  const { t } = useTranslation()
  const { systemName } = useSystemConfig()

  return (
    <div className='bg-background grid min-h-svh lg:grid-cols-[1.05fr_1fr]'>
      <aside className='relative flex min-h-[320px] flex-col overflow-hidden bg-[#0b0b0e] px-5 py-8 text-[#eceae4] sm:px-14 sm:py-12'>
        <div
          aria-hidden='true'
          className='absolute inset-0 bg-[linear-gradient(rgba(255,255,255,.04)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,.04)_1px,transparent_1px)] bg-[size:48px_48px]'
        />
        <LionCanvas />
        <Link to='/' className='relative z-10 flex w-fit items-center gap-2.5'>
          <LeoMark className='size-7' />
          <span>
            <b className='block text-[15px] font-semibold tracking-wide'>
              {systemName}
            </b>
            <span className='block text-[11px] tracking-[0.12em] text-[#7c7a74]'>
              LEOAPI
            </span>
          </span>
        </Link>
        <h2 className='relative z-10 mt-auto mb-4 pt-10 text-[28px] leading-[1.3] font-light sm:text-[34px]'>
          {t('High-quality AI APIs,')}
          <br />
          <em className='text-[#c9a66c] not-italic'>{t('for a select few')}</em>
        </h2>
        <ul className='relative z-10 mb-8 hidden text-[#b9b6ae] sm:block lg:mb-10'>
          {(
            [
              [
                'Full, native models',
                'Official Claude, GPT and Gemini models; no swapped models, no trimmed context',
              ],
              [
                'Transparent billing',
                'Tokens and charge of every call can be checked and exported',
              ],
              [
                'One person for you',
                'The same person looks after you from sign-up to support',
              ],
            ] as const
          ).map(([title, body]) => (
            <li key={title} className='border-t border-white/[0.08] py-2'>
              <b className='me-2.5 font-medium text-[#eceae4]'>{t(title)}</b>
              {t(body)}
            </li>
          ))}
        </ul>
        <small className='relative z-10 text-xs text-[#7c7a74]'>
          {t(
            'Operated by a company in Japan · an independent third-party service, not affiliated with Anthropic, OpenAI or Google'
          )}
        </small>
      </aside>

      <main className='flex items-center justify-center px-4 py-10'>
        <div className='flex w-full max-w-[360px] flex-col gap-6'>
          {children}
          <LegalLinks className='justify-center pt-2' />
        </div>
      </main>
    </div>
  )
}

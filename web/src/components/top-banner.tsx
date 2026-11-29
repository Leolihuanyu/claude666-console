/*
Claude服务站 changes to new-api, distributed under the same
GNU Affero General Public License v3.0 (see LICENSE and NOTICE).
*/
import { Megaphone, X } from 'lucide-react'
import { lazy, Suspense, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { useStatus } from '@/hooks/use-status'
import {
  parseTopBanner,
  readDismissedTopBanner,
  topBannerVersion,
  writeDismissedTopBanner,
} from '@/lib/top-banner'

// Markdown pulls in marked, DOMPurify and KaTeX; load it only when a banner
// is actually shown instead of on every first paint.
const Markdown = lazy(() =>
  import('@/components/ui/markdown').then((module) => ({
    default: module.Markdown,
  }))
)

/**
 * The admin's announcement (option `TopBanner`), shown above every page.
 * Closing it hides this text only: a new title or content shows it again.
 */
export function TopBanner() {
  const { t } = useTranslation()
  const { status } = useStatus()
  const banner = useMemo(() => parseTopBanner(status?.top_banner), [status])
  const version = banner ? topBannerVersion(banner) : null
  const [dismissed, setDismissed] = useState(readDismissedTopBanner)

  if (!banner || !version || dismissed === version) return null

  const dismiss = () => {
    writeDismissedTopBanner(version)
    setDismissed(version)
  }

  return (
    <section
      aria-label={banner.title || t('Announcement')}
      data-slot='top-banner'
      className='bg-accent text-foreground'
    >
      <div className='mx-auto flex max-w-6xl items-start gap-3 px-4 py-2.5 text-sm'>
        <Megaphone
          aria-hidden='true'
          className='text-primary mt-0.5 size-4 shrink-0'
        />
        <div className='max-h-[40vh] min-w-0 flex-1 overflow-y-auto'>
          {banner.title && (
            <p className='leading-relaxed font-medium'>{banner.title}</p>
          )}
          {banner.content && (
            <Suspense
              fallback={
                <p className='text-muted-foreground whitespace-pre-line'>
                  {banner.content}
                </p>
              }
            >
              <Markdown
                breaks
                className='text-muted-foreground [&_li]:my-0.5 [&_ol]:my-1 [&_p]:my-1 [&_ul]:my-1'
              >
                {banner.content}
              </Markdown>
            </Suspense>
          )}
        </div>
        <Button
          type='button'
          variant='ghost'
          size='icon-sm'
          className='-mt-0.5 -mr-1.5 shrink-0'
          aria-label={t('Close announcement')}
          onClick={dismiss}
        >
          <X aria-hidden='true' className='size-4' />
        </Button>
      </div>
    </section>
  )
}

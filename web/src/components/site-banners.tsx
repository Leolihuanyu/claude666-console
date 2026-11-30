/*
Claude服务站 changes to new-api, distributed under the same
GNU Affero General Public License v3.0 (see LICENSE and NOTICE).
*/
import { useEffect, useRef } from 'react'

import { LegacyHostBanner } from '@/components/legacy-host-banner'
import { TopBanner } from '@/components/top-banner'

// The banners sit in one fixed strip above everything, so the fixed public
// header, the sticky app header and the sidebar are pushed down by its
// measured height. The console layout is sized to the viewport and scrolls
// inside the inset, so it also shrinks by that height; otherwise the document
// scrolls and the page slides under the transparent sticky header. With no
// banner the strip is empty and the height is 0.
const OFFSET_CSS = `
html[data-site-banner] body { padding-top: var(--site-banner-h, 0px); }
html[data-site-banner] header.fixed.top-0,
html[data-site-banner] header.sticky.top-0 { top: var(--site-banner-h, 0px) !important; }
html[data-site-banner] [data-slot='sidebar-container'] {
  top: calc(var(--app-header-height, 0px) + var(--site-banner-h, 0px)) !important;
  height: calc(100svh - var(--app-header-height, 0px) - var(--site-banner-h, 0px)) !important;
}
html[data-site-banner] [data-slot='sidebar-wrapper'] {
  min-height: calc(100svh - var(--site-banner-h, 0px)) !important;
}
html[data-site-banner] [data-slot='sidebar-inset'] {
  height: calc(100svh - var(--app-header-height, 0px) - var(--site-banner-h, 0px)) !important;
}
html[data-site-banner] .peer[data-variant='inset'] ~ [data-slot='sidebar-inset'] {
  height: calc(100svh - var(--app-header-height, 0px) - var(--site-banner-h, 0px) - 1rem) !important;
}
`

/** Every page's top banners: the legacy-host notice and the admin's banner. */
export function SiteBanners() {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const node = ref.current
    if (!node) return
    const root = document.documentElement
    root.dataset.siteBanner = ''
    const sync = () =>
      root.style.setProperty('--site-banner-h', `${node.offsetHeight}px`)
    sync()
    const observer = new ResizeObserver(sync)
    observer.observe(node)
    return () => {
      observer.disconnect()
      delete root.dataset.siteBanner
      root.style.removeProperty('--site-banner-h')
    }
  }, [])

  return (
    <>
      <style>{OFFSET_CSS}</style>
      <div
        ref={ref}
        data-slot='site-banners'
        className='fixed inset-x-0 top-0 z-40'
      >
        <LegacyHostBanner />
        <TopBanner />
      </div>
    </>
  )
}

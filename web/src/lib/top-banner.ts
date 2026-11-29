/*
Claude服务站 changes to new-api, distributed under the same
GNU Affero General Public License v3.0 (see LICENSE and NOTICE).
*/

/** The banner as `/api/status` serves it (`top_banner`, null when off). */
export type TopBannerData = {
  title: string
  content: string
}

/**
 * The option value for a banner form: blank title and content turn the
 * banner off and are stored as an empty option.
 */
export function serializeTopBanner(values: TopBannerData): string {
  const title = values.title.trim()
  const content = values.content.trim()
  if (!title && !content) return ''
  return JSON.stringify({ title, content })
}

export const TOP_BANNER_DISMISSED_KEY = 'top-banner-dismissed'

/** Read `top_banner` from a status payload; anything unusable means off. */
export function parseTopBanner(value: unknown): TopBannerData | null {
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  const title = typeof record.title === 'string' ? record.title.trim() : ''
  const content =
    typeof record.content === 'string' ? record.content.trim() : ''
  if (!title && !content) return null
  return { title, content }
}

/**
 * A short fingerprint of the banner text. A dismissal is stored against it,
 * so editing the title or content brings the banner back for everyone.
 */
export function topBannerVersion(banner: TopBannerData): string {
  // FNV-1a over UTF-16 code units: stable, cheap, no crypto API needed.
  let hash = 0x811c9dc5
  const text = `${banner.title}\n${banner.content}`
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return `${(hash >>> 0).toString(36)}-${text.length}`
}

/** Storage can be blocked (private mode, disabled site data). */
export function readDismissedTopBanner(): string | null {
  try {
    return window.localStorage.getItem(TOP_BANNER_DISMISSED_KEY)
  } catch {
    return null
  }
}

export function writeDismissedTopBanner(version: string): void {
  try {
    window.localStorage.setItem(TOP_BANNER_DISMISSED_KEY, version)
  } catch {
    /* Dismissal then lasts only for this page view. */
  }
}

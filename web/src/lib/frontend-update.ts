/*
Claude服务站 changes to new-api, distributed under the same
GNU Affero General Public License v3.0 (see LICENSE and NOTICE).
*/

// A tab opened before a deploy keeps running the old bundle: index.html is
// no-cache but the console is a single-page app that never reloads it. On
// 2026-11-30 such tabs priced wallet presets with the old rate logic against
// the new 积分 settings. The production entry script carries a content hash
// (static/js/index.<hash>.js), so comparing it with the one in the current
// index.html tells whether a newer console is live.

const ENTRY_SCRIPT = /\/static\/js\/index\.([0-9a-f]{6,})\.js\b/

/** The entry script hash in an HTML document's text, or null (dev builds). */
export function entryHashFromHtml(html: string): string | null {
  return ENTRY_SCRIPT.exec(html)?.[1] ?? null
}

/** The entry script hash this tab was loaded with, or null outside production. */
export function loadedEntryHash(doc: Document = document): string | null {
  for (const script of doc.scripts) {
    const hash = entryHashFromHtml(script.getAttribute('src') ?? '')
    if (hash) return hash
  }
  return null
}

/**
 * Whether the server now serves a different console than this tab runs.
 * Network errors and unhashed (dev) builds count as "no update".
 */
export async function isNewerFrontendLive(
  loadedHash: string | null,
  fetchHtml: () => Promise<string> = async () => {
    const response = await fetch('/', { cache: 'no-store' })
    return response.ok ? response.text() : ''
  }
): Promise<boolean> {
  if (!loadedHash) return false
  try {
    const liveHash = entryHashFromHtml(await fetchHtml())
    return liveHash !== null && liveHash !== loadedHash
  } catch {
    return false
  }
}

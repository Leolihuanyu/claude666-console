/*
Claude服务站 changes to new-api, distributed under the same
GNU Affero General Public License v3.0 (see LICENSE and NOTICE).
*/
import { afterEach, describe, expect, it } from 'vitest'

import {
  entryHashFromHtml,
  isNewerFrontendLive,
  loadedEntryHash,
} from '@/lib/frontend-update'

const page = (hash: string) =>
  `<html><head><script defer src="/static/js/lib-react.91bc21a6cf.js"></script>` +
  `<script defer src="/static/js/index.${hash}.js"></script></head></html>`

afterEach(() => {
  document.head.innerHTML = ''
})

describe('entryHashFromHtml', () => {
  it('reads the hash of the entry script, not of other chunks', () => {
    expect(entryHashFromHtml(page('77e23a5307'))).toBe('77e23a5307')
  })

  it('finds nothing in an unhashed dev build', () => {
    expect(
      entryHashFromHtml('<script defer src="/static/js/index.js"></script>')
    ).toBeNull()
  })
})

describe('loadedEntryHash', () => {
  it('reads the entry script this document loaded', () => {
    const script = document.createElement('script')
    script.setAttribute('src', '/static/js/index.56e16155fd.js')
    document.head.append(script)
    expect(loadedEntryHash()).toBe('56e16155fd')
  })

  it('is null when no hashed entry script is present', () => {
    expect(loadedEntryHash()).toBeNull()
  })
})

describe('isNewerFrontendLive', () => {
  it('reports an update when the live index names another entry script', async () => {
    await expect(
      isNewerFrontendLive('56e16155fd', async () => page('77e23a5307'))
    ).resolves.toBe(true)
  })

  it('reports no update when the live index is the same build', async () => {
    await expect(
      isNewerFrontendLive('77e23a5307', async () => page('77e23a5307'))
    ).resolves.toBe(false)
  })

  it('reports no update when the check fails or the page is unexpected', async () => {
    await expect(
      isNewerFrontendLive('77e23a5307', async () => {
        throw new Error('offline')
      })
    ).resolves.toBe(false)
    await expect(
      isNewerFrontendLive('77e23a5307', async () => '<html></html>')
    ).resolves.toBe(false)
  })

  it('never checks in a dev build', async () => {
    await expect(
      isNewerFrontendLive(null, async () => page('77e23a5307'))
    ).resolves.toBe(false)
  })
})

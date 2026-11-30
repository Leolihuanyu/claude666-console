/*
Claude服务站 changes to new-api, distributed under the same
GNU Affero General Public License v3.0 (see LICENSE and NOTICE).
*/
import { renderHook } from '@testing-library/react'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useFrontendUpdateNotice } from '@/hooks/use-frontend-update-notice'

function serveIndex(hash: string) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({
      ok: true,
      text: async () =>
        `<script defer src="/static/js/index.${hash}.js"></script>`,
    }))
  )
}

beforeEach(() => {
  vi.useFakeTimers()
  const script = document.createElement('script')
  script.setAttribute('src', '/static/js/index.56e16155fd.js')
  document.head.append(script)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  document.head.innerHTML = ''
})

describe('useFrontendUpdateNotice', () => {
  it('shows one reload notice after a newer console is deployed', async () => {
    serveIndex('77e23a5307')
    const info = vi.spyOn(toast, 'info').mockReturnValue('frontend-update')
    renderHook(() => useFrontendUpdateNotice())

    await vi.advanceTimersByTimeAsync(10 * 60 * 1000)
    await vi.advanceTimersByTimeAsync(10 * 60 * 1000)

    expect(info).toHaveBeenCalledTimes(1)
    expect(info.mock.calls[0][1]).toMatchObject({
      id: 'frontend-update',
      duration: Infinity,
    })
  })

  it('stays quiet while the deployed console is the one running', async () => {
    serveIndex('56e16155fd')
    const info = vi.spyOn(toast, 'info').mockReturnValue('frontend-update')
    renderHook(() => useFrontendUpdateNotice())

    await vi.advanceTimersByTimeAsync(10 * 60 * 1000)

    expect(fetch).toHaveBeenCalledWith('/', { cache: 'no-store' })
    expect(info).not.toHaveBeenCalled()
  })
})

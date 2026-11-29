/*
Claude服务站 changes to new-api, distributed under the same
GNU Affero General Public License v3.0 (see LICENSE and NOTICE).
*/
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { TopBanner } from '@/components/top-banner'
import { api } from '@/lib/api'
import { TOP_BANNER_DISMISSED_KEY } from '@/lib/top-banner'

let topBanner: unknown

function renderBanner() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      <TopBanner />
    </QueryClientProvider>
  )
}

beforeEach(() => {
  window.localStorage.clear()
  topBanner = null
  vi.spyOn(api, 'get').mockImplementation(async (url) => {
    if (url === '/api/status') {
      return { data: { success: true, data: { top_banner: topBanner } } }
    }
    throw new Error(`Unexpected request: ${url}`)
  })
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('TopBanner', () => {
  it('shows the title and Markdown content from the status', async () => {
    topBanner = { title: '计费单位调整', content: '1 元 = **1 积分**' }
    renderBanner()

    const region = await screen.findByRole('region', { name: '计费单位调整' })
    expect(region).toHaveTextContent('计费单位调整')
    expect(
      await screen.findByText('1 积分', { selector: 'strong' })
    ).toBeVisible()
  })

  it('renders nothing when the banner is off', async () => {
    topBanner = null
    const { container } = renderBanner()

    await vi.waitFor(() => expect(api.get).toHaveBeenCalled())
    expect(container).toBeEmptyDOMElement()
  })

  it('stays closed after closing until the text changes', async () => {
    topBanner = { title: '公告', content: '第一版' }
    const user = userEvent.setup()
    const first = renderBanner()

    await user.click(
      await screen.findByRole('button', { name: 'Close announcement' })
    )
    expect(screen.queryByRole('region')).not.toBeInTheDocument()
    expect(window.localStorage.getItem(TOP_BANNER_DISMISSED_KEY)).toBeTruthy()
    first.unmount()

    const reopened = renderBanner()
    await vi.waitFor(() => expect(api.get).toHaveBeenCalledTimes(2))
    expect(screen.queryByRole('region')).not.toBeInTheDocument()
    reopened.unmount()

    topBanner = { title: '公告', content: '第二版' }
    renderBanner()
    expect(await screen.findByRole('region', { name: '公告' })).toBeVisible()
  })

  it('still shows and closes when storage is blocked', async () => {
    topBanner = { title: '', content: '维护通知' }
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    const user = userEvent.setup()
    renderBanner()

    const region = await screen.findByRole('region', { name: 'Announcement' })
    await user.click(screen.getByRole('button', { name: 'Close announcement' }))
    expect(region).not.toBeInTheDocument()
  })
})

/*
Claude服务站 changes to new-api, distributed under the same
GNU Affero General Public License v3.0 (see LICENSE and NOTICE).
*/
import { describe, expect, it } from 'vitest'

import {
  parseTopBanner,
  serializeTopBanner,
  topBannerVersion,
} from '@/lib/top-banner'

describe('parseTopBanner', () => {
  it('keeps a trimmed title and content', () => {
    expect(parseTopBanner({ title: ' 公告 ', content: '\n正文\n' })).toEqual({
      title: '公告',
      content: '正文',
    })
  })

  it.each([null, undefined, '', 'text', 1, {}, { title: ' ', content: '' }])(
    'treats %j as no banner',
    (value) => {
      expect(parseTopBanner(value)).toBeNull()
    }
  )

  it('ignores non-string fields', () => {
    expect(parseTopBanner({ title: 1, content: '正文' })).toEqual({
      title: '',
      content: '正文',
    })
  })
})

describe('topBannerVersion', () => {
  it('is the same for the same text', () => {
    expect(topBannerVersion({ title: 'a', content: 'b' })).toBe(
      topBannerVersion({ title: 'a', content: 'b' })
    )
  })

  it('changes when the title or the content changes', () => {
    const base = topBannerVersion({ title: 'a', content: 'b' })
    expect(topBannerVersion({ title: 'a2', content: 'b' })).not.toBe(base)
    expect(topBannerVersion({ title: 'a', content: 'b2' })).not.toBe(base)
    // Moving text between the fields is a different banner too.
    expect(topBannerVersion({ title: 'ab', content: '' })).not.toBe(base)
  })
})

describe('serializeTopBanner', () => {
  it('stores trimmed title and content as the option JSON', () => {
    expect(
      JSON.parse(serializeTopBanner({ title: ' 公告 ', content: '正文\n' }))
    ).toEqual({ title: '公告', content: '正文' })
  })

  it('stores an empty option when both fields are blank', () => {
    expect(serializeTopBanner({ title: '  ', content: '\n' })).toBe('')
  })

  it('keeps a content-only banner', () => {
    expect(
      JSON.parse(serializeTopBanner({ title: '', content: '维护' }))
    ).toEqual({ title: '', content: '维护' })
  })
})

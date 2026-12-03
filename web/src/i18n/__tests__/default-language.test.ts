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
import { createInstance } from 'i18next'
import LanguageDetector from 'i18next-browser-languagedetector'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { i18nInitOptions, SUPPORTED_LANGUAGES } from '../init-options'

const resources = Object.fromEntries(
  SUPPORTED_LANGUAGES.map((code) => [code, { translation: {} }])
)

async function detectInterfaceLanguage() {
  const instance = createInstance()
  await instance.use(LanguageDetector).init({ ...i18nInitOptions, resources })
  return instance.language
}

function useBrowserLanguages(languages: string[]) {
  vi.spyOn(window.navigator, 'languages', 'get').mockReturnValue(languages)
  vi.spyOn(window.navigator, 'language', 'get').mockReturnValue(languages[0])
}

beforeEach(() => {
  window.localStorage.clear()
})

afterEach(() => {
  window.localStorage.clear()
  vi.restoreAllMocks()
})

it.each([['ja-JP', 'ja'], ['en-US', 'en'], ['zh-TW']])(
  'starts in Simplified Chinese when the browser prefers %s and nothing is stored',
  async (...languages: string[]) => {
    useBrowserLanguages(languages)

    expect(await detectInterfaceLanguage()).toBe('zhCN')
  }
)

it.each(['en', 'ja', 'zhTW'])(
  'keeps the language the user picked (%s) when it is stored',
  async (stored) => {
    useBrowserLanguages(['ja-JP'])
    window.localStorage.setItem('i18nextLng', stored)

    expect(await detectInterfaceLanguage()).toBe(stored)
  }
)

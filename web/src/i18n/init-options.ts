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
import type { InitOptions } from 'i18next'

import { convertDetectedLanguage } from './languages'

export const SUPPORTED_LANGUAGES = [
  'en',
  'zhCN',
  'fr',
  'ru',
  'ja',
  'vi',
  'zhTW',
] as const

/**
 * i18next options shared by the app instance and its tests.
 *
 * Most customers read Simplified Chinese, so the interface starts in zhCN
 * instead of following the browser language (a Japanese browser used to get
 * the Japanese sign-up page). Only a language the user picked themselves —
 * cached in localStorage by the language switcher — overrides it.
 */
export const i18nInitOptions: InitOptions = {
  fallbackLng: 'zhCN',
  supportedLngs: [...SUPPORTED_LANGUAGES],
  load: 'currentOnly',
  nsSeparator: false, // Allow literal colons in keys (e.g., URLs, labels)
  interpolation: {
    escapeValue: false, // not needed for react as it escapes by default
  },
  detection: {
    order: ['localStorage'],
    caches: ['localStorage'],
    // Older builds cached browser tags such as `zh-CN`; map them onto our
    // `zhCN`/`zhTW` codes so a stored choice keeps working.
    convertDetectedLanguage,
  },
}

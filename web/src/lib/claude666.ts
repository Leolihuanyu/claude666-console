/*
Claude服务站 changes to new-api, distributed under the same
GNU Affero General Public License v3.0 (see LICENSE and NOTICE).
*/

/**
 * Wallet referral card. It still stays hidden while ReferralInviterBonus is 0,
 * since referrals are rewarded on the invitee's first top-up only.
 */
export const SHOW_AFFILIATE = true

/**
 * Keep the console as plain as the marketing site: the sidebar toggles in the
 * profile, the theme drawer, the overview shortcuts (they repeat the sidebar)
 * and the always-open pricing filter column are hidden. Every feature they lead
 * to is still reachable from the sidebar or the pricing toolbar's filter.
 */
export const SIMPLE_CONSOLE = true

/**
 * Terminal setup for Claude Code. Customers mostly use Claude Code, so the
 * overview shows this instead of upstream's OpenAI-style curl example.
 * `endpoint` may be a bare origin or a full `/v1/...` URL.
 */
export function claudeCodeSetup(endpoint: string, apiKey: string): string {
  const baseUrl = endpoint.replace(/\/v1(\/.*)?$/, '').replace(/\/+$/, '')
  return [
    `export ANTHROPIC_BASE_URL=${baseUrl}`,
    `export ANTHROPIC_AUTH_TOKEN=${apiKey}`,
    'claude',
  ].join('\n')
}

/**
 * Base URL customers put into Claude Code or an SDK. The console is served at
 * `console.<domain>` and the same backend at `api.<domain>`; customers should
 * see the api host (the one on claude666.top), while password-reset and
 * payment return links keep using `ServerAddress`, the console host. Any other
 * host is returned unchanged, so local development is unaffected.
 */
export function apiBaseUrl(address: string): string {
  try {
    const url = new URL(address)
    if (url.hostname.startsWith('console.')) {
      url.hostname = `api.${url.hostname.slice('console.'.length)}`
    }
    return url.origin
  } catch {
    return address
  }
}

/**
 * Setup guides for tools other than Claude Code. The steps live on the
 * marketing site (one copy to maintain); `#id` opens that tool's dialog there.
 * `label` is a product name, or an i18n key when `translate` is set.
 */
export const TOOL_GUIDE_URL = 'https://leoapi.ai/guides/api-quickstart'

/** Help links in the sidebar: the site's setup guide and its contact section. */
export const DOCS_URL = TOOL_GUIDE_URL
export const CONTACT_URL = 'https://leoapi.ai/#contact'

/** The site's terms of service and privacy policy (one copy, on the site). */
export const TERMS_URL = 'https://leoapi.ai/terms'
export const PRIVACY_URL = 'https://leoapi.ai/privacy'

/**
 * Source of this console, offered under AGPL-3.0 §13 on the open-source
 * license page, with the upstream project it is based on.
 */
export const SOURCE_URL = 'https://github.com/Leolihuanyu/claude666-console'
export const UPSTREAM_SOURCE_URL = 'https://github.com/QuantumNous/new-api'

export const TOOL_GUIDES: { id: string; label: string; translate?: boolean }[] =
  [
    { id: 'cc-switch', label: 'CC Switch' },
    { id: 'codex', label: 'Codex' },
    { id: 'opencode', label: 'OpenCode' },
    { id: 'deepseek-harness', label: 'DeepSeek Harness' },
    { id: 'vscode', label: 'Cline / Roo Code' },
    { id: 'chat', label: 'Cherry Studio' },
    { id: 'sdk', label: 'Code (SDK)', translate: true },
    { id: 'other', label: 'Other tools', translate: true },
  ]

/** Puts enterprise groups first and keeps the order of everything else. */
export function enterpriseGroupsFirst<T>(
  items: T[],
  isEnterprise: (item: T) => boolean
): T[] {
  const enterprise = items.filter(isEnterprise)
  if (enterprise.length === 0) return items
  return [...enterprise, ...items.filter((item) => !isEnterprise(item))]
}

/**
 * Admin option label of an enterprise group: "ent_acme · Acme 专属". `name`
 * is what `/api/group/enterprise` returned, already translated.
 */
export function enterpriseGroupOptionLabel(group: string, name: string) {
  return name ? `${group} · ${name}` : group
}

/**
 * Most card values the `CardTopupFaceValues` option accepts; the card top-up
 * page lays them out in at most two rows of six on desktop. Same limit as
 * `setting/card_topup.go`.
 */
export const MAX_CARD_FACE_VALUES = 12

/**
 * Reads the admin's comma-separated card values ("50, 100,200") into the
 * sorted, de-duplicated list `CardTopupFaceValues` stores. Blank input is
 * `[]` (no card values on the page); anything other than positive whole
 * numbers, or more than `MAX_CARD_FACE_VALUES` values, is `null`.
 */
export function parseCardFaceValuesInput(input: string): number[] | null {
  const parts = input.split(/[,，\s]+/).filter((part) => part !== '')
  if (!parts.every((part) => /^\d+$/.test(part))) return null
  const values = [...new Set(parts.map(Number))].sort((a, b) => a - b)
  if (values.some((value) => value <= 0 || !Number.isSafeInteger(value))) {
    return null
  }
  return values.length > MAX_CARD_FACE_VALUES ? null : values
}

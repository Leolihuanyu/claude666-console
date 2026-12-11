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
 * Card values sold in the Yunmao (云猫) shop that `TopUpLink` points to, as
 * listed there on 2026-12-11: ¥1 buys a code worth 1 credit. Only shown on the
 * card top-up page; the codes themselves are ordinary redemption codes.
 */
export const CARD_FACE_VALUES = [20, 50, 100, 200, 500, 1000, 2000]

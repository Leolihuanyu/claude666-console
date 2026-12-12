# Claude服务站 modifications

This repository is a fork of [new-api](https://github.com/QuantumNous/new-api)
by QuantumNous, used as the customer console of Claude服务站. It is distributed
under the same GNU Affero General Public License v3.0; see `LICENSE` and
`NOTICE`. Frontend design and development by New API contributors.

Changes made in this fork (branch `claude666`):

- `web/src/styles/theme.css`: colors, font stack and radius follow the
  Claude服务站 site.
- `web/src/styles/claude666.css` (new): panels without outlines or shadows,
  no gradient or glass decoration, single accent for decorative icons, light
  stat numbers, medium-weight headings.
- `web/src/lib/claude666.ts` (new): switches for this fork (`SHOW_AFFILIATE`,
  `SIMPLE_CONSOLE`) and the Claude Code setup snippet.
- `web/src/routes/index.tsx`: the console root redirects to the dashboard
  instead of showing a landing page.
- Overview dashboard: customer-oriented setup guide (top up, create a key,
  set up Claude Code) with a Claude Code snippet in place of the curl example;
  shortcuts card hidden.
- Wallet: the referral card states the first top-up referral rule below and
  is shown only while `ReferralInviterBonus` is above 0 (`SHOW_AFFILIATE` is
  now on). Profile: sidebar toggles hidden. Header: theme
  drawer hidden. Pricing: filter column moved into the toolbar's filter sheet,
  hero glow removed.
- `web/src/components/ui/icon-badge.tsx`: exposes `data-slot` / `data-tone` for
  styling.
- API base URL shown to customers (key connection info, CC Switch, chat
  presets, model details, overview snippet) maps the `console.` host to the
  `api.` host via `apiBaseUrl` in `web/src/lib/claude666.ts`; `ServerAddress`
  stays the console host for password-reset and payment return links.
- Direct Alipay top-up (电脑网站支付): `setting/payment_alipay.go`,
  `controller/topup_alipay.go`, `model/topup_alipay.go` and the Alipay tab in
  the payment settings. When configured, the wallet's "alipay" method is
  routed to it instead of Epay; Alipay notifies `/api/alipay/notify`, and
  `/api/alipay/return` confirms the order with `alipay.trade.query`. An
  optional bonus is credited on a user's first successful money top-up.
  Uses `github.com/smartwalle/alipay/v3`.
- Top-up price tiers: option `TopUpPriceTiers` (JSON such as
  `[{"min_amount":250,"price":2}]`, `setting/topup_price_tiers.go`). A single
  top-up of `min_amount` USD or more is charged `price` CNY per USD; the
  reached tier with the largest `min_amount` applies. `getPayMoney` takes the
  cheaper of that and the regular price (group top-up ratio and amount
  discount), so tiers never stack with an enterprise ratio. `/api/user/topup/info`
  returns `price_tiers` that are cheaper for the user and adds the tier rate
  to `discount` for presets without their own discount; the wallet lists the
  tiers under the custom amount. Edited in the payment settings' General tab.
- Referral rewards on the invitee's first paid top-up instead of at sign-up:
  options `ReferralInviterBonus` (USD, to the inviter's referral rewards
  `aff_quota` / `aff_history`), `ReferralInviteeBonus` (USD, to the invitee's
  balance with the top-up) and `ReferralMinTopUp` (USD, smallest qualifying
  first top-up, 0 = any), all 0 by default. Paid in `RechargeAlipay`'s
  transaction (bonuses now passed as `model.AlipayBonus`); edited in the
  Alipay tab. Sign-up rewards `QuotaForInviter` / `QuotaForInvitee` are meant
  to stay 0, and the inviter's invite count now grows on every invited
  registration even when `QuotaForInviter` is 0.
- Overview: under the three setup steps, links to the per-tool setup guides
  on the site (`TOOL_GUIDES` / `TOOL_GUIDE_URL` in `web/src/lib/claude666.ts`).
- API path fallback for mistyped base URLs: `router/api_path_fallback.go`
  (`APIPathFallback`, wrapped around the Gin engine in `main.go`) rewrites the
  path before routing, so the request runs the normal `/v1` chain (auth, rate
  limit, billing, logs; logs show the `/v1` path). `/v1/v1/...` becomes
  `/v1/...`; POST `/messages`, `/chat/completions`, `/completions`,
  `/responses`, `/embeddings` get `/v1`; GET `/models` gets `/v1` only with
  `x-api-key` or `Authorization: Bearer`, because `/models` is also a console
  page (browsers never send those on navigation; `Basic` is ignored for
  consoles behind HTTP basic auth). `/messages/count_tokens` is not rewritten
  because `/v1/messages/count_tokens` is disabled upstream.
- Non-GET/HEAD/OPTIONS requests that no route took and that are outside
  `/v1`, `/api`, `/assets` (POST `/` and the like) get a 404 OpenAI-style error
  (`code: invalid_url`) with a Chinese/English hint naming the base URLs,
  instead of the console HTML with 200 (`wrongPathGuard` in
  `router/web-router.go`, also on the `FRONTEND_BASE_URL` redirect in
  `router/main.go`; `controller.RelayWrongPath`). The address is
  `ServerAddress` with `console.` mapped to `api.`, as in `apiBaseUrl`.
- New translation keys for the texts above in `web/src/i18n/locales/*.json`.
- Gemini actions the relay does not serve: `rejectUnservedGeminiAction` in
  `router/relay-router.go` runs before auth on `/v1` and `/v1beta`. POST
  `models/{m}:countTokens` gets a Gemini-format 501 `UNIMPLEMENTED`, any other
  action outside generateContent / streamGenerateContent / embedContent /
  batchEmbedContents / predict / predictLongRunning a 404 `NOT_FOUND`. Before,
  `/v1/models/{m}:countTokens` (google-genai's default `v1`) ran as a billed
  generateContent; consume logs with `other.request_path` ending in
  `:countTokens` are those requests.
- Claude models that refuse sampling controls: option
  `claude.sampling_unsupported_models` (JSON array of model-name fragments,
  case-insensitive substring match, default `["claude-haiku-5-5",
  "claude-sonnet-5-5"]`, `setting/model_setting/claude.go`). Native
  `/v1/messages` requests to a matching upstream model have `temperature`,
  `top_p` and `top_k` removed before conversion (`removeUnsupportedClaudeSampling`
  in `relay/claude_handler.go`, logged as conversion diagnostic
  `claude_sampling_removed`), like the chat conversion already did. Body
  pass-through is not touched. No console UI yet; set it with `PUT /api/option`.
- `GET /v1/models/{id}` (`RetrieveModel` in `controller/model.go`) looks the
  model up in the token's own list (`userVisibleModels`, shared with
  `ListModels`) instead of a static built-in list: 200 with the model object
  (Anthropic format with `x-api-key` + `anthropic-version`), otherwise 404
  (`model_not_found`, or Anthropic `not_found_error`).
- Anthropic-format errors: `error.type` is always an Anthropic type, kept
  from the upstream or derived from the status code (`claudeErrorType` in
  `relaykit/types/error.go`; a missing upstream type used to print `"<nil>"`).
  `upstreamErrorMessage` in `service/error.go` moves an upstream gateway's
  `(request id: …)` from the message to the server log, so the client sees
  only ours, and appends `(param: …)` when the upstream names one outside
  the message.
- Setup wizard ("一键接入") on the keys page: a button on every key row opens
  `SetupWizardDialog` (`web/src/features/keys/components/setup-wizard/`). The
  customer picks an app from an icon grid with search, then gets one of four
  guides: the site's setup script (`curl -fsSL https://leoapi.ai/setup.sh |
  bash` / `irm https://leoapi.ai/setup.ps1 | iex`, which asks for the key; the
  command carries none; the Mac double-click version is
  `leoapi.ai/setup/leoapi-setup-mac.zip`, because a downloaded `.command`
  loses its execute bit; the Windows tab is labelled beta, since that script
  has not run on a real machine yet), one-click import buttons (CC Switch, Cherry Studio
  with `type: new-api`, Chatbox, NextChat), a card of values with copy buttons
  and steps, or "not supported" with alternatives. The clients are data in
  `web/src/features/keys/lib/setup-clients.ts` (add a client there); address
  spellings and links are built in `setup-links.ts` from the setup table in
  leoapi-ops (`docs/clients/`, tested 2026-11-27). Links and snippets are built
  in the browser from the key the page already fetches; the key is masked on
  screen, copied in full, never put into an `href` or browser storage, and no
  new backend endpoint was added. Snippets use the key's own model list
  (default `claude-sonnet-5-5`, else the first model). Cursor is marked
  experimental (Claude through our address is untested); Coze SaaS is
  "not verified". The Codex manual snippet puts the key in
  `experimental_bearer_token`, like the script: Codex desktop opened from the
  Dock does not read `~/.zshrc`. There are no screenshots of third-party
  apps and none are faked: without one nothing is shown. Instead, clients
  whose docs record the menu path (`menuPath`, labels as the app shows them,
  official docs or source only; community-only or guessed paths left out)
  get a drawn path diagram (`menu-path-diagram.tsx`): one box per level, the
  last highlighted, with the values to fill in below and the key masked.
- CC Switch dialog: every model field is optional, and the link carries a
  balance script (`ccSwitchUsageScript`) that asks `/api/usage/token/` with
  the key itself instead of the guide's `/api/user/self`, which would need the
  account's system access token in the link.
- 积分 billing (1 元 = 1 积分): balances, prices and bonuses are in quota
  units shown through the CUSTOM display type with symbol `积分` at rate 1;
  word symbols such as `积分` follow the number ("10 积分", `withCurrencySymbol`
  in `web/src/lib/currency.ts`, `operation_setting.FormatQuotaUnits` on the
  server, also used by `logger.FormatQuota`), signs such as `€` precede it.
  The wallet presets, referral rule, tier line, Alipay order subject and the
  CC Switch balance script follow the display type instead of a hard-coded
  `$`/USD; under CUSTOM the wallet converts with the custom rate, not
  `USDExchangeRate`. Tier, bonus and referral amounts (`TopUpPriceTiers`,
  `AlipayFirstTopUpBonus`, `Referral*`) are quota units; `[]` turns tiers off.
- Groups by display name: the key drawer, its Auto order and the key list show
  a group's `UserUsableGroups` name (e.g. `Claude满血`) with its ratio instead
  of the internal key (`default`).
- Top banner: option `TopBanner` (JSON `{"title","content"}`, content in
  Markdown, `setting/top_banner.go`; empty or both fields blank = off, title at
  most 200 and content 5000 characters) is served as `top_banner` in
  `/api/status` and shown above every page by `SiteBanners`
  (`web/src/components/site-banners.tsx`, which also holds the legacy-host
  notice and pushes headers down by the strip's height). Closing it stores a
  fingerprint of the text in localStorage (`top-banner-dismissed`), so changed
  text shows again. Edited under System settings → Site → Top banner.
- `claude666-image.yml` run by hand on another branch tags the image
  `preview-<sha>` only; `claude666-<sha>` and `claude666-latest` come from the
  `claude666` branch alone.
- Partner program (博主分成, branch `feature/partner-program`): tables
  `partners` (keyed by user id: `commission_rate` %, `commission_months`,
  `tier_bonus_enabled`, `enabled`) and `partner_settlements` (one row per
  partner and month `YYYY-MM`: `adjustment` CNY added to that month's base,
  `remark`, `status` unpaid/paid, `paid_at`, and `paid_base` /
  `paid_commission` frozen when paid), `model/partner.go`. Commission is
  computed from `top_ups` on read: successful `alipay`/`epay`/`usdt` orders (CNY
  `money`) of users whose `inviter_id` is the partner, completed within
  `commission_months` of the invitee's `created_at`; each payment's share is
  rounded to the fen, a month adds the rounded share of its adjustment; months
  and windows are in China time (UTC+8). Only a finished month can be marked
  paid; there is no payout threshold (whatever is owed is paid). Partners see
  `/partner` (sidebar item only when `/api/user/self` says `is_partner`;
  `GET /api/user/partner/self` answers only active partners) with masked
  invitee names (first two characters + `***`) and no ids, emails or costs.
  Admins use `/partners` (`/api/partner…`): partner settings, a custom
  invite code (3–32 of `a-z0-9_-`, stored lower case, unique ignoring case
  including deleted users; `GetUserIdByAffCode` also tries the lower-case
  form), adjustments and payouts. Options (edited on that page by root):
  `PartnerFirstTopUpTiers` (JSON in 积分, default
  `[{"min_amount":100,"bonus":30},{"min_amount":1000,"bonus":300}]`; the
  highest reached tier is added to a partner invitee's first paid top-up in
  `settlePaidTopUp`'s transaction, never counted in the commission base),
  `PartnerReferralBonusEnabled` and `PartnerAlipayFirstTopUpBonusEnabled`
  (both off: a partner invitee gets neither the `Referral*` rewards nor
  `AlipayFirstTopUpBonus`, and the partner gets no `ReferralInviterBonus`).
  Like the other bonuses, the tier bonus is paid by the direct Alipay and
  USDT paths only.
- Customer console redesign (狮子API, branch `feature/console-redesign`, design
  `狮子API-控制台设计稿.html`): tokens in `web/src/styles/theme.css` follow
  leoapi.ai `site.css` (porcelain / ink / gold, night blue in dark mode), cards
  get a hairline ring (`claude666.css`), the layout defaults to the flat
  `sidebar` variant, the logo and favicons are the site's L mark
  (`public/favicon.svg`, `logo.png`, `favicon.ico`, `components/leo-mark.tsx`).
  Sidebar (`use-sidebar-data.ts`): 概览 `/dashboard/overview`, 对话
  `/conversation`, API Key, 用量明细 `/usage`, 钱包与账单 `/billing`, 模型与价格
  `/prices` (the model square inside the console, `Pricing embedded`); 合作 →
  推广中心 for partners; 帮助 → docs and support links (`DOCS_URL`,
  `CONTACT_URL`), account settings. Playground, chat presets, the admin
  dashboard, usage/audit/task logs and the wallet moved to a 工具 group shown to
  admins only (routes still guard themselves); customers also lose the top-nav
  links and search in the header, and get a theme switch there. The sidebar
  foot shows the account and balance plus the legal links.
  `SectionPageLayout` gained `Description` and `contained` (1180px column).
- Customer pages live in `web/src/features/console/`: overview (balance with
  days left at the last 7 days' average, this month against the same days of
  last month, today's requests / success rate and tokens / cache hit rate,
  14-day stacked spend by Claude / GPT / Gemini / other, service status,
  connection info reusing `ToolSetup`, this month by model), usage (filters,
  totals, table, CSV export of up to 10,000 rows, a dialog with official price
  × tokens × group ratio per request, failed requests marked not charged),
  billing (tiers 20–1000 priced through the existing top-up info, payment
  methods, balance and totals, redemption code, records with bonuses) and the
  conversation page (`chat/`): ChatGPT-style history grouped by date, model
  picker, Markdown replies, per-reply tokens and charge read back from the
  usage log by `X-Oneapi-Request-Id`, conversation total; it sends through
  `/pg/chat/completions` with the user's own group, so it bills like an API
  call. History stays in the browser (`localStorage`
  `leoapi:chat-threads:v1`, 50 conversations), as upstream's playground keeps
  none on the server. Pure logic is in `features/console/lib` with tests.
- Backend for those pages: `GET /api/user/console/overview` (balance, today
  from the logs, daily spend per model for 62 China-time days from
  `quota_data` plus this node's unflushed cache), `GET
  /api/user/console/service-status` (all users' consume/error logs of the last
  15 minutes per family: ok / degraded when at least 3 and a fifth failed /
  unknown without traffic, median `frt`; cached a minute) and `GET
  /api/log/self/summary` (same filters as `/api/log/self`; cache reads summed
  from the newest 20,000 rows). `/api/log/self` also takes `types=2,5`.
  `model/console_overview.go`, `controller/console_overview.go`; access-token
  scopes `usage:read`. Failure counts rely on error logs being enabled.
- Usage page time range: besides the presets (browser-local days) the select
  has 自定义…, a dialog with start and end to the minute in local time
  (`components/custom-range-dialog.tsx`, rules in `lib/usage-range.ts`): end
  not before start, not after now, and no longer than the status'
  `log_max_range_days` (365 by default), checked as `limitLogTimeRange` does.
  The end minute counts whole (`end_timestamp` = :59). Cards, table, chart and
  CSV all use the same parameters.
- Usage chart between the cards and the table (`components/usage-chart.tsx`,
  VChart): spend (default), requests, input or output tokens per hour, day or
  week, zero-filled. `GET /api/log/self/hours` (`SumUserUsageByHour`, same
  filters and range limit as `/summary`, `usage:read`) groups by hour with
  `created_at - ((created_at + offset) % 3600)`; `offset` (0–3599) is the
  sub-hour part of the browser's UTC offset. Input tokens add cache tokens
  from the same newest 20,000 rows as `/summary`, so the hours add up to the
  cards. Days and weeks (Monday start) are added up from hours in the browser.
  Ranges up to 7 days open by hour, up to 180 by day, longer by week; hours
  stop at 31 days, weeks need more than 14.
- `top_ups.bonus_quota` (new column, default 0): the bonus credited with an
  Alipay top-up (first top-up, referral invitee and partner tier bonuses), set
  in `RechargeAlipay`; older orders read 0. Shown as "+N 赠送" in the records.
- Sign-in, sign-up and password pages (`features/auth/auth-layout.tsx`): ink
  brand panel with the site's grid lion (`features/auth/lion/`, ported from
  `public/lion.js`, gold lines and porcelain nodes), promises and operator
  note; the form on the right; the aff invite code logic is unchanged.
  Every auth page and the console sidebar link 服务条款 / 隐私政策 (site pages)
  and 开源许可 `/open-source` (`features/legal/open-source.tsx`): the AGPL
  notice, the NOTICE attribution "Frontend design and development by New API
  contributors." with the upstream link, and this repository as the source.
- Fingerprints: `/api/status` no longer returns `version` and responses no
  longer carry `X-New-Api-Version`; the error page links support instead of
  upstream's issues. System mails are wrapped in a branded layout
  (`common.BrandedEmailHTML` in `SendEmail`) and their zh-CN texts rewritten.
  The system name, logo, docs link, about content and passkey display name
  are options (`SystemName`, `Logo`, `general_setting.docs_link`, `About`,
  passkey display name) and
  must be set on the server; license headers, LICENSE / NOTICE, module paths
  and storage keys are unchanged.
- Partner first top-up offer on the top-up page: `partners.public_name` (new
  column, ≤ 32 characters, edited in the partner form) is the only partner
  detail invitees see; empty falls back to the partner's invite code, never
  the username, email or display_name. `checkFirstTopUpEligibility`
  (`model/topup_alipay.go`) is the one rule for first top-up bonuses, used by
  `RechargeAlipay` and by `/api/user/topup/info`, which returns
  `partner_first_topup_tiers` and `partner_name` only while direct Alipay is on
  and the user qualifies (invited by an active partner with tiers on, tiers
  configured, no successful money top-up yet). `/billing` then shows
  "<name> 专属首充福利", "+N 赠送" on reaching tier cards and the credited total
  next to the price.
- Payment return notice: `/api/alipay/return` redirects to
  `/wallet?paid=<out_trade_no>`, which forwards to `/billing?paid=`. The page
  drops the parameter at once and reads the order through
  `GET /api/user/topup/result?trade_no=` (own orders only; another user's reads
  `not_found`): credited (naming the partner offer when the bonus came with
  it), processing (polled every 3 s for up to 60 s) or "未查到支付结果".
- Customer key and overview copy says "API Key" throughout (no "API 密钥" /
  "密钥" / "令牌" for keys). The interface starts in Simplified Chinese and only a
  language picked in the switcher (localStorage `i18nextLng`) overrides it.
  Table empty states stay centred in the visible width of a scrolled table.
- Enterprise groups (企业专供, branches `feature/enterprise-group`,
  `feature/enterprise-group-toggle`): a group that only its own users see.
  The option `EnterpriseGroups` (JSON `{"<group>":"<name the customer sees>"}`,
  `setting/enterprise_group.go`) lists them; it is edited with the
  「企业专属」 checkbox and the 「说明信息」 column of the pricing-group table
  (system settings → group settings), which writes `GroupRatio`,
  `UserUsableGroups` and `EnterpriseGroups` together and drops a deleted row
  from all of them. `setting.IsEnterpriseGroup` is the only rule: listed in
  `EnterpriseGroups`, or (compatibility with the first version) named
  `ent_<code>`. `service.GetUserUsableGroups` adds a user's own enterprise
  group with `service.EnterpriseGroupLabel` (a `GroupSpecialUsableGroup`
  entry for the group itself, then the `EnterpriseGroups` name, then
  `Enterprise exclusive` = "企业专供") and removes every other enterprise group,
  whatever `UserUsableGroups` or `GroupSpecialUsableGroup` say. Saving a
  `UserUsableGroups` or `EnterpriseGroups` value that would put a group in
  both is rejected (`setting.ValidateGroupVisibilityOption`, via
  `model.validateOptionValue`); `EnterpriseGroups` names are limited to
  letters, digits, `_` and `-` and may not be `default` or `auto`. The table
  keeps the two checkboxes exclusive and the settings card orders the option
  writes so a move between them never trips that check
  (`group-visibility-writes.ts`). Unchecking an `ent_` group does not make it
  ordinary (the prefix still counts), so rename such a group instead. The
  console never decides itself: `/api/user/self` and login return
  `enterprise_group`, `/api/user/self/groups` marks the user's enterprise
  group with `enterprise: true`, and the admin-only `/api/group/enterprise`
  maps every enterprise group to its customer-facing name (users list mark,
  user drawer group picker, channel group picker as "group · name" with the
  gold icon). The gold `EnterpriseBadge` (`components/enterprise-badge.tsx`)
  marks the header and user menu (instead of the raw group), the overview
  notice, the key drawer (enterprise group first, preselected for new keys,
  badge and ratio), the key list and the pricing-group table. The older
  `enterprise` group is not an enterprise group in this sense and is
  unchanged. Opening an account: `docs/enterprise-onboarding.md`.
- Gemini thinking-level model names: on a Gemini channel (type 24),
  `gemini-4-{carbon,neon,hydrogen,argon}-{minimal,low,medium,high,xhigh}` and
  `gemini-3.8-flash-…` go upstream as the bare ID with
  `generationConfig.thinkingConfig.thinkingLevel`, on both
  `/v1beta/models/...:generateContent` and `/v1/chat/completions`
  (`ParseGeminiEffortTail` in `relaykit/relayconvert/reasoning/suffix.go`,
  called from `parseRequestModelName` in `relay/helper/reasoning_suffix.go`).
  This does not need the global Gemini thinking adapter, which would also turn
  `-thinking` / `-thinking-<n>` / `-none` into budgets; other tails
  (`-tiered`, `-tts`, `-max`, …) and other channel types are untouched. The
  capability table (`relaykit/relayconvert/reasoning/gemini.go`) now knows
  carbon/neon/hydrogen: neon and hydrogen keep `xhigh` (default high), carbon,
  argon and 3.8 Flash turn `xhigh` into `high` (diagnostic
  `gemini_level_adjusted`, default medium), and `minimal` becomes `low`
  everywhere. The level in the name wins over `reasoning_effort` /
  `thinkingLevel` in the body (`MergeExplicitAndSuffix`). Billing still uses
  the requested name; the OpenAI-format response's `model` is the bare ID,
  as with model mapping. A channel whose upstream serves the tailed names
  itself sets `"gemini_keep_effort_suffix": true` in its settings JSON
  (no console field) to keep sending them verbatim.
- Responses stream lifecycle (branch `bugfix/responses-stream-events`):
  Codex printed `ERROR … OutputTextDelta without active item` once per turn
  on the gpt group. The gpt channels (type 1) pass `/v1/responses` through
  (`OaiResponsesStreamHandler`), and the aimover upstream sends a keep-alive
  disguised as `response.output_text.delta` (`"item_id":"SSE-Keep-Alive"`,
  `"SSE-Keep-Alive":true`, empty delta) before `response.created`.
  `isUpstreamResponsesKeepAlive` (`relay/channel/openai/relay_responses.go`)
  drops it there and in the Responses→Chat/Claude/Gemini handlers
  (`chat_via_responses.go`); the relay's own `: PING` comments keep idle
  connections open. The Chat→Responses converter used by Claude, Gemini and
  chat-only upstreams (`relaykit/relayconvert/internal/oai_chat/to_oai_responses_stream_resp.go`)
  now follows the OpenAI order under `EmitSequenceNumber` (all host paths):
  `response.in_progress` after `response.created`, `content_part.added` /
  `content_part.done` around the message text, and the open message or
  reasoning item is closed before another item is added (reasoning → message
  → function calls). `responses_stream_order_test.go` checks the lifecycle
  for chat, Claude and Gemini streams.
- Setup wizard, GPT keys: a key in the `gpt` group, or one whose models are
  all `gpt-` (`isGptOnlyKey` in `setup-links.ts`), gets "This key is in the GPT
  group. Choose Codex." with a button above the app grid. The Codex script
  guide lists `scriptNotes`: answer yes when the script asks 「设成默认吗？」
  (the desktop app reads only the default provider), then quit Codex fully
  (⌘Q) and reopen it.
- Empty Gemini streams are retried on another channel: Gemini 4 channels
  (types 24: 7, 10, 13, 14) answered 1-20% of OpenAI-format
  `/v1/chat/completions` stream requests with 200 and then ended the stream
  with no finish reason, output or usage, often right after the first chunk.
  `geminiStreamHandler` (`relay/channel/gemini/relay-gemini.go`, used by the
  Chat, Claude, Responses and native Gemini streams) now holds back leading
  frames that carry nothing for the client (no text, thought, function call,
  image, finish reason, usage or prompt feedback) and forwards them in order
  once one does. If upstream ends the stream (EOF) before that, only headers
  and keep-alive pings have reached the client, so the attempt returns a
  retryable 502 `empty_response`: the normal retry loop (`RetryTimes`) picks
  another channel, the attempt is not settled, and when retries run out the
  client gets that error (JSON, or an SSE error event once the stream
  started) and the pre-consumed quota is refunded. Timeouts, client
  disconnects and streams that already forwarded a frame are not retried.
  Evidence for the upstream provider: each such attempt adds
  `service.EmptyStreamEvidence` (channel ID, retry index, chunk count, first
  chunk and end times in ms since the request started, the last 1-2 raw
  upstream chunks masked and cut to 1KB each) to the request; it is written
  to `other.admin_info.empty_stream_interrupted` on the attempt's error log
  and on the consume log of a later successful attempt, and to a server log
  warning.
- Empty streams without usage are free: when upstream ends a stream normally
  (`done`, or EOF with a finish reason on Gemini) without reporting usage and
  without any output (no text, reasoning, tool call or image), the request
  settles at quota 0, the whole pre-consumed quota is refunded, and the
  consume log is still written with the estimated prompt tokens and
  `other.admin_info.empty_response_no_charge` = true. Reconciling 2026-12-10
  on Gemini channel 13 with the upstream `/v1/usage` found 538 fewer upstream
  requests than our 539 zero-output ones, so upstream neither records nor
  bills them; before this they were charged the local prompt estimate
  (`billing-usage-gemini-estimated`). Stream handlers mark the case with
  `service.MarkEmptyStreamNoCharge` (Gemini streams through
  `geminiStreamHandler`, OpenAI chat streams in `OaiStreamHandler`, Claude
  streams in `HandleStreamFinalResponse` when `message_start` carried no
  input usage); `PostTextConsumeQuota` waives only when the settled output is
  0 and there is no tool surcharge. Client disconnects, timeouts and scanner
  errors keep the estimate, and any output keeps the existing estimated
  billing. Native Responses streams (`ResponsesUsageAccumulator`, which bills
  the prompt once `response.created` arrived), Responses→Chat streams
  (`chat_via_responses.go`), Chat→Responses streams (`responses_via_chat.go`)
  and non-stream handlers are unchanged.
- Card top-up (sidebar 云猫充值, `/card-topup`,
  `web/src/features/console/card-topup.tsx`): customers buy a redemption
  code in the card shop that the `TopUpLink` setting points to and redeem it
  on the page (the existing `/api/user/topup` redemption; balance refreshes
  after). Three steps — buy, get the card code, redeem — with the shop's card
  values (option `CardTopupFaceValues`, ¥1 = 1 credit).
  Without `TopUpLink`, or while redemption is off (`enable_redemption`), the
  page only says it is not open and links to support. When no online gateway
  is enabled, 充值与账单 points to this page instead of support (support
  remains when `TopUpLink` is empty).
- The wallet is gone from the console: `/wallet` redirects to `/billing`
  (keeping `?paid=` from the Alipay return), the admin sidebar entry is
  removed and the profile menu, mobile drawer, admin dashboard card and the
  legacy `/console/topup` link go to 充值与账单. The referral card (link,
  pending / earned / invites, transfer to balance) moved to 充值与账单
  (`components/referral-section.tsx`, anchor `#referral`); it is shown while
  `ReferralInviterBonus` is above 0, and also while the user still has
  rewards to transfer after the bonus was set to 0. Creem and Waffo, which
  only the wallet could run, no longer count as online top-up on 充值与账单.
- 钱包与账单 (was 充值与账单; key `Wallet & billing`, route `/billing`
  unchanged; sidebar, page title, profile menu, mobile drawer and admin
  dashboard card): without an online gateway (`enable_online_topup` /
  `enable_stripe_topup`) the amount card is left out entirely, and the
  balance card (`components/balance-panel.tsx`) spans the page as one row:
  balance with a gold 充值 button to `/card-topup`, totals, and on the right
  the redemption code and bank transfer / invoice support. With a gateway the
  amount card and the balance column come back, without that button. Referral
  card and top-up records are unchanged.
- 云猫充值 layout: a gold hero with the balance and a large 去充值卡商店购买
  button, the card values (`CardTopupFaceValues`) as price cards that each
  open the shop, the three steps beside an enlarged redeem box (balance and a link
  to 钱包与账单 under it), and a four-question FAQ (where the code is, finding
  it again via the shop's 订单查询, failed redemption, invoices → support).
  `Button` gained a `brand` variant (ink text on gold) and an `xl` size.
- Card values on 云猫充值 are the option `CardTopupFaceValues` (JSON array
  of credits, default `[50,100,200,500,1000,2000]`; the 20-credit card was
  dropped on 2026-12-11), edited under 系统设置 → 计费 → 额度设置 next to the
  top-up link as 云猫充值页面值（积分）: a comma list that the form sorts and
  de-duplicates before saving it as JSON. The backend
  (`setting/card_topup.go`, checked in `validateOptionValue`) only accepts
  positive integers in strictly ascending order, at most 12; `[]` (or an
  empty field) hides the card values block and keeps the shop button. It
  reaches the page as `card_face_values` in `/api/user/topup/info`. Desktop
  shows up to six cards in one row and 7–12 in two even rows; phones two
  columns, an odd last card spanning both. Steps and FAQ name no values.
- Redeemed codes in 钱包与账单 (branch `feature/redeem-records`): the top-up
  records come from `GET /api/user/console/topups` (`GetUserTopUpRecords`,
  `model/topup_records.go`, access-token scope `wallet:read`), which merges
  the user's `top_ups` and the codes they redeemed (`redemptions` with
  `used_user_id`, status used, read Unscoped so a code deleted after use
  still shows) at read time, newest first by completion (else creation)
  time, both within the existing 30-day records window, paginated together.
  A code named `catfk-…` (`CardRedemptionPrefix`, sold in the 云猫 card
  shop) shows as 云猫充值卡 paid at face value (quota / `QuotaPerUnit`, 1 元 =
  1 积分); other codes show as 兑换码 with 已付 「—」. The order number is the
  key's first six characters plus `******`, never the full key. Codes are
  not written to `top_ups`, so first top-up bonuses, referral rewards,
  partner commission and `/api/user/topup/info`'s partner offer, which all
  read `top_ups`, are unchanged (`TestRedeemedCardKeepsFirstTopUpEligibility`).
  No migration. `/api/user/console/overview` adds `total_card_paid` (CNY)
  and `total_redeemed_credits` (积分) beside `total_paid`, which keeps its
  meaning; 累计充值 shows `total_paid + total_card_paid` and names other codes
  apart (「（另含兑换码 N 积分）」). The old `/api/user/topup/self` is unchanged.
- Customer-visible top-up logs keep Chinese text in the `content` column
  (`common.Message.WithLogText`, used by `setContent`): redemption
  (「使用云猫充值卡充值 50 积分，卡密 xxxxxx******」 / 「使用兑换码充值 …，兑换码 …」;
  the code ID stays in `content_parts` params), Alipay with its first
  top-up / referral / partner bonus variants, the inviter's referral reward,
  Epay and admin-completed orders, and admin quota changes
  (「管理员增加额度 / 扣减额度 …」, 「管理员将额度从 A 调整为 B」). `content_parts`
  keep their English keys, so the console still renders them in the
  viewer's language; the zh translations use the same wording. Existing
  rows are not rewritten.
- 云猫充值 card values show only the value (「20 积分」), no ¥ price line; the
  cards are centred and taller instead.
- The header brand no longer shows the version label (「未知版本」) for anyone:
  `SystemUpdateAction presentation='version'` was removed from the app and
  public headers and `SystemBrand` lost its version line. Admins check for
  updates in the maintenance settings.
- USDT top-up through a self-hosted epusdt (branch `feature/usdt-epusdt`,
  epusdt v2.1.10, GMPay API v1; research in leoapi-ops
  `docs/epusdt-research.md`). Options `UsdtEnabled`, `UsdtGatewayAddress`
  (where the console reaches epusdt, `http://127.0.0.1:8000` on the same
  host), `UsdtPid`, `UsdtSecret` (suffix Secret: never echoed),
  `UsdtMinTopUp` (积分, default 50), `UsdtCnyRate` (CNY per USDT, display
  only, default 7) and `UsdtNetworks` (comma list of epusdt names, default
  `tron,binance,polygon,plasma`), edited in System settings → Billing → USDT
  top-up (`setting/payment_usdt.go`). Off, or any of address / pid / secret /
  networks missing, hides everything (`isUsdtTopUpEnabled`, also gated by
  payment compliance). `POST /api/user/usdt/pay {amount, network}` prices the
  credits with `getPayMoney` (tiers, group ratio), creates the order in epusdt
  (`currency=cny`, `token=usdt`, `callback_version=2`, `order_id` = our
  `USR…NO…` trade number, notify `<callback address>/api/usdt/notify`,
  redirect `/crypto-topup?order=…`), signed like epusdt's `sign.go` (JSON
  round trip, empty values and `signature` dropped, sorted `k=v&…`,
  HMAC-SHA256 hex). epusdt converts CNY to USDT with its own fixed rate.
  `/api/usdt/notify` checks the signature (`hmac.Equal`), `pid`, `token`
  USDT (the cashier lets customers switch asset), `status=2`, the stored
  epusdt `trade_id` and the CNY amount to the fen, and answers `ok` only
  once the order is credited, so repeats are harmless. A lost callback is
  recovered by asking `GET /pay/checkout-counter-resp/{trade_id}` when the
  page polls `GET /api/user/usdt/orders/:trade_no` and from a master-node
  sweep every 2 minutes over pending orders of the last 24 h (at most every
  20 s per order, 10 min once the cashier expired); that answer is unsigned,
  so it settles only when `UsdtGatewayAddress` is loopback or https. Pending
  orders are never marked expired, so a late transfer an admin verifies in
  epusdt still credits through the callback; the page shows them as 已过期.
  Settlement is `settlePaidTopUp` in `model/topup_alipay.go`, shared with
  Alipay (`AlipayBonus` is now `TopUpBonus`): same first top-up, referral and
  partner bonuses, and one first top-up across both. Partner commission
  counts `usdt` orders. New table `usdt_orders` (one row per trade number:
  epusdt trade id, chosen and paid network, USDT amount as text, receiving
  address, cashier link, expiry, tx hash, last query time); `top_ups` gets no
  columns, its `payment_method` is `usdt_<network>` (paid network once
  credited) and provider `usdt`. Rolling back to a version without USDT
  leaves the table unused; pending USDT orders then stay pending.
  Sidebar 加密货币充值 (`/crypto-topup`, under 云猫充值, only while
  `/api/status` says `usdt_topup_enabled`): amount presets
  (`amount_options` at or above the minimum, else 50–2000), network cards
  with a rough fee note, CNY price and USDT estimate, a notice (exact amount
  and network; from an exchange the amount received must equal the cashier
  amount, fee on top; exchanges mostly withdraw at least 10 USDT on TRON, so
  TRON from an exchange needs 100 积分 or more; 15 minutes; hash to support),
  a line by the amount to pay while TRON is chosen below 75 积分 (10 USDT at
  rate 7 plus a margin; 2026-12-12 an OKX withdrawal on Plasma was credited
  within a minute, so exchange withdrawals are fine),
  the cashier in a new tab without opener, the followed order (polled every
  5 s while pending) and the USDT order list. Top-up records show
  「USDT（TRON）」 etc. Tests: `controller/topup_usdt_test.go`
  (`USDT_TEST_SQL_DSN` runs them on MySQL / PostgreSQL),
  `web/src/features/console/__tests__/crypto-topup.test.tsx`.

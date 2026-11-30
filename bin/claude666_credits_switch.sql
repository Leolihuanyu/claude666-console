-- 狮子API: switch billing to 1 元 = 1 积分 (PostgreSQL only; production
-- runs PostgreSQL 15).
--
--   docker exec -i new-api-postgres-1 psql -U newapi -d <db> -v ON_ERROR_STOP=1 \
--     -v legal_date=YYYY-MM-DD < bin/claude666_credits_switch.sql
--
-- Safe to run more than once: settings are upserts, channels get fixed groups,
-- and the ×2.3 conversion of balances and history runs only when the marker row
-- 'credits-2.3' is missing from claude666_migrations (a table of this fork;
-- GORM never touches it). Everything between BEGIN and COMMIT is one
-- transaction: any error rolls all of it back.
--
-- Stop the new-api container first and start it (with the new image) after
-- COMMIT. A running instance keeps options and channels in memory, and with
-- BATCH_UPDATE_ENABLED it holds quota deltas computed at the old prices that
-- it would write after the conversion.
--
-- History is converted too, so logs, the usage dashboard and the top-up
-- history read in 积分 like the balance: logs.quota, quota_data.quota and
-- top_ups.amount (top_ups.money is what was paid in CNY and stays).
-- channels.used_quota is an internal statistic and is left alone. Model
-- ratios are not changed: they are already official prices (a new-api ratio
-- of 1 is $2 per 1M input tokens, so official $/1M ÷ 2 is the ratio itself).

\set ON_ERROR_STOP on
\pset pager off

-- The terms' effective date: pass -v legal_date=2026-12-01 on the switch day.
-- Without it the site's placeholder 2026-__-__ is kept.
\if :{?legal_date}
\else
\set legal_date '2026-__-__'
\endif

\echo '=== BEFORE ==='
SELECT key, value FROM options
WHERE key IN ('Price', 'general_setting.quota_display_type',
              'general_setting.custom_currency_symbol',
              'general_setting.custom_currency_exchange_rate',
              'GroupRatio', 'UserUsableGroups', 'QuotaForNewUser',
              'ReferralInviterBonus', 'ReferralInviteeBonus', 'ReferralMinTopUp',
              'AlipayFirstTopUpBonus', 'QuotaRemindThreshold',
              'payment_setting.amount_options', 'TopUpPriceTiers', 'TopBanner', 'MinTopUp')
ORDER BY key;
SELECT key, substring(value FROM '生效日期 [0-9_-]+') AS effective, left(value, 30) AS starts
FROM options WHERE key IN ('legal.user_agreement', 'legal.privacy_policy') ORDER BY key;
SELECT 'users' AS t, count(*) AS rows, sum(quota) AS quota, sum(used_quota) AS used_quota,
       sum(aff_quota) AS aff_quota, sum(aff_history) AS aff_history FROM users;
SELECT 'tokens' AS t, count(*) AS rows, sum(remain_quota) AS remain_quota,
       sum(used_quota) AS used_quota FROM tokens;
SELECT 'logs' AS t, count(*) AS rows, sum(quota) AS quota FROM logs;
SELECT 'quota_data' AS t, count(*) AS rows, sum(quota) AS quota FROM quota_data;
SELECT 'top_ups' AS t, count(*) AS rows, sum(amount) AS amount, sum(money) AS money FROM top_ups;
SELECT id, name, "group", status, models FROM channels ORDER BY id;
SELECT channel_id, "group", count(*) AS models FROM abilities GROUP BY 1, 2 ORDER BY 1, 2;

BEGIN;

CREATE TABLE IF NOT EXISTS claude666_migrations (
  name text PRIMARY KEY,
  applied_at timestamptz NOT NULL DEFAULT now()
);

-- Old balances (and the history above them) were in USD-priced units bought at ¥2.3 (or ¥2.0 on the old
-- volume tier; those users get the same ×2.3 as a goodwill gift). 1 积分 is
-- now ¥1, so every stored quota is multiplied by 2.3, rounded half away from
-- zero to whole quota (1 积分 = 500000 quota, so rounding is invisible).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM claude666_migrations WHERE name = 'credits-2.3') THEN
    RAISE NOTICE 'credits-2.3 already applied at %, balances left as they are',
      (SELECT applied_at FROM claude666_migrations WHERE name = 'credits-2.3');
    RETURN;
  END IF;
  UPDATE users SET
    quota       = round(quota * 2.3::numeric),
    used_quota  = round(used_quota * 2.3::numeric),
    aff_quota   = round(aff_quota * 2.3::numeric),
    aff_history = round(aff_history * 2.3::numeric);
  UPDATE tokens SET
    remain_quota = round(remain_quota * 2.3::numeric),
    used_quota   = round(used_quota * 2.3::numeric);
  UPDATE logs       SET quota  = round(quota * 2.3::numeric)  WHERE quota <> 0;
  UPDATE quota_data SET quota  = round(quota * 2.3::numeric)  WHERE quota <> 0;
  UPDATE top_ups    SET amount = round(amount * 2.3::numeric) WHERE amount <> 0;
  INSERT INTO claude666_migrations (name) VALUES ('credits-2.3');
  RAISE NOTICE 'credits-2.3 applied: users, tokens, logs, quota_data and top_ups multiplied by 2.3';
END $$;

-- Settings. Quota-valued options are in raw quota (QuotaPerUnit = 500000 per
-- 积分); the others are in 积分 (= quota units).
INSERT INTO options (key, value) VALUES
  ('Price', '1'),
  ('general_setting.quota_display_type', 'CUSTOM'),
  ('general_setting.custom_currency_symbol', '积分'),
  ('general_setting.custom_currency_exchange_rate', '1'),
  ('GroupRatio', '{"default":2,"gpt":0.6,"gemini":1}'),
  ('UserUsableGroups', '{"default":"Claude满血","gpt":"GPT满血","gemini":"Gemini满血"}'),
  ('QuotaForNewUser', '1000000'),            -- 2 积分 trial credit
  ('ReferralInviteeBonus', '10'),
  ('ReferralInviterBonus', '20'),
  ('ReferralMinTopUp', '100'),
  ('AlipayFirstTopUpBonus', '10'),
  ('QuotaRemindThreshold', '1000000'),       -- remind below 2 积分
  ('payment_setting.amount_options', '[20,50,100,200,500,1000]'),
  ('MinTopUp', '20'),
  ('TopUpPriceTiers', '[]'),
  ('TopBanner', $banner${"title":"Claude 降价 + 计费单位调整","content":"1. Claude 降价约 13%：使用官方价 $1 的用量，原来约合 2.3 元，现在只扣 2 积分（即 2 元）。\n2. 计费单位改为积分，1 元 = 1 积分。原有余额统一按 1 美元 = 2.3 积分换算（原来 $10 现在显示为 23 积分），按 2.0 价格充值的老用户同样按 2.3 换算，算作老用户福利。无需任何操作，原有 API Key 照常使用。\n3. 新增 GPT 满血（0.6 倍）、Gemini 满血（1.0 倍）分组，创建 API Key 时选择对应分组即可使用。"}$banner$)
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;

-- Channel groups. Routing reads abilities, so they move with the channel.
-- Existing keys stay in "default" (Claude满血); GPT and Gemini need a key
-- created in their own group.
UPDATE channels  SET "group" = 'default' WHERE id IN (3, 4);
UPDATE channels  SET "group" = 'gpt'     WHERE id = 6;
UPDATE channels  SET "group" = 'gemini'  WHERE id = 7;
UPDATE abilities SET "group" = 'default' WHERE channel_id IN (3, 4);
UPDATE abilities SET "group" = 'gpt'     WHERE channel_id = 6;
UPDATE abilities SET "group" = 'gemini'  WHERE channel_id = 7;

-- Models channel 6 no longer offers. Routing reads abilities; the console's
-- channel editor reads channels.models, so both lose them.
UPDATE channels SET models = array_to_string(ARRAY(
    SELECT trim(m) FROM unnest(string_to_array(models, ',')) AS m
    WHERE trim(m) <> '' AND trim(m) NOT IN ('gpt-6-sol', 'gpt-6-astra', 'codex-auto-review')
  ), ',')
WHERE id = 6;
DELETE FROM abilities
WHERE channel_id = 6 AND model IN ('gpt-6-sol', 'gpt-6-astra', 'codex-auto-review');

-- User agreement and privacy policy shown at sign-up (options
-- legal.user_agreement / legal.privacy_policy, Markdown). Copied from the
-- site, claude-service docs/legal/terms.md and privacy.md on
-- feature/credits-pricing; the terms' date placeholder becomes :legal_date.
INSERT INTO options (key, value) VALUES
  ('legal.user_agreement', replace($legal$本协议是你与 狮子API（下称「我们」）之间关于使用本站服务的约定。注册控制台账号、充值或下单，即表示你已阅读并同意本协议和[隐私政策](https://leoapi.ai/privacy)。

*生效日期 2026-__-__*

## 1. 我们是谁，提供什么

狮子API是独立的第三方服务，与 Anthropic、OpenAI、Google 均没有隶属关系。我们提供：

- **API 中转**：在控制台（api.leoapi.ai）注册账号、充值后，通过我们的接口地址调用 Claude、GPT、Gemini 等模型，按实际用量扣费。
- 已经成交的托管服务，继续按成交时的约定执行。

## 2. 账号

- 注册需要有效邮箱并完成验证。一人一个账号，不得批量注册或用他人身份注册。
- 你需要年满 18 周岁，或已取得监护人同意。
- 账号密码和 API 密钥由你自己保管。通过你的密钥产生的调用都计入你的账号；发现泄露请立即在控制台删除该密钥并联系客服。
- 你可以随时联系客服注销账号，处理方式见下面第 4 条和隐私政策。

## 3. 计费与充值（API 中转）

- 控制台余额以积分显示，1 积分对应人民币 1 元。每次调用先按模型官方公布的价格计算费用（输入、输出、缓存分别计算），再乘以该 API 密钥所在分组的倍率，从余额中扣除。分组在创建 API 密钥时选择，各分组的倍率以控制台显示为准。
- 充值按 1 元 = 1 积分到账，可选档位以充值页面显示为准。企业客户按双方书面约定的价格执行。
- 新注册账号赠送 2 积分试用额度；用支付宝第一次充值，另赠 10 积分。赠送积分只能用于本站服务，不能提现或转让。
- 邀请奖励：被邀请人用邀请链接注册，并且单笔充值满 100 积分后，邀请人得 20 积分、被邀请人得 10 积分。邀请奖励等优惠以官网或控制台公布的规则为准，我们可以调整或结束，已到账的不受影响。
- 计费单位改为积分之前已到账的美元额度，按 1 美元 = 2.3 积分换算为积分。余额不设有效期。降价立即生效；涨价（含分组倍率上调）至少提前 7 天在官网或控制台公告。
- 模型可用范围、上下文长度和速率限制可能随官方或上游变化而调整，以控制台「模型广场」显示为准。

## 4. 退款

- **API 余额**：未使用的充值积分可以申请退款，按「未用积分 × 充值时每积分的实际单价」计算（按 1 元 = 1 积分充值的，即 1 积分退 1 元），扣除支付渠道实际收取的手续费后原路退回。已经消耗的积分和赠送积分不退。
- **已成交的托管服务**：按成交时约定的售后规则处理。
- 因违反本协议第 5 条被停用的账号，我们可以先扣除由此产生的费用和损失，再处理剩余款项。
- 以上规则不影响你依法享有的权利。

## 5. 使用规范

使用本站服务时，你同意不做以下事情：

- 违反你所在地或中华人民共和国、日本的法律法规，生成或传播违法内容；
- 违反所用模型官方（Anthropic、OpenAI、Google）的使用政策；
- 攻击、扫描、压测本站或上游服务，绕过计费、限流或安全措施；
- 未经我们书面同意，转售、分享或公开你的 API 密钥或账号；
- 用自动化方式批量注册、自己推荐自己等方式刷取试用积分或邀请奖励。

发现上述情况时，我们可以限制、暂停或停用相关密钥和账号，必要时配合有关部门处理。

## 6. 服务可用性

- API 中转依赖上游服务商和模型官方。我们尽力保持稳定，但不承诺不间断、无错误，也不提供书面 SLA，另有书面约定的除外。
- 计划内维护会尽量提前通知。因上游故障、官方政策变化或不可抗力造成的中断，我们会尽快恢复并告知情况。
- 模型生成的内容可能不准确。请自行判断后再用于重要决定，涉及法律、医疗、财务等事项时请咨询专业人士。

## 7. 协议变更

我们可能会更新本协议。重要变更会在网站或控制台提前公告，并更新上面的生效日期。变更生效后继续使用服务，即视为同意新的协议；不同意的，可以停止使用并按第 4 条申请退款。

## 8. 法律适用与争议

本协议适用日本法律。发生争议时，双方先友好协商；协商不成的，以东京地方法院为第一审专属管辖法院。本条不影响你依所在地法律享有的消费者权利。

## 9. 联系我们

对本协议有疑问、申请退款或注销账号，请联系微信客服 **bj786926**。$legal$, '2026-__-__', :'legal_date')),
  ('legal.privacy_policy', $legal$这份政策说明 狮子API（下称「我们」）在你使用本站网站、控制台和 API 中转时，收集哪些信息、怎么使用和保护，以及你可以怎么管理它们。

_生效日期 2026-11-09_

## 1. 我们收集的信息

- **账号信息**：注册控制台时的邮箱、用户名和密码。密码只保存加密后的结果，我们看不到原文。
- **用量记录**：每次 API 调用的时间、模型、token 数量、扣费金额和所用密钥，用于计费、对账和处理争议。
- **充值与订单**：充值金额、时间、订单号和支付状态。银行卡和支付宝账户信息由支付机构处理，我们不保存。
- **历史托管服务单**：此前生成的服务单记录了单号、套餐、参考价和生成时间，不含个人信息。
- **联系信息**：你主动提供给客服的微信号、邮箱和需求说明。
- **访问信息**：IP 地址、浏览器类型和访问页面，用于安全防护、防刷和了解网站访问情况。

我们不会要求你提供 Claude 官方账号的密码、邮箱验证码、Cookie 或 Token。

## 2. 你发送给模型的内容

你通过 API 发送的提示词、文件和模型返回的内容，只在处理这次请求时经过我们的服务器转发给上游服务商，最终由模型提供方处理。我们不保存这些内容，也不会用于训练模型或其他用途。上游服务商和模型提供方会按各自的政策处理这些内容，请不要通过 API 发送你不希望第三方处理的敏感信息。

## 3. 我们怎么使用这些信息

- 提供服务：登录验证、计费扣费、发送验证码和余额提醒邮件；
- 客服与售后：处理你的咨询、退款和投诉；
- 安全：识别异常调用、批量注册和密钥泄露；
- 履行法律义务，配合有关部门依法提出的要求。

我们不出售你的个人信息，也不会用于与上述目的无关的营销。

## 4. 存储地点与服务商

为了提供服务，部分信息会由下列服务商处理，存放在中国境外：

| 服务商 | 用途 | 地点 |
|---|---|---|
| xTom（服务器） | 控制台、账号与用量记录、API 转发 | 日本 |
| 上游 API 服务商、模型官方（Anthropic、OpenAI、Google） | 处理你发送给模型的请求 | 境外 |
| Resend | 发送验证码和通知邮件 | 日本 |
| Vercel | 网站托管与访问统计 | 美国等 |
| Neon | 托管服务的服务单记录 | 美国等 |
| 支付宝等支付机构 | 收款 | 中国 |

注册和使用服务，即表示你同意上述跨境处理。我们只向服务商提供完成相应功能所需的最少信息。

## 5. 保存期限

- 账号信息和用量记录在账号存续期间保存。注销账号后 30 天内删除或匿名化，法律要求保留的交易记录除外。
- 充值和订单记录按法律规定的期限保存，用于对账和税务。
- 客服聊天记录在问题处理完成后不再主动使用。

## 6. 安全

网站和控制台全程使用 HTTPS，密码加密保存，后台只有必要的人员可以访问。没有绝对安全的系统，如果发生影响你的安全事件，我们会及时通知你并说明处理措施。

## 7. 你的权利

- 在控制台查看和修改你的账号信息、查看用量记录、删除 API 密钥；
- 联系客服查询、复制、更正我们保存的你的个人信息；
- 联系客服注销账号并删除个人信息。

我们会在 15 个工作日内答复。

## 8. 未成年人

本站服务面向 18 周岁以上的用户。未成年人使用前请取得监护人同意。

## 9. 政策更新

本政策更新时，我们会修改上面的生效日期；重要变更会在网站或控制台提前公告。

## 10. 联系我们

对个人信息有任何疑问或请求，请联系微信客服 **bj786926**。$legal$)
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;

COMMIT;

\echo '=== AFTER ==='
SELECT name, applied_at FROM claude666_migrations ORDER BY applied_at;
SELECT key, value FROM options
WHERE key IN ('Price', 'general_setting.quota_display_type',
              'general_setting.custom_currency_symbol',
              'general_setting.custom_currency_exchange_rate',
              'GroupRatio', 'UserUsableGroups', 'QuotaForNewUser',
              'ReferralInviterBonus', 'ReferralInviteeBonus', 'ReferralMinTopUp',
              'AlipayFirstTopUpBonus', 'QuotaRemindThreshold',
              'payment_setting.amount_options', 'TopUpPriceTiers', 'MinTopUp')
ORDER BY key;
SELECT left(value, 60) AS top_banner_start FROM options WHERE key = 'TopBanner';
SELECT key, substring(value FROM '生效日期 [0-9_-]+') AS effective, length(value) AS chars
FROM options WHERE key IN ('legal.user_agreement', 'legal.privacy_policy') ORDER BY key;
-- On the first run these sums are 2.3 × the BEFORE sums (±1 per row);
-- top_ups.money must be unchanged.
SELECT 'users' AS t, count(*) AS rows, sum(quota) AS quota, sum(used_quota) AS used_quota,
       sum(aff_quota) AS aff_quota, sum(aff_history) AS aff_history FROM users;
SELECT 'tokens' AS t, count(*) AS rows, sum(remain_quota) AS remain_quota,
       sum(used_quota) AS used_quota FROM tokens;
SELECT 'logs' AS t, count(*) AS rows, sum(quota) AS quota FROM logs;
SELECT 'quota_data' AS t, count(*) AS rows, sum(quota) AS quota FROM quota_data;
SELECT 'top_ups' AS t, count(*) AS rows, sum(amount) AS amount, sum(money) AS money FROM top_ups;
SELECT id, name, "group", status, models FROM channels ORDER BY id;
SELECT channel_id, "group", count(*) AS models FROM abilities GROUP BY 1, 2 ORDER BY 1, 2;

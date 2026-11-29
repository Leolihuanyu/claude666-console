-- Claude服务站: switch billing to 1 元 = 1 积分 (PostgreSQL only; production
-- runs PostgreSQL 15).
--
--   docker exec -i new-api-postgres-1 psql -U newapi -d <db> -v ON_ERROR_STOP=1 \
--     < bin/claude666_credits_switch.sql
--
-- Safe to run more than once: settings are upserts, channels get fixed groups,
-- and the ×2.3 balance conversion runs only when the marker row
-- 'credits-2.3' is missing from claude666_migrations (a table of this fork;
-- GORM never touches it). Everything between BEGIN and COMMIT is one
-- transaction: any error rolls all of it back.
--
-- Stop the new-api container first and start it (with the new image) after
-- COMMIT. A running instance keeps options and channels in memory, and with
-- BATCH_UPDATE_ENABLED it holds quota deltas computed at the old prices that
-- it would write after the conversion.
--
-- Not converted on purpose: logs.quota, quota_data and top_ups.amount are
-- history; channels.used_quota is an internal statistic. Model ratios are not
-- changed here (see the check at the end).

\set ON_ERROR_STOP on
\pset pager off

\echo '=== BEFORE ==='
SELECT key, value FROM options
WHERE key IN ('Price', 'general_setting.quota_display_type',
              'general_setting.custom_currency_symbol',
              'general_setting.custom_currency_exchange_rate',
              'GroupRatio', 'UserUsableGroups', 'QuotaForNewUser',
              'ReferralInviterBonus', 'ReferralInviteeBonus', 'ReferralMinTopUp',
              'AlipayFirstTopUpBonus', 'QuotaRemindThreshold',
              'payment_setting.amount_options', 'TopUpPriceTiers', 'TopBanner')
ORDER BY key;
SELECT 'users' AS t, count(*) AS rows, sum(quota) AS quota, sum(used_quota) AS used_quota,
       sum(aff_quota) AS aff_quota, sum(aff_history) AS aff_history FROM users;
SELECT 'tokens' AS t, count(*) AS rows, sum(remain_quota) AS remain_quota,
       sum(used_quota) AS used_quota FROM tokens;
SELECT id, name, "group", status FROM channels ORDER BY id;
SELECT channel_id, "group", count(*) AS models FROM abilities GROUP BY 1, 2 ORDER BY 1, 2;

BEGIN;

CREATE TABLE IF NOT EXISTS claude666_migrations (
  name text PRIMARY KEY,
  applied_at timestamptz NOT NULL DEFAULT now()
);

-- Old balances were in USD-priced units bought at ¥2.3 (or ¥2.0 on the old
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
  INSERT INTO claude666_migrations (name) VALUES ('credits-2.3');
  RAISE NOTICE 'credits-2.3 applied: users and tokens multiplied by 2.3';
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
              'payment_setting.amount_options', 'TopUpPriceTiers')
ORDER BY key;
SELECT left(value, 60) AS top_banner_start FROM options WHERE key = 'TopBanner';
-- On the first run these sums are 2.3 × the BEFORE sums (±1 per row).
SELECT 'users' AS t, count(*) AS rows, sum(quota) AS quota, sum(used_quota) AS used_quota,
       sum(aff_quota) AS aff_quota, sum(aff_history) AS aff_history FROM users;
SELECT 'tokens' AS t, count(*) AS rows, sum(remain_quota) AS remain_quota,
       sum(used_quota) AS used_quota FROM tokens;
SELECT id, name, "group", status FROM channels ORDER BY id;
SELECT channel_id, "group", count(*) AS models FROM abilities GROUP BY 1, 2 ORDER BY 1, 2;
-- Model ratios are meant to be official prices. GPT/Gemini were written as
-- official ÷ 2 on 2026-11-26; check them before opening the gpt/gemini groups.
SELECT key, value FROM options WHERE key = 'ModelRatio';

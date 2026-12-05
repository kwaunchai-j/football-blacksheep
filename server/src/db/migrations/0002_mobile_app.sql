-- 0002_mobile_app.sql — รอบแอปมือถือ: guest เป็นบัญชีจริง · Apple · IAP · SSV · แต้มอันดับ · ของที่ guest ซื้อได้
-- (design.md §2.9–§2.13 · §4.1 ขั้น 1–9 · plan.md T-1301 · ผู้ใช้ยืนยัน schema เมื่อ 2026-11-25)
--
-- ไฟล์นี้ **ถอยกลับได้ทั้งหมด** (ไม่มีขั้นที่ต้องติดป้ายถอยกลับไม่ได้) — ขั้นเดียวที่มีเงื่อนไขคือขั้น 3
-- (ถอด NOT NULL): ถอยได้เฉพาะตอนที่ยังไม่มีแถว NULL — หลังมี guest แถวแรกต้องลบ guest ก่อน
-- ไม่มี DROP TABLE / DROP COLUMN / TRUNCATE / DELETE FROM — ขั้น 10 (DROP payments) เป็นไฟล์แยก (T-1809) โดยเจตนา
--
-- ไม่มี BEGIN / COMMIT / ROLLBACK: runner คุมทรานแซกชันเอง (MR-4) · รันซ้ำได้ แต่ไม่บังคับ (MR-4)
--
-- ต้องขึ้น deploy พร้อมโค้ด T-1302 (ทุกโค้ดที่ถือว่า google_id / email / display_name ไม่ NULL ต้องรับ NULL ได้)
-- — ด่านตอนบูต MR-12 บังคับเรื่องนี้บน production
--
-- ขั้น 1–9 ตามลำดับ §4.1: ขั้น 4 (users_identity_check) ต้องอยู่หลังขั้น 1–3 เสมอ

-- ===== ขั้น 1 — ชนิดบัญชี (§2.9 ก) · แถวเดิมทุกแถวได้ 'member' =====
ALTER TABLE users ADD COLUMN IF NOT EXISTS account_kind TEXT NOT NULL DEFAULT 'member';
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_account_kind_check;
ALTER TABLE users ADD CONSTRAINT users_account_kind_check CHECK (account_kind IN ('guest', 'member'));

-- ===== ขั้น 2 — Apple · ตัวผูกเครื่องของ guest · ร่องรอยการรวมบัญชี (§2.9 ค ง จ) =====
-- apple_id = claim `sub` ของ identity token · guest_device_hash = sha256(hex) ของ device secret (ห้ามเก็บค่าดิบ)
ALTER TABLE users ADD COLUMN IF NOT EXISTS apple_id TEXT UNIQUE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS guest_device_hash TEXT UNIQUE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS merged_into_user_id BIGINT REFERENCES users(id);

-- ===== ขั้น 3 — ตัวตนที่ guest ไม่มี / Apple อาจไม่ให้ (§2.9 ข) =====
-- UNIQUE ของ google_id เดิมยังอยู่ (NULL ซ้ำกันได้) · display_name ยังห้ามแสดงที่ไหน (F-2)
ALTER TABLE users ALTER COLUMN google_id DROP NOT NULL;
ALTER TABLE users ALTER COLUMN email DROP NOT NULL;
ALTER TABLE users ALTER COLUMN display_name DROP NOT NULL;

-- ===== ขั้น 4 — ตัวตนต้องสอดคล้องกับชนิดบัญชี — กันที่ฐานข้อมูล ไม่ใช่แค่ในโค้ด (§2.9 ฉ) =====
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_identity_check;
ALTER TABLE users ADD CONSTRAINT users_identity_check CHECK (
  (account_kind = 'member' AND (google_id IS NOT NULL OR apple_id IS NOT NULL) AND guest_device_hash IS NULL)
  OR (account_kind = 'guest' AND google_id IS NULL AND apple_id IS NULL)
);

-- ===== ขั้น 5 — เหตุผลของรายการเหรียญ += 4 ค่า (§2.9 ช) · ค่าเดิมคงไว้ทั้งหมด (มีแถวเก่าอ้างอยู่) =====
ALTER TABLE coin_transactions DROP CONSTRAINT IF EXISTS coin_transactions_reason_check;
ALTER TABLE coin_transactions ADD CONSTRAINT coin_transactions_reason_check
  CHECK (reason IN ('signup_bonus', 'topup', 'ad_reward', 'room_create', 'refund', 'admin_adjust',
                    'frame_purchase', 'item_purchase', 'game_reward', 'match_entry',
                    'iap_purchase', 'iap_refund', 'merge_in', 'merge_out'));

-- ===== ขั้น 6 — IAP: iap_products · iap_purchases · iap_store_notifications (§2.10) =====
-- ไม่มีคอลัมน์ราคาโดยเจตนา: ราคาอยู่ใน price tier ของแต่ละสโตร์ (ไม่ INSERT แถวสินค้า — แพ็ก/ราคารอ Q-1)
CREATE TABLE IF NOT EXISTS iap_products (
  product_id  TEXT PRIMARY KEY,              -- ใช้ค่าเดียวกันทั้ง App Store และ Google Play
  coins       INT  NOT NULL CHECK (coins > 0),
  label_th    TEXT NOT NULL,
  is_active   BOOLEAN NOT NULL DEFAULT true,
  sort_order  INT  NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- หนึ่งแถว = การซื้อหนึ่งครั้งที่ server ตรวจกับสโตร์ผ่านแล้ว · ไม่มีสถานะ pending โดยเจตนา (IAP-3)
-- ไม่มี ON DELETE CASCADE โดยเจตนา: เป็นหลักฐานทางการเงิน
CREATE TABLE IF NOT EXISTS iap_purchases (
  id                    BIGSERIAL PRIMARY KEY,
  user_id               BIGINT NOT NULL REFERENCES users(id),
  platform              TEXT   NOT NULL CHECK (platform IN ('apple', 'google')),
  product_id            TEXT   NOT NULL REFERENCES iap_products(product_id),
  store_transaction_id  TEXT   NOT NULL,     -- Apple transactionId · Google orderId
  purchase_token        TEXT,                -- Google เท่านั้น (ใช้ consume และจับคู่ voided purchase)
  environment           TEXT   NOT NULL CHECK (environment IN ('sandbox', 'production')),
  coins                 INT    NOT NULL CHECK (coins > 0),   -- สำเนาจาก iap_products ณ เวลาซื้อ
  status                TEXT   NOT NULL DEFAULT 'credited' CHECK (status IN ('credited', 'refunded')),
  purchased_at          TIMESTAMPTZ NOT NULL,
  credited_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  refunded_at           TIMESTAMPTZ,
  clawback_coins        INT NOT NULL DEFAULT 0 CHECK (clawback_coins  >= 0),  -- เหรียญที่ดึงคืนได้ตอนคืนเงิน (IAP-9)
  shortfall_coins       INT NOT NULL DEFAULT 0 CHECK (shortfall_coins >= 0),  -- ส่วนที่ใช้ไปแล้ว → คนตรวจ
  reviewed_at           TIMESTAMPTZ,
  reviewed_note         TEXT,
  UNIQUE (platform, store_transaction_id),
  CHECK (platform <> 'google' OR purchase_token IS NOT NULL),
  CHECK (clawback_coins + shortfall_coins <= coins)
);
CREATE UNIQUE INDEX IF NOT EXISTS iap_purchases_token_idx
  ON iap_purchases (purchase_token) WHERE purchase_token IS NOT NULL;
CREATE INDEX IF NOT EXISTS iap_purchases_user_idx ON iap_purchases (user_id, purchased_at DESC);
-- รายการให้คนตรวจ (IAP-11)
CREATE INDEX IF NOT EXISTS iap_purchases_review_idx
  ON iap_purchases (refunded_at DESC) WHERE shortfall_coins > 0 AND reviewed_at IS NULL;

-- ทุกข้อความจากสโตร์ (Apple App Store Server Notifications V2 · Google RTDN) · กันประมวลผลซ้ำ + หลักฐาน
CREATE TABLE IF NOT EXISTS iap_store_notifications (
  id                 BIGSERIAL PRIMARY KEY,
  platform           TEXT NOT NULL CHECK (platform IN ('apple', 'google')),
  notification_id    TEXT NOT NULL,           -- Apple notificationUUID · Google Pub/Sub messageId
  notification_type  TEXT NOT NULL,
  purchase_id        BIGINT REFERENCES iap_purchases(id),
  payload            JSONB NOT NULL,          -- payload ที่ตรวจลายเซ็นและถอดแล้ว
  received_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  processed_at       TIMESTAMPTZ,
  outcome            TEXT,
  UNIQUE (platform, notification_id)
);

-- ===== ขั้น 7 — AdMob SSV: ad_reward_tickets + ad_ssv_callbacks (§2.11) =====
-- ตั๋วเดิมใช้ต่อ (ticket = custom_data ของ SSV · AD-3) · provider ค่าใหม่ 'admob' — คอลัมน์ TEXT ไม่มี CHECK จึงไม่ต้อง ALTER
ALTER TABLE ad_reward_tickets ADD COLUMN IF NOT EXISTS ssv_transaction_id TEXT UNIQUE;  -- AD-5
ALTER TABLE ad_reward_tickets ADD COLUMN IF NOT EXISTS ad_unit TEXT;

-- ทุก callback ที่เข้ามา รวมที่ถูกปฏิเสธ (AD-6) · ไม่มี UNIQUE บน transaction_id โดยเจตนา: callback ซ้ำต้องบันทึกเป็น 'duplicate'
CREATE TABLE IF NOT EXISTS ad_ssv_callbacks (
  id               BIGSERIAL PRIMARY KEY,
  transaction_id   TEXT,
  key_id           TEXT,
  custom_data      TEXT,
  ad_unit          TEXT,
  signature_valid  BOOLEAN NOT NULL,
  outcome          TEXT NOT NULL CHECK (outcome IN
                     ('credited', 'duplicate', 'invalid_signature', 'unknown_ticket', 'quota_full', 'expired')),
  received_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ad_ssv_callbacks_received_idx ON ad_ssv_callbacks (received_at DESC);

-- ===== ขั้น 8 — แต้มอันดับ: season_game_results + player_season_stats (§2.12) =====
ALTER TABLE season_game_results ADD COLUMN IF NOT EXISTS origin TEXT NOT NULL DEFAULT 'room';
ALTER TABLE season_game_results DROP CONSTRAINT IF EXISTS sgr_origin_check;
ALTER TABLE season_game_results ADD CONSTRAINT sgr_origin_check
  CHECK (origin IN ('room', 'standard_queue', 'hard_queue'));
-- คะแนนของเกมนี้ (Room.pointsThisRound) · NULL = แถวเก่าก่อนรอบนี้
ALTER TABLE season_game_results ADD COLUMN IF NOT EXISTS game_score INT;
ALTER TABLE season_game_results ADD COLUMN IF NOT EXISTS rank_points INT NOT NULL DEFAULT 0;
ALTER TABLE season_game_results DROP CONSTRAINT IF EXISTS sgr_rank_points_check;
ALTER TABLE season_game_results ADD CONSTRAINT sgr_rank_points_check CHECK (rank_points >= 0);
-- แต้มมีได้เฉพาะเกมจากคิว Hard (RK-9) — กันที่ฐานข้อมูล
ALTER TABLE season_game_results DROP CONSTRAINT IF EXISTS sgr_points_hard_only;
ALTER TABLE season_game_results ADD CONSTRAINT sgr_points_hard_only CHECK (rank_points = 0 OR origin = 'hard_queue');

-- cache ของ sum(rank_points) — invariant §2.3 ขยาย (RK-11)
ALTER TABLE player_season_stats ADD COLUMN IF NOT EXISTS season_points INT NOT NULL DEFAULT 0;
ALTER TABLE player_season_stats DROP CONSTRAINT IF EXISTS player_season_stats_points_check;
ALTER TABLE player_season_stats ADD CONSTRAINT player_season_stats_points_check CHECK (season_points >= 0);

-- index อันดับตามเกณฑ์ RK-1 ใหม่ (§2.12) — ตัวเดิม player_season_stats_rank_idx คงไว้จนกว่า T-1902 จะเปลี่ยนคิวรี
CREATE INDEX IF NOT EXISTS player_season_stats_points_rank_idx
  ON player_season_stats (season_id, season_points DESC, games_won DESC, games_played DESC);

-- ===== ขั้น 9 — item_catalog: ของที่ guest ซื้อได้ · ราคาห้อง Hard (§2.13) =====
-- ค่าตั้งต้น false = สมาชิกเท่านั้น · เปิดเป็นรายแถว (IT-8)
ALTER TABLE item_catalog ADD COLUMN IF NOT EXISTS guest_allowed BOOLEAN NOT NULL DEFAULT false;
-- ห้อง Hard 5 เหรียญ/ครั้ง · guest จ่ายได้ (เคาะ 2026-11-25) — กลับเป็น 2 ได้ด้วย UPDATE
UPDATE item_catalog SET price_coins = 5, guest_allowed = true WHERE code = 'hard_mode_pass';
-- hard_mode_unlock (ถาวร) คง guest_allowed = false (Q-12) · rename_card คง false (guest ตั้งชื่อไม่ได้)
-- guest ซื้อหมวด Heads Up ได้ (UQ-12 เคาะ 2026-11-25) — เป็นข้อมูล ไม่ใช่ schema
UPDATE item_catalog SET guest_allowed = true WHERE code LIKE 'headsup\_cat\_%';

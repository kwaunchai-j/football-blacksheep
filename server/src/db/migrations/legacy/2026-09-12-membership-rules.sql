-- 2026-09-12-membership-rules.sql — กติกาสมาชิก/เหรียญ/อันดับ ฉบับ requirement.md 2026-09-12 (รอบสอง)
--
-- ที่มา: design.md §2.2, §2.4, §2.5, §2.6, §4 ขั้น 1–6 · plan.md T-201
-- ทั้งไฟล์เป็น IF EXISTS / IF NOT EXISTS / ON CONFLICT รันซ้ำได้ ไม่ทำลายข้อมูล
-- ต้องอยู่หลัง profile-frames.sql (อ้าง seasons, frames, users, coin_transactions)
--
-- สิ่งที่ "ไม่อยู่" ในไฟล์นี้โดยเจตนา:
--   · ขั้น 6.5 รีเซ็ตฤดูกาลที่ 1 — ถอยกลับไม่ได้ ต้องให้คนสั่งแยก (scripts/season-reset.js · T-204)
--   · ขั้น 7–9 ถอดรูป Google (avatar_kind / DROP google_picture) — เฟส 5 ไฟล์แยก เพราะถอยกลับไม่ได้
--   · ตาราง player_reports (§2.8) — เฟส 10 (T-1001)
--   · แถว item_catalog ของการ์ดเปลี่ยนชื่อ — ราคายังไม่เคาะ (Q-1) และ price_coins เป็น NOT NULL CHECK > 0 โดยเจตนา
--
-- หมายเหตุเรื่อง FK เมื่อ db:init รันซ้ำ: schema.sql / monetization.sql DROP ... CASCADE ตาราง games และ users ทุกครั้ง
-- ซึ่งถอด FK ของตารางในไฟล์นี้ทิ้งเงียบ ๆ (ตารางยังอยู่ แต่ constraint หาย) — CREATE TABLE IF NOT EXISTS
-- ไม่ใส่ constraint กลับให้ จึงมี DO block ท้ายแต่ละตารางเติม FK ที่หายไปกลับมา (Postgres ไม่มี ADD CONSTRAINT IF NOT EXISTS)

-- ===== 1. ชื่อ guest จาก SEQUENCE (design.md §2.6 · PN-10) =====
-- guest ไม่มีแถวใน users จึงไม่มี unique index ไหนกันชื่อซ้ำให้ได้ · ตัวนับในหน่วยความจำใช้ไม่ได้
-- (รีสตารท์ = นับหนึ่งใหม่ ชนกับ guest ที่ยังอยู่ในห้อง · รันสองอินสแตนซ์ = นับขนานกัน)
-- ชื่อที่ได้ = 'guest' || nextval('guest_name_seq')
CREATE SEQUENCE IF NOT EXISTS guest_name_seq START 1;

-- ===== 2. season_game_results — แหล่งความจริงของอันดับ (design.md §2.2 · F-7 · V-14) =====
-- หนึ่งแถว = ผลของสมาชิกหนึ่งคนในเกมหนึ่งเกมที่เล่นจบ · guest ไม่มีแถวที่นี่ (ไม่มีบัญชี)
-- มีไว้เพราะกติกาตัดเสมอ "ใครทำสถิติได้ก่อน" (RK-2) ต้องรู้เวลาที่ยอดชนะถึงค่าปัจจุบัน ซึ่งยอดรวมใน
-- player_season_stats ตอบไม่ได้ · player_season_stats จึงเปลี่ยนสถานะเป็น read model ของตารางนี้ (§2.3)
-- และต้องเขียนสองตารางในทรานแซกชันเดียวเสมอ (playerRepository.recordGameResults)
CREATE TABLE IF NOT EXISTS season_game_results (
  id           BIGSERIAL PRIMARY KEY,
  season_id    INT    NOT NULL,
  user_id      BIGINT NOT NULL,
  -- games.id ของเกมที่จบ · NULL ได้ เพราะวันนี้ไม่ใช่ทุกโหมดที่เขียนแถวลง games
  game_id      INT,
  won              BOOLEAN NOT NULL,
  was_blacksheep   BOOLEAN NOT NULL DEFAULT false,
  blacksheep_won   BOOLEAN NOT NULL DEFAULT false,
  finished_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- แกะดำชนะได้ต่อเมื่อเป็นแกะดำ — กันข้อมูลขัดกันเองที่ระดับฐานข้อมูล ไม่ใช่แค่ในโค้ด
  CONSTRAINT season_game_results_blacksheep_check CHECK (NOT blacksheep_won OR was_blacksheep)
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'season_game_results_season_id_fkey') THEN
    ALTER TABLE season_game_results
      ADD CONSTRAINT season_game_results_season_id_fkey
      FOREIGN KEY (season_id) REFERENCES seasons(id) ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'season_game_results_user_id_fkey') THEN
    ALTER TABLE season_game_results
      ADD CONSTRAINT season_game_results_user_id_fkey
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'season_game_results_game_id_fkey') THEN
    ALTER TABLE season_game_results
      ADD CONSTRAINT season_game_results_game_id_fkey
      FOREIGN KEY (game_id) REFERENCES games(id) ON DELETE SET NULL;
  END IF;
END $$;

-- อันดับ + ตัวตัดเสมออ่านจาก index นี้ (db/rankingQuery.js)
CREATE INDEX IF NOT EXISTS season_game_results_rank_idx
  ON season_game_results (season_id, user_id, finished_at);

-- ===== 3. item_catalog + user_items — ของที่ซื้อด้วยเหรียญที่ไม่ใช่กรอบ (design.md §2.4 · G-4) =====
-- โครงเดียวกับ frames โดยเจตนา: เพิ่มของใหม่ = INSERT แถว ไม่ต้องแก้โค้ด ไม่ต้อง deploy
CREATE TABLE IF NOT EXISTS item_catalog (
  code         TEXT PRIMARY KEY,
  name_th      TEXT NOT NULL,
  price_coins  INT  NOT NULL CHECK (price_coins > 0),
  -- true = ซื้อซ้ำได้ (การ์ดเปลี่ยนชื่อ · โหมด hard ต่อครั้ง) · false = มีได้ครั้งเดียวตลอดกาล (โหมด hard ถาวร)
  repeatable   BOOLEAN NOT NULL DEFAULT true,
  is_active    BOOLEAN NOT NULL DEFAULT true,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- คลังของผู้ใช้ · qty = จำนวนที่ถืออยู่และยังไม่ได้ใช้
CREATE TABLE IF NOT EXISTS user_items (
  user_id    BIGINT NOT NULL,
  item_code  TEXT   NOT NULL REFERENCES item_catalog(code),
  qty        INT    NOT NULL DEFAULT 0 CHECK (qty >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, item_code)
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'user_items_user_id_fkey') THEN
    ALTER TABLE user_items
      ADD CONSTRAINT user_items_user_id_fkey
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
  END IF;
END $$;

-- ===== 4. เหตุผลของรายการเหรียญ 3 ค่าใหม่ (design.md §4 ขั้น 4) =====
--   item_purchase  ซื้อของใน item_catalog (การใช้ของไม่หักเหรียญ จึงไม่มีเหตุผลของการใช้)
--   game_reward    เหรียญจากการเล่นเกมจบ — ท่อเหรียญฟรีทางหลัก (§3.9 CF-*) · reference = 'sgr:<season_game_results.id>'
--   match_entry    ค่าเข้าคิวสุ่มหาผู้เล่น หักตอนเกมเริ่ม (§3.11 MM-6)
-- 'room_create' / 'refund' คงไว้: เลิกเขียนใหม่ตั้งแต่ 2026-09-12 แต่แถวเก่ายังอ้างอยู่ ถอดแล้ว ALTER ล้ม
ALTER TABLE coin_transactions DROP CONSTRAINT IF EXISTS coin_transactions_reason_check;
ALTER TABLE coin_transactions ADD CONSTRAINT coin_transactions_reason_check
  CHECK (reason IN ('signup_bonus', 'topup', 'ad_reward', 'room_create', 'refund', 'admin_adjust',
                    'frame_purchase', 'item_purchase', 'game_reward', 'match_entry'));

-- ===== 5. users.public_name_set_at (design.md §2.1(ข) · PN-7…PN-9) =====
-- NULL = ยังใช้ชื่อที่ระบบตั้งให้ ('ผู้เล่น'||id) → client ต้องบังคับหน้าตั้งชื่อก่อนเล่นต่อ
-- ไม่ใช้ boolean: เวลาที่ตั้งมีประโยชน์ตอนตอบผู้ใช้ว่า "เปลี่ยนชื่อล่าสุดเมื่อไร" และตอนกินการ์ดเปลี่ยนชื่อ (IT-5/IT-6)
-- ไม่ต้อง backfill: ทุกแถวเดิมได้ NULL ซึ่งถูกต้อง (บัญชีเดิมถูกระบบตั้งชื่อให้ ไม่ใช่เจ้าตัวตั้ง)
ALTER TABLE users ADD COLUMN IF NOT EXISTS public_name_set_at TIMESTAMPTZ;

-- ===== 6. กรอบรางวัลฤดูกาล top 3 คนละแบบ (design.md §2.5 · F-7 เคาะ 2026-09-12 · RK-6) =====
-- ห้าม DELETE champion_s / top_ten_s: user_frames.frame_code มี FK มาที่ frames(code) และไม่มี ON DELETE
-- ปิดด้วย is_active=false แทน → rollover() เลิกใช้แจก (มี AND is_active) แต่คนที่เคยได้ยังเก็บกรอบไว้ (RK-8)
INSERT INTO frames (code, name_th, source, price_coins, rank_min, rank_max) VALUES
  ('rank_1_s', 'ที่ 1 ประจำฤดูกาล', 'rank', NULL, 1, 1),
  ('rank_2_s', 'ที่ 2 ประจำฤดูกาล', 'rank', NULL, 2, 2),
  ('rank_3_s', 'ที่ 3 ประจำฤดูกาล', 'rank', NULL, 3, 3)
ON CONFLICT (code) DO NOTHING;

UPDATE frames SET is_active = false WHERE code IN ('champion_s', 'top_ten_s');

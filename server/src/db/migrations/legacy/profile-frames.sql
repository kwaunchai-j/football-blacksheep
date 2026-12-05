-- รูปโปรไฟล์ + กรอบ + ฤดูกาลของตารางคะแนน
-- รันต่อจาก schema.sql และ monetization.sql — ทั้งไฟล์เป็น IF NOT EXISTS / IF EXISTS ล้วน รันซ้ำได้ ข้อมูลไม่หาย
--
-- ทำไมสถิติย้ายจาก "ชื่อเล่น" มาผูกกับ "บัญชี + ฤดูกาล":
-- ตาราง players เดิมคีย์ด้วย nickname UNIQUE และไม่มี user_id เลย ทำให้ (ก) บัญชีเดียวเปลี่ยนชื่อเล่น
-- = สถิติแตกเป็นหลายแถว (ข) ตอนปิดฤดูกาลระบบไม่รู้ว่าจะให้กรอบรางวัลกับบัญชีไหน (ค) guest ที่ตั้งชื่อ
-- ชนกับบัญชีจริงเคยทำให้สถิติของบัญชีจริงถูกลบทิ้งได้ (ดูคอมเมนต์เตือนที่ playerRepository เวอร์ชันเก่า)
-- ทั้งสามข้อหายไปพร้อมกันเมื่อคีย์เป็น (user_id, season_id)
-- ตาราง players ถูกลบทิ้งท้ายไฟล์ — ตอนตัดสินใจมันมี 0 แถว และไม่มีใครอ่านนอกจากตารางคะแนน

-- ===== ฤดูกาล =====
CREATE TABLE IF NOT EXISTS seasons (
  id         SERIAL PRIMARY KEY,
  name_th    TEXT NOT NULL,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- null = ฤดูกาลที่กำลังเดินอยู่
  ended_at   TIMESTAMPTZ
);

-- ด่านสุดท้ายที่การันตีว่าเปิดฤดูกาลซ้อนกันไม่ได้ แม้ cron จะยิงซ้ำหรือรันหลาย instance พร้อมกัน
CREATE UNIQUE INDEX IF NOT EXISTS one_open_season
  ON seasons ((ended_at IS NULL)) WHERE ended_at IS NULL;

-- เปิดฤดูกาลแรกให้อัตโนมัติ ถ้ายังไม่เคยมี (ไม่งั้นเกมบันทึกสถิติไม่ได้เลยตั้งแต่รอบแรก)
INSERT INTO seasons (name_th)
  SELECT 'ฤดูกาลที่ 1' WHERE NOT EXISTS (SELECT 1 FROM seasons);

-- ===== สถิติของสมาชิก ต่อฤดูกาล =====
-- guest ไม่มีแถวที่นี่เลย (ไม่มีบัญชี) — ตรงกับกติกาเดิมที่ guest ไม่ขึ้นตารางคะแนน
-- สถิติตลอดชีพ = ผลรวมทุกฤดูกาลของ user_id นั้น ไม่ต้องเก็บแยกอีกชุด
CREATE TABLE IF NOT EXISTS player_season_stats (
  user_id   BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  season_id INT    NOT NULL REFERENCES seasons(id) ON DELETE CASCADE,
  games_played        INT NOT NULL DEFAULT 0,
  games_won           INT NOT NULL DEFAULT 0,
  times_as_blacksheep INT NOT NULL DEFAULT 0,
  blacksheep_wins     INT NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, season_id)
);

CREATE INDEX IF NOT EXISTS player_season_stats_rank_idx
  ON player_season_stats (season_id, games_won DESC, games_played DESC);

-- ===== กรอบรูปโปรไฟล์ =====
-- เพิ่มกรอบใหม่ = INSERT แถว ไม่ต้อง migrate ไม่ต้อง deploy
-- CHECK ต้องเขียน IS NOT NULL ให้ครบทุกฝั่ง: ถ้าใช้แค่ price_coins > 0 แล้วค่าเป็น NULL
-- ผลลัพธ์จะเป็น NULL ไม่ใช่ FALSE และ CHECK ปล่อยผ่านเมื่อผลเป็น NULL (ตรรกะสามค่าของ SQL)
-- เคสนี้ทดสอบไว้แล้วว่าถูกปฏิเสธจริง อย่าถอด IS NOT NULL ออก
CREATE TABLE IF NOT EXISTS frames (
  code        TEXT PRIMARY KEY,
  name_th     TEXT NOT NULL,
  source      TEXT NOT NULL CHECK (source IN ('coin', 'rank')),
  price_coins INT,
  rank_min    INT,
  rank_max    INT,
  is_active   BOOLEAN NOT NULL DEFAULT true,
  -- null = วาดด้วย CSS ตาม code (ชุดสูตรอยู่ที่ client/src/frames.js)
  -- ใส่ path เมื่อไหร่ client จะวาดรูปนั้นทับแทนสูตร CSS ทันที โดยไม่ต้องแก้โค้ดหรือ deploy
  -- วิธีเอากรอบที่ออกแบบเองมาลง: วางไฟล์ที่ client/public/frames/<code>.png (โปร่งใส สี่เหลี่ยมจัตุรัส)
  -- แล้ว UPDATE frames SET asset_url = '/frames/<code>.png' WHERE code = '<code>';
  asset_url   TEXT,
  CHECK ( (source = 'coin' AND price_coins IS NOT NULL AND price_coins > 0
                          AND rank_min IS NULL AND rank_max IS NULL)
       OR (source = 'rank' AND price_coins IS NULL
                          AND rank_min IS NOT NULL AND rank_max IS NOT NULL) )
);

-- ตารางถูกสร้างไปแล้วก่อนมีคอลัมน์นี้ (migration รอบแรก 2026-09-10) จึงต้องเติมแยกด้วย
ALTER TABLE frames ADD COLUMN IF NOT EXISTS asset_url TEXT;

-- PRIMARY KEY (user_id, frame_code) = ได้กรอบเดิมซ้ำไม่ได้ ทำให้การแจกรางวัลตอนปิดฤดูกาล
-- ยิงซ้ำกี่ครั้งก็ปลอดภัย (cron ยิงซ้ำ / รันค้างแล้วรันใหม่)
CREATE TABLE IF NOT EXISTS user_frames (
  user_id     BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  frame_code  TEXT   NOT NULL REFERENCES frames(code),
  source      TEXT   NOT NULL CHECK (source IN ('purchase', 'rank')),
  -- ได้จากฤดูกาลไหน (null = ซื้อด้วยเหรียญ)
  season_id   INT    REFERENCES seasons(id),
  acquired_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, frame_code)
);

-- ===== รูปโปรไฟล์ + กรอบที่ใส่อยู่ =====
-- สองคอลัมน์นี้เก็บคนละความหมาย และห้ามเอามารวมกันอีก:
--   google_picture = URL รูปจากบัญชี Google เก็บทับใหม่ทุกครั้งที่ล็อกอิน ไม่ว่าตอนนั้นจะใช้รูปแบบไหนอยู่
--   avatar_ref     = ค่าของ preset ที่ผู้ใช้เลือกเอง (ตอนนี้เป็นอีโมจิหนึ่งตัว)
-- avatar_kind เป็นตัวบอกว่าจะเอาอันไหนไปแสดง
--
-- เวอร์ชันแรก (2026-09-10 เช้า) ใช้ avatar_ref ตัวเดียวเก็บทั้งสองความหมาย ผลคือพอผู้ใช้เลือก preset
-- URL ของ Google ถูกเขียนทับหายไป แล้วสลับกลับมาที่ "รูป Google" ก็ได้ค่าว่าง ต้องออกแล้วล็อกอินใหม่
-- ถึงจะได้รูปคืน (QA #17) · แยกคอลัมน์แล้วสลับไปมาได้โดยไม่มีอะไรหาย
--
-- avatar_kind='google' + google_picture=null = บัญชีที่ Google ไม่ได้ให้รูปมา (หรือยังไม่เคยล็อกอินซ้ำ
-- หลังฟีเจอร์นี้ขึ้น) ฝั่ง client ถอยไปใช้อวาตาร์ตัวอักษรแรก
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS avatar_kind TEXT NOT NULL DEFAULT 'google',
  ADD COLUMN IF NOT EXISTS avatar_ref  TEXT,
  ADD COLUMN IF NOT EXISTS google_picture TEXT,
  ADD COLUMN IF NOT EXISTS equipped_frame_code TEXT;

-- ย้ายค่าของบัญชีที่เก็บ URL ไว้ใน avatar_ref ตามโครงเดิม ไปยังคอลัมน์ที่ถูกต้อง แล้วล้างของเดิมทิ้ง
-- เงื่อนไข LIKE 'http%' คือตัวแยก "URL จาก Google" ออกจาก "อีโมจิ preset" ซึ่งอยู่ปนกันในคอลัมน์เดียว
-- ตอนนั้น · รันซ้ำได้: รอบที่สองไม่มีแถวไหนเข้าเงื่อนไขแล้ว
UPDATE users
   SET google_picture = avatar_ref,
       avatar_ref = NULL
 WHERE avatar_kind = 'google'
   AND avatar_ref LIKE 'http%'
   AND google_picture IS NULL;

ALTER TABLE users DROP CONSTRAINT IF EXISTS users_avatar_kind_check;
ALTER TABLE users ADD CONSTRAINT users_avatar_kind_check
  CHECK (avatar_kind IN ('google', 'preset'));

ALTER TABLE users DROP CONSTRAINT IF EXISTS users_equipped_frame_fk;
ALTER TABLE users ADD CONSTRAINT users_equipped_frame_fk
  FOREIGN KEY (equipped_frame_code) REFERENCES frames(code);

-- ===== ชื่อที่แสดงต่อสาธารณะ =====
-- ตารางคะแนนเป็นหน้าสาธารณะ (guest เปิดดูได้โดยไม่ต้องล็อกอิน) จึงห้ามแสดง users.display_name
-- ซึ่งเป็น "ชื่อ-นามสกุลจริงจาก Google" · ก่อนย้ายสถิติมาผูกกับบัญชี หน้านี้เคยแสดงชื่อเล่นที่ผู้ใช้
-- พิมพ์เอง การย้ายจึงเปลี่ยนหน้าสาธารณะเป็นชื่อจริงโดยไม่มีใครตัดสินใจ (security.md #7)
--
-- ผู้ใช้เคาะเมื่อ 2026-09-10: ให้ตั้งชื่อเล่นสาธารณะเองได้ และ **ห้ามซ้ำกัน**
-- ความไม่ซ้ำบังคับที่ระดับฐานข้อมูล ไม่ใช่แค่เช็คในโค้ด — สองคำขอที่ชิงชื่อเดียวกันพร้อมกัน
-- ต้องมีคนแพ้เสมอ · เทียบแบบ case-insensitive: "Somchai" กับ "somchai" ถือว่าชนกัน
-- ไม่งั้นการบังคับ unique แทบไม่มีความหมายในทางปฏิบัติ
ALTER TABLE users ADD COLUMN IF NOT EXISTS public_name TEXT;

-- ตั้งชื่อให้บัญชีที่ยังไม่มี — ห้ามหยิบมาจาก display_name เด็ดขาด (นั่นคือชื่อจริง)
-- ใช้ id ต่อท้ายจึงไม่มีทางซ้ำและไม่ต้องวนสุ่มใหม่
UPDATE users SET public_name = 'ผู้เล่น' || id WHERE public_name IS NULL;

ALTER TABLE users ALTER COLUMN public_name SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS users_public_name_lower_idx ON users (lower(public_name));

-- ===== เปิดทางให้ซื้อกรอบด้วยเหรียญ =====
-- ยอดเหรียญยังต้องเท่ากับผลรวม coin_transactions เสมอ การซื้อกรอบจึงต้องลงรายการที่นี่ด้วย
-- reference ต้องเป็น 'user:<id>:frame:<code>' ไม่ใช่ frame_code เปล่าๆ เพราะ unique index
-- coin_transactions_reason_reference_idx เป็น (reason, reference) ทั้งระบบ ไม่ได้แยกตาม user_id
-- ถ้าใช้ frame_code เปล่าๆ คนที่สองในระบบจะซื้อกรอบเดิมไม่ได้เลยตลอดกาล (ได้เป็นของฟรีแทน)
-- ตัวกันซื้อซ้ำของ "คนเดิม" จริงๆ คือ PRIMARY KEY ของ user_frames ไม่ใช่ index นี้
-- 'room_create' / 'refund' เลิกใช้เมื่อ 2026-09-12 (สร้างห้องฟรี) — คงไว้ใน CHECK เพราะแถวเก่ายังอ้างอยู่
ALTER TABLE coin_transactions DROP CONSTRAINT IF EXISTS coin_transactions_reason_check;
ALTER TABLE coin_transactions ADD CONSTRAINT coin_transactions_reason_check
  CHECK (reason IN ('signup_bonus', 'topup', 'ad_reward', 'room_create',
                    'refund', 'admin_adjust', 'frame_purchase'));

-- ===== กรอบตั้งต้น =====
-- ราคาเป็น (สมมติฐาน — ยังไม่ยืนยัน): ผู้ใช้บอกให้ใช้ตัวเลขชุดนี้ไปก่อนแล้วตั้งใหม่ทีหลัง
-- อ้างอิงที่ใช้คิด: สร้างห้อง 3 เหรียญ · โฆษณา 1 คลิป = 1 เหรียญ · เพดาน 10 ครั้ง/วัน = ~10 เหรียญ/วัน
-- กรอบวาดด้วย CSS ทั้งหมด (วงแหวน/ไล่สี) ยังไม่ต้องมีไฟล์รูป — เปลี่ยนเป็นรูปจริงทีหลังได้โดยไม่แตะ schema
INSERT INTO frames (code, name_th, source, price_coins, rank_min, rank_max) VALUES
  ('ring_bronze',  'วงแหวนทองแดง', 'coin', 30,  NULL, NULL),
  ('ring_silver',  'วงแหวนเงิน',   'coin', 30,  NULL, NULL),
  ('ring_forest',  'ไพรเขียว',     'coin', 30,  NULL, NULL),
  ('glow_sunset',  'อาทิตย์อัสดง',  'coin', 80,  NULL, NULL),
  ('glow_ocean',   'ทะเลลึก',      'coin', 80,  NULL, NULL),
  ('aura_gold',    'ออร่าทองคำ',   'coin', 200, NULL, NULL),
  ('champion_s',   'แชมป์ฤดูกาล',  'rank', NULL, 1, 3),
  ('top_ten_s',    'สิบอันดับแรก', 'rank', NULL, 4, 10)
ON CONFLICT (code) DO NOTHING;

-- ===== ลบตารางสถิติแบบเก่า =====
-- ต้องอยู่ท้ายสุด และ schema.sql เลิกสร้างตารางนี้แล้ว (ไม่งั้น db:init จะสร้างกลับมาทุกครั้ง)
DROP TABLE IF EXISTS players;

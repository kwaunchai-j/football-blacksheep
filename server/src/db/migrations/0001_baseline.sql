-- 0001_baseline.sql — โครงฐานข้อมูลตั้งต้นของเกมแกะดำฟุตบอล (design.md §4.2 · MR-3 · plan.md T-2502)
--
-- = schema + ข้อมูลอ้างอิง "หลังรันไฟล์เดิม 9 ไฟล์ใน legacy/ ครบตามลำดับของ db-init.js เดิม" ทุกตัวอักษรของ
-- `pg_dump --schema-only` (ชื่อ constraint · index · sequence · ลำดับคอลัมน์) · ความถูกต้องพิสูจน์ด้วย tests/migrate.test.js
-- (MR-AC-2) ไม่ใช่การอ่านด้วยตา — ถ้าจะแก้ไฟล์นี้ก่อนมีฐานไหนรันมัน ให้รันเทสต์นั้นซ้ำเสมอ
--
-- ไฟล์นี้รันครั้งเดียวต่อฐาน (ฐานว่างเท่านั้น) แล้วถูกบันทึกลง schema_migrations · ฐานที่มีอยู่ก่อนมี runner ไม่รันไฟล์นี้
-- แต่ถูกบันทึกว่า "มีผลแล้ว" ด้วย `npm run db:migrate -- --baseline` · หลังบันทึกแล้ว **ห้ามแก้ไฟล์นี้** (checksum จับ · MR-7)
-- ต้องการเปลี่ยนอะไร = ไฟล์ migration ใหม่เลขถัดไป
--
-- ไม่มีคำสั่งลบตาราง/คอลัมน์/ข้อมูลใด ๆ ในไฟล์นี้ และไม่มีตารางสถิติรายชื่อเล่นแบบเก่า · FK ประกาศไว้ในตัวตารางทั้งหมด
-- ตาราง payments ยังอยู่ (ฐาน dev ยังมี — ถอดด้วยไฟล์ใหม่ที่ติดป้ายถอยกลับไม่ได้ ตาม design §4.1 ขั้น 10)
--
-- ลำดับสร้างตารางเรียงตามการอ้างอิง FK: เกม/คลังคำ → กรอบ + ฤดูกาล → users → ตารางที่ผูกกับ users

-- ===== คลังคำ + เกม =====

-- entities: ของทุกอย่างที่เอาไปจับคู่ในเกมได้ (นักเตะ, สโมสร, ทีมชาติ, ทัวร์นาเมนต์, สนาม, โค้ช, ตำแหน่ง, กติกา)
CREATE TABLE entities (
  id SERIAL PRIMARY KEY,
  entity_type TEXT NOT NULL CHECK (entity_type IN
    ('player', 'club', 'national_team', 'tournament', 'stadium', 'coach', 'position', 'rule')),
  name_en TEXT NOT NULL,
  name_th TEXT NOT NULL,
  category TEXT,               -- หมวดย่อยที่โชว์ในเกม เช่น "นักเตะตำนาน"
  difficulty TEXT NOT NULL DEFAULT 'กลาง' CHECK (difficulty IN ('ง่าย', 'กลาง', 'ยาก')),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- entity_pairs: คู่ที่แอดมินจับไว้ - อ้าง entity 2 ตัวแทนพิมพ์คำซ้ำ
CREATE TABLE entity_pairs (
  id SERIAL PRIMARY KEY,
  entity_a_id INT NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
  entity_b_id INT NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (entity_a_id <> entity_b_id),
  UNIQUE (entity_a_id, entity_b_id)
);

CREATE TABLE games (
  id SERIAL PRIMARY KEY,
  room_code TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE game_rounds (
  id SERIAL PRIMARY KEY,
  game_id INT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  round_number INT NOT NULL,
  entity_pair_id INT REFERENCES entity_pairs(id),
  player_count INT NOT NULL,
  blacksheep_nickname TEXT NOT NULL,
  eliminated_nickname TEXT,
  outcome TEXT NOT NULL, -- villagers_win | blacksheep_win_survived
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- quiz_questions: คลังคำถามทายผลฟุตบอล (โหมดที่ 2) แบบเลือกตอบ 4 ตัวเลือก
CREATE TABLE quiz_questions (
  id SERIAL PRIMARY KEY,
  question_th TEXT NOT NULL,
  choice_a TEXT NOT NULL,
  choice_b TEXT NOT NULL,
  choice_c TEXT NOT NULL,
  choice_d TEXT NOT NULL,
  correct_choice CHAR(1) NOT NULL CHECK (correct_choice IN ('a', 'b', 'c', 'd')),
  category TEXT,
  difficulty TEXT NOT NULL DEFAULT 'กลาง' CHECK (difficulty IN ('ง่าย', 'กลาง', 'ยาก')),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- หมวดของเกม "ทายนักเตะบนหัว" ที่แอดมินจัดการเองได้ — ราคาไม่อยู่ในตารางนี้ (หมวดเสียเหรียญมีแถว item_catalog 'headsup_cat_<code>')
CREATE TABLE headsup_categories (
  id          SERIAL PRIMARY KEY,
  -- ใช้ต่อท้ายรหัสสินค้า (headsup_cat_<code>) ซึ่ง validator ฝั่ง items จำกัด [a-z0-9_]{1,40} — จึงจำกัดตัวพิมพ์เล็ก/เลข ไม่เกิน 24
  code        TEXT NOT NULL UNIQUE CHECK (code ~ '^[a-z0-9]{1,24}$'),
  name_th     TEXT NOT NULL CHECK (char_length(name_th) BETWEEN 1 AND 40),
  subtitle    TEXT NOT NULL DEFAULT '' CHECK (char_length(subtitle) <= 60),
  is_free     BOOLEAN NOT NULL DEFAULT true,
  is_active   BOOLEAN NOT NULL DEFAULT true,
  sort_order  INT NOT NULL DEFAULT 0,
  -- หน้าตาตัวการ์ตูนของหมวดบนหน้าเลือก — เป็นแค่ของตกแต่ง ไม่กระทบกติกา
  kit_color   TEXT NOT NULL DEFAULT '#c8333b' CHECK (kit_color  ~ '^#[0-9a-fA-F]{6}$'),
  trim_color  TEXT NOT NULL DEFAULT '#f2f2f2' CHECK (trim_color ~ '^#[0-9a-fA-F]{6}$'),
  skin_color  TEXT NOT NULL DEFAULT '#f1c7a5' CHECK (skin_color ~ '^#[0-9a-fA-F]{6}$'),
  hair_color  TEXT NOT NULL DEFAULT '#3a2618' CHECK (hair_color ~ '^#[0-9a-fA-F]{6}$'),
  hair_style  TEXT NOT NULL DEFAULT 'short' CHECK (hair_style IN ('spiky', 'short', 'afro', 'long', 'mohawk')),
  shirt_no    INT  NOT NULL DEFAULT 10 CHECK (shirt_no BETWEEN 1 AND 99),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- หมวด ↔ นักเตะ แบบ many-to-many ผ่านตาราง entities เดิม (entity_type = 'player')
CREATE TABLE headsup_category_players (
  category_id INT NOT NULL REFERENCES headsup_categories(id) ON DELETE CASCADE,
  entity_id   INT NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
  PRIMARY KEY (category_id, entity_id)
);

CREATE INDEX headsup_category_players_entity_idx ON headsup_category_players (entity_id);

-- ===== ฤดูกาล + กรอบรูปโปรไฟล์ =====

CREATE TABLE seasons (
  id         SERIAL PRIMARY KEY,
  name_th    TEXT NOT NULL,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- null = ฤดูกาลที่กำลังเดินอยู่
  ended_at   TIMESTAMPTZ
);

-- ด่านสุดท้ายที่การันตีว่าเปิดฤดูกาลซ้อนกันไม่ได้ แม้ cron จะยิงซ้ำหรือรันหลาย instance พร้อมกัน
CREATE UNIQUE INDEX one_open_season
  ON seasons ((ended_at IS NULL)) WHERE ended_at IS NULL;

-- เพิ่มกรอบใหม่ = INSERT แถว ไม่ต้อง migrate ไม่ต้อง deploy
-- CHECK ต้องเขียน IS NOT NULL ให้ครบทุกฝั่ง: ถ้าค่าเป็น NULL ผลลัพธ์จะเป็น NULL ไม่ใช่ FALSE และ CHECK ปล่อยผ่านเมื่อผลเป็น NULL
CREATE TABLE frames (
  code        TEXT PRIMARY KEY,
  name_th     TEXT NOT NULL,
  source      TEXT NOT NULL CHECK (source IN ('coin', 'rank')),
  price_coins INT,
  rank_min    INT,
  rank_max    INT,
  is_active   BOOLEAN NOT NULL DEFAULT true,
  -- null = วาดด้วย CSS ตาม code (client/src/frames.js) · ใส่ path เมื่อไหร่ client จะวาดรูปนั้นทับแทน
  asset_url   TEXT,
  CHECK ( (source = 'coin' AND price_coins IS NOT NULL AND price_coins > 0
                          AND rank_min IS NULL AND rank_max IS NULL)
       OR (source = 'rank' AND price_coins IS NULL
                          AND rank_min IS NOT NULL AND rank_max IS NOT NULL) )
);

-- ===== สมาชิก =====

-- ผู้ใช้ที่สมัครสมาชิกผ่าน Google OAuth — google_id คือ identity เดียวที่ยืนยันตัวตน
-- ลำดับคอลัมน์ตรงกับฐานที่สร้างจากไฟล์เดิม (MR-AC-2 เทียบลำดับคอลัมน์ด้วย)
CREATE TABLE users (
  id BIGSERIAL PRIMARY KEY,
  google_id TEXT UNIQUE NOT NULL,
  email TEXT NOT NULL,
  display_name TEXT NOT NULL,
  -- ยอดเหรียญคงเหลือ = ผลรวมของ coin_transactions เสมอ (แยกเก็บไว้เพื่ออ่านเร็ว)
  -- CHECK ตรงนี้คือด่านสุดท้ายที่การันตีว่าติดลบไม่ได้ แม้โค้ดจะมีบั๊ก
  coin_balance INT NOT NULL DEFAULT 0 CHECK (coin_balance >= 0),
  -- เพิ่มค่านี้เพื่อเตะ JWT เก่าทั้งหมดของบัญชีนี้ (ใช้ตอน "ออกจากระบบทุกเครื่อง")
  token_version INT NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- รูปโปรไฟล์: 'letter' (ตัวอักษรแรก ตัวหลัก) หรือ 'preset' (อีโมจิที่เลือกเองเก็บใน avatar_ref)
  avatar_kind TEXT NOT NULL DEFAULT 'letter',
  avatar_ref TEXT,
  equipped_frame_code TEXT,
  -- ชื่อที่แสดงต่อสาธารณะ — ห้ามหยิบจาก display_name (นั่นคือชื่อจริงจาก Google) · ไม่ซ้ำกันแบบ case-insensitive (ดัชนีด้านล่าง)
  public_name TEXT NOT NULL,
  -- NULL = ยังใช้ชื่อที่ระบบตั้งให้ → client บังคับหน้าตั้งชื่อก่อนเล่นต่อ
  public_name_set_at TIMESTAMPTZ,
  CONSTRAINT users_avatar_kind_check CHECK (avatar_kind IN ('letter', 'preset')),
  CONSTRAINT users_equipped_frame_fk FOREIGN KEY (equipped_frame_code) REFERENCES frames(code)
);

CREATE UNIQUE INDEX users_public_name_lower_idx ON users (lower(public_name));

-- ชื่อ guest จาก SEQUENCE: guest ไม่มีแถวใน users จึงไม่มี unique index ไหนกันชื่อซ้ำให้ได้ — ชื่อที่ได้ = 'guest' || nextval('guest_name_seq')
CREATE SEQUENCE guest_name_seq START 1;

-- สมุดบัญชีเหรียญ: ทุกการเปลี่ยนแปลงยอดต้องมีบรรทัดที่นี่เสมอ ห้ามแก้ coin_balance ตรง ๆ
-- amount เป็นบวก = ได้เหรียญ, เป็นลบ = ใช้เหรียญ
-- 'room_create' / 'refund' เลิกเขียนใหม่แล้วแต่คงไว้ใน CHECK เพราะแถวเก่ายังอ้างอยู่ (การถอดค่าที่มีแถวใช้อยู่ทำให้ ALTER ล้ม)
CREATE TABLE coin_transactions (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount INT NOT NULL CHECK (amount <> 0),
  balance_after INT NOT NULL CHECK (balance_after >= 0),
  reason TEXT NOT NULL,
  -- ตัวอ้างอิงฝั่งต้นทาง: payment id / ตั๋วโฆษณา / โค้ดห้อง — ใช้กันบันทึกซ้ำด้วย
  reference TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT coin_transactions_reason_check CHECK (reason IN
    ('signup_bonus', 'topup', 'ad_reward', 'room_create', 'refund', 'admin_adjust',
     'frame_purchase', 'item_purchase', 'game_reward', 'match_entry'))
);

-- idempotency: เหตุการณ์เดียวกัน (เช่น webhook ยิงซ้ำ) จะเพิ่มเหรียญได้ครั้งเดียว
-- ระวัง: unique นี้เป็น (reason, reference) ของทั้งระบบ ไม่ได้แยกตาม user_id — reference ต้องมี user id อยู่ในค่าเสมอ
CREATE UNIQUE INDEX coin_transactions_reason_reference_idx
  ON coin_transactions (reason, reference) WHERE reference IS NOT NULL;
CREATE INDEX coin_transactions_user_created_idx
  ON coin_transactions (user_id, created_at DESC);

-- รายการเติมเงินผ่าน payment gateway (Omise — เลิกใช้แล้วในแอปมือถือ แต่ตารางยังอยู่บนฐาน dev จึงต้องอยู่ใน baseline)
CREATE TABLE payments (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL DEFAULT 'omise',
  provider_charge_id TEXT UNIQUE,
  package_id TEXT NOT NULL,
  -- เก็บเป็นสตางค์ (จำนวนเต็ม) ตามที่ Omise ใช้ — ห้ามใช้ float กับเงินเด็ดขาด
  amount_satang INT NOT NULL CHECK (amount_satang > 0),
  currency TEXT NOT NULL DEFAULT 'THB',
  coins INT NOT NULL CHECK (coins > 0),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'failed', 'expired')),
  -- แยกจาก status เพราะ "จ่ายเงินสำเร็จ" กับ "เติมเหรียญเข้ากระเป๋าแล้ว" เป็นคนละก้าว
  coins_credited BOOLEAN NOT NULL DEFAULT false,
  authorize_uri TEXT,   -- ลิงก์/QR ที่ผู้ใช้ต้องไปทำรายการต่อ (PromptPay, 3-D Secure)
  failure_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX payments_user_created_idx ON payments (user_id, created_at DESC);

-- ตั๋วดูโฆษณาแลกเหรียญ: ออกตั๋วก่อนดู -> ดูจบ -> ขึ้นเงินด้วยตั๋วใบนั้นได้ครั้งเดียว
CREATE TABLE ad_reward_tickets (
  id BIGSERIAL PRIMARY KEY,
  ticket TEXT NOT NULL UNIQUE,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,  -- 'gam' | 'mock' | 'adsense' — ไม่มี CHECK โดยเจตนา
  coins INT NOT NULL CHECK (coins > 0),
  status TEXT NOT NULL DEFAULT 'issued' CHECK (status IN ('issued', 'rewarded', 'rejected')),
  issued_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  rewarded_at TIMESTAMPTZ,
  ip TEXT,
  user_agent TEXT
);

-- ใช้เช็คโควตารายวันและ cooldown ต่อบัญชี
CREATE INDEX ad_reward_tickets_user_rewarded_idx
  ON ad_reward_tickets (user_id, rewarded_at DESC) WHERE status = 'rewarded';

-- ===== สถิติ + กรอบของสมาชิก =====

-- guest ไม่มีแถวที่นี่เลย (ไม่มีบัญชี) · สถิติตลอดชีพ = ผลรวมทุกฤดูกาลของ user_id นั้น
CREATE TABLE player_season_stats (
  user_id   BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  season_id INT    NOT NULL REFERENCES seasons(id) ON DELETE CASCADE,
  games_played        INT NOT NULL DEFAULT 0,
  games_won           INT NOT NULL DEFAULT 0,
  times_as_blacksheep INT NOT NULL DEFAULT 0,
  blacksheep_wins     INT NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, season_id)
);

CREATE INDEX player_season_stats_rank_idx
  ON player_season_stats (season_id, games_won DESC, games_played DESC);

-- PRIMARY KEY (user_id, frame_code) = ได้กรอบเดิมซ้ำไม่ได้ ทำให้การแจกรางวัลตอนปิดฤดูกาลยิงซ้ำกี่ครั้งก็ปลอดภัย
CREATE TABLE user_frames (
  user_id     BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  frame_code  TEXT   NOT NULL REFERENCES frames(code),
  source      TEXT   NOT NULL CHECK (source IN ('purchase', 'rank')),
  -- ได้จากฤดูกาลไหน (null = ซื้อด้วยเหรียญ)
  season_id   INT    REFERENCES seasons(id),
  acquired_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, frame_code)
);

-- แหล่งความจริงของอันดับ: หนึ่งแถว = ผลของสมาชิกหนึ่งคนในเกมหนึ่งเกมที่เล่นจบ · guest ไม่มีแถวที่นี่
-- player_season_stats เป็น read model ของตารางนี้ — ต้องเขียนสองตารางในทรานแซกชันเดียวเสมอ
CREATE TABLE season_game_results (
  id           BIGSERIAL PRIMARY KEY,
  season_id    INT    NOT NULL REFERENCES seasons(id) ON DELETE CASCADE,
  user_id      BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  -- games.id ของเกมที่จบ · NULL ได้ เพราะไม่ใช่ทุกโหมดที่เขียนแถวลง games
  game_id      INT REFERENCES games(id) ON DELETE SET NULL,
  won              BOOLEAN NOT NULL,
  was_blacksheep   BOOLEAN NOT NULL DEFAULT false,
  blacksheep_won   BOOLEAN NOT NULL DEFAULT false,
  finished_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- แกะดำชนะได้ต่อเมื่อเป็นแกะดำ — กันข้อมูลขัดกันเองที่ระดับฐานข้อมูล ไม่ใช่แค่ในโค้ด
  CONSTRAINT season_game_results_blacksheep_check CHECK (NOT blacksheep_won OR was_blacksheep)
);

-- อันดับ + ตัวตัดเสมออ่านจาก index นี้ (db/rankingQuery.js)
CREATE INDEX season_game_results_rank_idx
  ON season_game_results (season_id, user_id, finished_at);

-- ===== ของที่ซื้อด้วยเหรียญที่ไม่ใช่กรอบ =====

-- โครงเดียวกับ frames โดยเจตนา: เพิ่มของใหม่ = INSERT แถว ไม่ต้องแก้โค้ด ไม่ต้อง deploy
CREATE TABLE item_catalog (
  code         TEXT PRIMARY KEY,
  name_th      TEXT NOT NULL,
  price_coins  INT  NOT NULL CHECK (price_coins > 0),
  -- true = ซื้อซ้ำได้ (การ์ดเปลี่ยนชื่อ · โหมด hard ต่อครั้ง) · false = มีได้ครั้งเดียวตลอดกาล (โหมด hard ถาวร)
  repeatable   BOOLEAN NOT NULL DEFAULT true,
  is_active    BOOLEAN NOT NULL DEFAULT true,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- คลังของผู้ใช้ · qty = จำนวนที่ถืออยู่และยังไม่ได้ใช้
CREATE TABLE user_items (
  user_id    BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  item_code  TEXT   NOT NULL REFERENCES item_catalog(code),
  qty        INT    NOT NULL DEFAULT 0 CHECK (qty >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, item_code)
);

-- ===== รายงานผู้เล่น =====

-- รายงานเก็บเป็น log ให้คนดู ไม่ปิดบัญชีอัตโนมัติ · reporter/reported เป็น NULL ได้เพราะ guest ไม่มีแถวใน users
CREATE TABLE player_reports (
  id                BIGSERIAL PRIMARY KEY,
  reporter_user_id  BIGINT REFERENCES users(id) ON DELETE SET NULL,
  reporter_pid      TEXT,
  reported_user_id  BIGINT REFERENCES users(id) ON DELETE SET NULL,
  reported_pid      TEXT,
  -- ชื่อที่แสดงตอนนั้น เก็บเป็นสำเนาเพราะ public_name เปลี่ยนได้ และ guest ไม่มีแถวให้ JOIN
  reported_name     TEXT NOT NULL,
  room_code         TEXT,
  -- ข้อความที่ถูกรายงาน เก็บ "ค่าดิบก่อนเซ็นเซอร์" เพื่อให้คนตรวจเห็นของจริง — ห้ามส่งกลับไปให้ผู้เล่น
  context_text      TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  reviewed_at       TIMESTAMPTZ,
  reviewed_note     TEXT,
  -- ต้องระบุอย่างน้อยหนึ่งฝั่งว่ารายงานใคร ไม่งั้นแถวนี้ไร้ประโยชน์
  CONSTRAINT player_reports_target_check CHECK (reported_user_id IS NOT NULL OR reported_pid IS NOT NULL)
);

CREATE INDEX player_reports_pending_idx
  ON player_reports (created_at DESC) WHERE reviewed_at IS NULL;
-- ใช้ตอบคำถาม "คนนี้ถูกรายงานมากี่ครั้งแล้ว"
CREATE INDEX player_reports_reported_idx
  ON player_reports (reported_user_id, created_at DESC) WHERE reported_user_id IS NOT NULL;

-- ===== ข้อมูลอ้างอิง =====
-- ทุกแถวใช้ ON CONFLICT DO NOTHING / WHERE NOT EXISTS ตาม design §4.2 MR-3

-- ฤดูกาลแรก (ถ้าไม่มี เกมบันทึกสถิติไม่ได้เลยตั้งแต่รอบแรก) — เฉพาะเมื่อตารางว่าง
INSERT INTO seasons (name_th)
  SELECT 'ฤดูกาลที่ 1' WHERE NOT EXISTS (SELECT 1 FROM seasons);

-- กรอบ 11 แถว: ราคากรอบ coin 30/30/30/80/80/200 = ค่าเดิมจากฐาน dev — ราคายังไม่เคาะ ดู design UQ-7 / review #26
-- champion_s / top_ten_s ปิด (is_active=false) แต่ห้ามลบ: user_frames.frame_code มี FK มาที่ frames(code) และคนที่เคยได้ยังเก็บกรอบไว้
INSERT INTO frames (code, name_th, source, price_coins, rank_min, rank_max, is_active) VALUES
  ('ring_bronze',  'วงแหวนทองแดง',     'coin', 30,   NULL, NULL, true),
  ('ring_silver',  'วงแหวนเงิน',       'coin', 30,   NULL, NULL, true),
  ('ring_forest',  'ไพรเขียว',         'coin', 30,   NULL, NULL, true),
  ('glow_sunset',  'อาทิตย์อัสดง',      'coin', 80,   NULL, NULL, true),
  ('glow_ocean',   'ทะเลลึก',          'coin', 80,   NULL, NULL, true),
  ('aura_gold',    'ออร่าทองคำ',       'coin', 200,  NULL, NULL, true),
  ('champion_s',   'แชมป์ฤดูกาล',      'rank', NULL, 1,    3,    false),
  ('top_ten_s',    'สิบอันดับแรก',     'rank', NULL, 4,    10,   false),
  ('rank_1_s',     'ที่ 1 ประจำฤดูกาล', 'rank', NULL, 1,    1,    true),
  ('rank_2_s',     'ที่ 2 ประจำฤดูกาล', 'rank', NULL, 2,    2,    true),
  ('rank_3_s',     'ที่ 3 ประจำฤดูกาล', 'rank', NULL, 3,    3,    true)
ON CONFLICT (code) DO NOTHING;

-- ของใน item_catalog 3 แถว: hard_mode_pass 2 เหรียญ/ครั้ง (หักตอนเกมเริ่มจริง) · hard_mode_unlock 100 ปลดถาวร ·
-- rename_card 50 เหรียญ/ใบ = ค่าเดิมจากฐาน dev — ราคายังไม่เคาะ ดู design UQ-7 / review #26 · ราคาปรับได้ตลอดด้วย UPDATE item_catalog ไม่ต้อง deploy
INSERT INTO item_catalog (code, name_th, price_coins, repeatable) VALUES
  ('hard_mode_pass',   'โหมดยาก 1 เกม',    2,   true),
  ('hard_mode_unlock', 'โหมดยากถาวร',     100, false),
  ('rename_card',      'การ์ดเปลี่ยนชื่อ',  50,  true)
ON CONFLICT (code) DO NOTHING;

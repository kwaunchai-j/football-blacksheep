-- เกมแกะดำฟุตบอล: schema (v3 - เพิ่มโหมดทายคำถามฟุตบอล)
-- หมายเหตุ: ไฟล์นี้รีเซ็ต schema ทั้งหมด (DROP + CREATE) รันแล้วข้อมูลเก่าหายทั้งหมด

DROP TABLE IF EXISTS game_rounds CASCADE;
DROP TABLE IF EXISTS games CASCADE;
DROP TABLE IF EXISTS players CASCADE;
DROP TABLE IF EXISTS entity_pairs CASCADE;
DROP TABLE IF EXISTS entities CASCADE;
DROP TABLE IF EXISTS word_pairs CASCADE;
DROP TABLE IF EXISTS quiz_questions CASCADE;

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

-- entity_pairs: คู่ที่แอดมินจับไว้ (แทน word_pairs เดิม) - อ้าง entity 2 ตัวแทนพิมพ์คำซ้ำ
CREATE TABLE entity_pairs (
  id SERIAL PRIMARY KEY,
  entity_a_id INT NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
  entity_b_id INT NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (entity_a_id <> entity_b_id),
  UNIQUE (entity_a_id, entity_b_id)
);

CREATE TABLE players (
  id SERIAL PRIMARY KEY,
  nickname TEXT UNIQUE NOT NULL,
  games_played INT NOT NULL DEFAULT 0,
  games_won INT NOT NULL DEFAULT 0,
  times_as_blacksheep INT NOT NULL DEFAULT 0,
  blacksheep_wins INT NOT NULL DEFAULT 0,
  -- true = สร้างจากผู้เล่นที่ไม่ได้ล็อกอิน (guest mode) — กันออกจากตารางคะแนน และลบทิ้งตอนปิด session
  is_guest BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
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

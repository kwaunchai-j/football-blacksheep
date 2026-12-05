-- 2026-11-24-headsup.sql — เกม "ทายนักเตะบนหัว" (Heads Up): หมวดนักเตะที่แอดมินจัดการเองได้
--
-- เกมนี้เล่นบนเครื่องเดียว ไม่มีห้อง/socket — server มีหน้าที่แค่ (1) บอกว่ามีหมวดอะไร ผู้ใช้ปลดล็อคแล้วหรือยัง
-- (2) แจกชุดนักเตะสุ่มจากหมวดที่เลือก (3) ขายหมวดที่เสียเหรียญผ่านระบบ item_catalog เดิม (ไม่มีตารางเงินใหม่)
--
-- ราคาไม่อยู่ในตารางนี้โดยเจตนา: หมวดที่เสียเหรียญมีแถว item_catalog ชื่อ 'headsup_cat_<code>' (repeatable=false = ปลดถาวร)
-- แหล่งความจริงของราคาจึงมีที่เดียว และการซื้อใช้ POST /api/items/:code/purchase + Idempotency-Key ตามเดิมทุกอย่าง
-- หมวดฟรี = ไม่มีแถว item_catalog (หรือถ้าเคยเสียเหรียญแล้วเปลี่ยนเป็นฟรี แถวถูกปิด is_active ไว้ — ไม่ลบ เพราะ user_items อ้างอยู่)
--
-- รันซ้ำได้ (IF NOT EXISTS ทั้งหมด) · schema.sql ลบ entities ตอน db:init ซึ่งพาตารางเชื่อมตามไปด้วย (CASCADE) — ไฟล์นี้อยู่ท้ายรายการเพื่อสร้างใหม่

CREATE TABLE IF NOT EXISTS headsup_categories (
  id          SERIAL PRIMARY KEY,
  -- ใช้ต่อท้ายรหัสสินค้า (headsup_cat_<code>) ซึ่ง validator ฝั่ง items จำกัด [a-z0-9_]{1,40} — จึงจำกัดตัวพิมพ์เล็ก/เลข ไม่เกิน 24
  code        TEXT NOT NULL UNIQUE CHECK (code ~ '^[a-z0-9]{1,24}$'),
  name_th     TEXT NOT NULL CHECK (char_length(name_th) BETWEEN 1 AND 40),
  subtitle    TEXT NOT NULL DEFAULT '' CHECK (char_length(subtitle) <= 60),
  is_free     BOOLEAN NOT NULL DEFAULT true,
  is_active   BOOLEAN NOT NULL DEFAULT true,
  sort_order  INT NOT NULL DEFAULT 0,
  -- หน้าตาตัวการ์ตูนของหมวดบนหน้าเลือก (สีเสื้อ/ขอบเสื้อ/ผิว/ผม + เลขเสื้อ) — เป็นแค่ของตกแต่ง ไม่กระทบกติกา
  kit_color   TEXT NOT NULL DEFAULT '#c8333b' CHECK (kit_color  ~ '^#[0-9a-fA-F]{6}$'),
  trim_color  TEXT NOT NULL DEFAULT '#f2f2f2' CHECK (trim_color ~ '^#[0-9a-fA-F]{6}$'),
  skin_color  TEXT NOT NULL DEFAULT '#f1c7a5' CHECK (skin_color ~ '^#[0-9a-fA-F]{6}$'),
  hair_color  TEXT NOT NULL DEFAULT '#3a2618' CHECK (hair_color ~ '^#[0-9a-fA-F]{6}$'),
  hair_style  TEXT NOT NULL DEFAULT 'short' CHECK (hair_style IN ('spiky', 'short', 'afro', 'long', 'mohawk')),
  shirt_no    INT  NOT NULL DEFAULT 10 CHECK (shirt_no BETWEEN 1 AND 99),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- หมวด ↔ นักเตะ แบบ many-to-many (นักเตะหนึ่งคนอยู่ได้หลายหมวด เช่น เมสซี่อยู่ทั้ง "ลาลีกา" และ "นักเตะตำนาน")
-- ใช้ตาราง entities เดิม (entity_type = 'player') จึงไม่มีรายชื่อซ้ำสองที่
CREATE TABLE IF NOT EXISTS headsup_category_players (
  category_id INT NOT NULL REFERENCES headsup_categories(id) ON DELETE CASCADE,
  entity_id   INT NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
  PRIMARY KEY (category_id, entity_id)
);

CREATE INDEX IF NOT EXISTS headsup_category_players_entity_idx ON headsup_category_players (entity_id);

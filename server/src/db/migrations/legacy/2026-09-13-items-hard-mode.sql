-- 2026-09-13-items-hard-mode.sql — แถว item_catalog ของโหมด hard (requirement.md F-10 ราคาเคาะ 2026-09-13 · plan.md T-804/T-808)
--
-- ราคาที่เคาะแล้วเท่านั้นถึงใส่แถวได้ (price_coins NOT NULL CHECK > 0 โดยเจตนา):
--   hard_mode_pass    2 เหรียญ/ครั้ง — หัวห้องถูกหักตอนเกมเริ่มจริง (server/src/game/hardMode.js) ไม่ได้ถือเป็น qty
--   hard_mode_unlock  100 เหรียญ ปลดถาวร — repeatable=false มีได้ครั้งเดียว เจ้าของไม่ถูกหักต่อครั้งอีก
-- การ์ดเปลี่ยนชื่อ (rename_card) ยังไม่มีแถว — ราคายังไม่เคาะ (plan.md UP-2) เพิ่มเมื่อผู้ใช้ให้ราคา (T-807)
-- ราคาปรับได้ตลอด (ผู้ใช้ระบุ 2026-09-13) = UPDATE item_catalog ไม่ต้อง deploy
INSERT INTO item_catalog (code, name_th, price_coins, repeatable) VALUES
  ('hard_mode_pass',   'โหมดยาก 1 เกม',        2, true),
  ('hard_mode_unlock', 'โหมดยากถาวร',         100, false)
ON CONFLICT (code) DO NOTHING;

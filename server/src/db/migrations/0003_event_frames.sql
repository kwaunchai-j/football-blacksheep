-- 0003_event_frames.sql — กรอบ beta: แหล่งที่มาใหม่ 'event' ของ frames / user_frames + แถวกรอบ beta_tester
-- (design.md §2.15 · plan.md T-2714 · ผู้ใช้ยืนยัน schema 2026-12-05)
--
-- ถอยกลับได้ (คืน CHECK เดิม + ลบแถว beta_tester) ตราบที่ยังไม่มีแถว user_frames ที่ source = 'event'
-- ไม่มีคอลัมน์ใหม่ ไม่มีตารางใหม่ ไม่มี backfill · ไม่ใช่ขั้นถอยกลับไม่ได้ · ไม่มี BEGIN/COMMIT (runner คุมทรานแซกชันเอง MR-4)
-- ชื่อ constraint ตรวจจาก pg_constraint ของฐานที่สร้างจาก 0001 แล้ว: frames_source_check · frames_check · user_frames_source_check
-- เมื่อไฟล์นี้ถูกรันที่ใดแล้ว **ห้ามแก้** — รูปกรอบ/ชื่อจริงให้ใส่ด้วย migration ไฟล์ใหม่ที่ UPDATE แถว (T-2717)

-- ===== 1. frames: รับ source 'event' — ไม่มีราคา ไม่มีช่วงอันดับ =====
ALTER TABLE frames DROP CONSTRAINT frames_source_check;
ALTER TABLE frames ADD CONSTRAINT frames_source_check CHECK (source IN ('coin', 'rank', 'event'));
ALTER TABLE frames DROP CONSTRAINT frames_check;
ALTER TABLE frames ADD CONSTRAINT frames_check CHECK (
     (source = 'coin'  AND price_coins IS NOT NULL AND price_coins > 0 AND rank_min IS NULL AND rank_max IS NULL)
  OR (source = 'rank'  AND price_coins IS NULL AND rank_min IS NOT NULL AND rank_max IS NOT NULL)
  OR (source = 'event' AND price_coins IS NULL AND rank_min IS NULL AND rank_max IS NULL)
);

-- ===== 2. user_frames: รับ source 'event' (season_id = NULL) =====
ALTER TABLE user_frames DROP CONSTRAINT user_frames_source_check;
ALTER TABLE user_frames ADD CONSTRAINT user_frames_source_check CHECK (source IN ('purchase', 'rank', 'event'));

-- ===== 3. แถวกรอบ beta — รหัส beta_tester คงถาวร · ชื่อและรูปเป็นค่าชั่วคราว (asset_url NULL = แอปวาดด้วยโค้ด MA-12) =====
INSERT INTO frames (code, name_th, source, price_coins, rank_min, rank_max)
VALUES ('beta_tester', 'Beta Tester', 'event', NULL, NULL, NULL)
ON CONFLICT (code) DO NOTHING;

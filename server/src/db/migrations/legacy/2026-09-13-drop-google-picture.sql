-- 2026-09-13-drop-google-picture.sql — ถอดรูปโปรไฟล์จาก Google ออกทั้งคลาส (design.md §2.1(ก) · §4 ขั้น 7–9 · plan.md T-505)
--
-- requirement.md F-5 [เคาะ 2026-09-12]: ตัวอักษรแรกเป็นตัวหลัก · เลิกดึงรูปจาก Google ทั้งหมด
-- ไฟล์นี้แยกจาก 2026-09-12-membership-rules.sql โดยเจตนา เพราะขั้น 7 และ 9 **ถอยกลับไม่ได้**:
--   7. ไม่รู้ว่าแถวไหนเคยเป็น 'google' หลัง UPDATE
--   9. URL รูปหายถาวร — ผู้ใช้ยอมรับ 2026-09-12 (ถ้าเปลี่ยนใจต้องรอให้ทุกคนล็อกอินใหม่)
-- ก่อนรันบนฐานที่มีข้อมูลจริง ต้อง pg_dump users ไว้ก่อน (design.md R-1) — db:init รันไฟล์นี้ต่อท้ายอัตโนมัติ
-- แต่บนฐาน dev ที่ users ถูก DROP ทุกครั้งอยู่แล้ว (monetization.sql) ก็ไม่มีอะไรให้เสีย
--
-- ลำดับสำคัญ: ปลด CHECK เก่า ('google','preset') ก่อน — ไม่งั้น UPDATE เป็น 'letter' ถูก CHECK เก่าปฏิเสธ (เจอจริงตอนรัน 2026-09-13)
-- แล้ว UPDATE ให้พ้นค่า 'google' จึงค่อยรัด CHECK ใหม่ — รัดก่อน backfill คำสั่งล้มทั้งก้อน
-- ทั้งไฟล์รันซ้ำได้ (IF EXISTS / WHERE เฉพาะแถวที่ยังเป็น 'google')

-- ===== 7. backfill (ปลด CHECK เก่าก่อน) =====
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_avatar_kind_check;
UPDATE users SET avatar_kind = 'letter' WHERE avatar_kind = 'google';

-- ===== 8. CHECK + DEFAULT =====
ALTER TABLE users ADD CONSTRAINT users_avatar_kind_check
  CHECK (avatar_kind IN ('letter', 'preset'));
ALTER TABLE users ALTER COLUMN avatar_kind SET DEFAULT 'letter';

-- ===== 9. DROP COLUMN — ถอยกลับไม่ได้ =====
ALTER TABLE users DROP COLUMN IF EXISTS google_picture;

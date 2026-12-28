-- migrate:irreversible
-- 0006_store_compliance.sql — สิ่งที่สโตร์บังคับ: ลบบัญชี · บล็อก · คำขอลบทางเว็บ (design.md §2.19 · requirement.md F-18 · ผู้ใช้ยืนยัน schema 2026-12-27)
--
-- **ถอยกลับไม่ได้**: ขั้น (4) ล้างชื่อผู้เล่นออกจากบันทึกเกมแกะดำเก่าทั้งหมด (DL-8) · runner ต้องได้ `--allow-irreversible 0006_store_compliance`
-- และ pg_dump ก่อนเสมอ (MR-9) · บน production ต้องมี `--confirm-production` ด้วย · โค้ดรุ่นก่อนบูตไม่ขึ้นหลังรันไฟล์นี้ (MR-12)
-- เมื่อไฟล์นี้ถูกรันที่ใดแล้ว **ห้ามแก้** (checksum จับ)

-- (1) สถานะ "รอลบ" ของบัญชี (DL-2) — ทั้งสามคอลัมน์ว่าง = บัญชีปกติ
ALTER TABLE users ADD COLUMN deletion_requested_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN deletion_due_at       TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN deletion_source       TEXT;
ALTER TABLE users ADD CONSTRAINT users_deletion_source_check
  CHECK (deletion_source IS NULL OR deletion_source IN ('app', 'web'));
ALTER TABLE users ADD CONSTRAINT users_deletion_state_check
  CHECK ((deletion_requested_at IS NULL) = (deletion_due_at IS NULL)
     AND (deletion_requested_at IS NULL) = (deletion_source IS NULL));
-- ตัวกวาด (DL-6) หาบัญชีที่ครบกำหนด
CREATE INDEX users_deletion_due_idx ON users (deletion_due_at) WHERE deletion_due_at IS NOT NULL;
-- หา guest ที่รวมเข้าสมาชิกคนหนึ่ง (DL-5 · GA-14 บอกว่าการค้นย้อนต้องมี index)
CREATE INDEX users_merged_into_idx ON users (merged_into_user_id) WHERE merged_into_user_id IS NOT NULL;

-- (2) การบล็อก (BL-1) — ลบบัญชีฝั่งใดแถวหายตาม
CREATE TABLE user_blocks (
  blocker_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_user_id, blocked_user_id),
  CHECK (blocker_user_id <> blocked_user_id)
);
CREATE INDEX user_blocks_blocked_idx ON user_blocks (blocked_user_id);

-- (3) คำขอลบจากหน้าเว็บ (WD-*) — ผู้ขอพิสูจน์ตัวด้วยการล็อกอิน Google/Apple บนเว็บ (UQ-45) จึงเก็บแค่รหัสบัญชี ไม่เก็บอีเมลหรือข้อความที่กรอก
CREATE TABLE account_deletion_requests (
  id           BIGSERIAL PRIMARY KEY,
  user_id      BIGINT REFERENCES users(id) ON DELETE SET NULL,  -- ลบเสร็จแล้วเหลือ NULL = หลักฐานว่าทำแล้ว โดยไม่รู้ว่าใคร
  status       TEXT NOT NULL DEFAULT 'pending'
               CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled', 'completed')),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_at   TIMESTAMPTZ,
  admin_note   TEXT CHECK (admin_note IS NULL OR char_length(admin_note) <= 200)
);
CREATE UNIQUE INDEX account_deletion_requests_one_pending_idx
  ON account_deletion_requests (user_id) WHERE status = 'pending';

-- (4) ชื่อผู้เล่นในบันทึกเกมแกะดำ (DL-8) — เลิกเก็บ · ล้างของเดิมทั้งหมด (ไม่มีโค้ดใดอ่านสองคอลัมน์นี้)
ALTER TABLE game_rounds ALTER COLUMN blacksheep_nickname DROP NOT NULL;
UPDATE game_rounds SET blacksheep_nickname = NULL, eliminated_nickname = NULL;

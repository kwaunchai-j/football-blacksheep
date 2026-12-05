-- 2026-09-13-player-reports.sql — ตาราง player_reports (design.md §2.8 · §4 ขั้น 4.5 · plan.md T-1001 · requirement.md F-12)
--
-- ผู้ใช้เคาะ 2026-09-13: รายงานเก็บเป็น log ให้คนดู ไม่ปิดบัญชีอัตโนมัติ · ปิดบัญชีด้วยมือผ่าน users.is_active
-- reporter/reported เป็น NULL ได้เพราะ guest ไม่มีแถวใน users — เก็บ pid ควบไว้เพื่ออ้างอิงภายในเกมนั้น
-- แต่ pid ของ guest หมดความหมายเมื่อ session จบ → รายงาน guest ได้แต่บันทึก ลงโทษไม่ได้ (design.md R-13)
-- FK เติมด้วย DO block เพราะ db:init DROP users CASCADE ทุกครั้ง (เหตุผลเดียวกับ 2026-09-12-membership-rules.sql)
CREATE TABLE IF NOT EXISTS player_reports (
  id                BIGSERIAL PRIMARY KEY,
  reporter_user_id  BIGINT,
  reporter_pid      TEXT,
  reported_user_id  BIGINT,
  reported_pid      TEXT,
  -- ชื่อที่แสดงตอนนั้น เก็บเป็นสำเนาเพราะ public_name เปลี่ยนได้ และ guest ไม่มีแถวให้ JOIN
  reported_name     TEXT NOT NULL,
  room_code         TEXT,
  -- ข้อความที่ถูกรายงาน เก็บ "ค่าดิบก่อนเซ็นเซอร์" เพื่อให้คนตรวจเห็นของจริง (MD-3) — ห้ามส่งกลับไปให้ผู้เล่น
  context_text      TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  reviewed_at       TIMESTAMPTZ,
  reviewed_note     TEXT,
  -- ต้องระบุอย่างน้อยหนึ่งฝั่งว่ารายงานใคร ไม่งั้นแถวนี้ไร้ประโยชน์
  CONSTRAINT player_reports_target_check CHECK (reported_user_id IS NOT NULL OR reported_pid IS NOT NULL)
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'player_reports_reporter_user_id_fkey') THEN
    ALTER TABLE player_reports ADD CONSTRAINT player_reports_reporter_user_id_fkey
      FOREIGN KEY (reporter_user_id) REFERENCES users(id) ON DELETE SET NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'player_reports_reported_user_id_fkey') THEN
    ALTER TABLE player_reports ADD CONSTRAINT player_reports_reported_user_id_fkey
      FOREIGN KEY (reported_user_id) REFERENCES users(id) ON DELETE SET NULL;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS player_reports_pending_idx
  ON player_reports (created_at DESC) WHERE reviewed_at IS NULL;
-- ใช้ตอบคำถาม "คนนี้ถูกรายงานมากี่ครั้งแล้ว" ซึ่งเป็นข้อมูลที่คนตัดสินต้องเห็น (MD-8)
CREATE INDEX IF NOT EXISTS player_reports_reported_idx
  ON player_reports (reported_user_id, created_at DESC) WHERE reported_user_id IS NOT NULL;

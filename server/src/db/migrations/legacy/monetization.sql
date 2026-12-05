-- เกมแกะดำฟุตบอล: schema ส่วนสมาชิก + เหรียญ + เติมเงิน + โฆษณา
-- ไฟล์นี้ "ไม่" drop ตารางเกมเดิม (entities/players/games) — รันต่อจาก schema.sql ได้เลย
--
-- ข้อยกเว้น: ตาราง users (+ ทุกตารางที่ผูก FK กัน) DROP ทิ้งแล้วสร้างใหม่ทุกครั้ง เหมือน schema.sql
-- เพราะระบบสมาชิกเพิ่งเปลี่ยนจาก email/password มาเป็น Google OAuth ล้วน (google_id NOT NULL) —
-- ยังไม่เคย deploy จริง จึงไม่มี user จริงต้อง migrate ข้อมูลเก่าให้ (รันซ้ำได้ แต่ "เสียข้อมูลสมาชิก/เหรียญเดิมทุกครั้ง")

DROP TABLE IF EXISTS ad_reward_tickets CASCADE;
DROP TABLE IF EXISTS payments CASCADE;
DROP TABLE IF EXISTS coin_transactions CASCADE;
DROP TABLE IF EXISTS users CASCADE;

-- ผู้ใช้ที่สมัครสมาชิกผ่าน Google OAuth (คนละอย่างกับตาราง players ที่เก็บสถิติรายชื่อเล่น)
-- ระบบสมาชิกใช้ Google ล้วน ไม่มี email/password ของตัวเอง — google_id คือ identity เดียวที่ยืนยันตัวตน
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
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ตารางที่เหลือด้านล่างยังเป็น CREATE TABLE IF NOT EXISTS ตามเดิม (รันซ้ำได้ ไม่เสียข้อมูล)
-- เพราะถูก DROP CASCADE ไปพร้อม users ด้านบนอยู่แล้วถ้า users ถูกสร้างใหม่ในรอบนี้

-- สมุดบัญชีเหรียญ: ทุกการเปลี่ยนแปลงยอดต้องมีบรรทัดที่นี่เสมอ ห้ามแก้ coin_balance ตรงๆ
-- amount เป็นบวก = ได้เหรียญ, เป็นลบ = ใช้เหรียญ
CREATE TABLE IF NOT EXISTS coin_transactions (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount INT NOT NULL CHECK (amount <> 0),
  balance_after INT NOT NULL CHECK (balance_after >= 0),
  -- 'room_create' / 'refund' เลิกใช้เมื่อ 2026-09-12 (สร้างห้องฟรี ไม่มีอะไรให้คืน) แต่ห้ามถอดออกจาก CHECK:
  -- แถวเก่าในฐาน dev ยังมีค่านี้อยู่ และการถอดค่าที่มีแถวใช้อยู่ทำให้ ALTER ล้ม — ปล่อยเป็นค่าที่ไม่มีใครเขียนใหม่
  reason TEXT NOT NULL CHECK (reason IN
    ('signup_bonus', 'topup', 'ad_reward', 'room_create', 'refund', 'admin_adjust')),
  -- ตัวอ้างอิงฝั่งต้นทาง: payment id / ตั๋วโฆษณา / โค้ดห้อง — ใช้กันบันทึกซ้ำด้วย
  reference TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- idempotency: เหตุการณ์เดียวกัน (เช่น webhook ยิงซ้ำ) จะเพิ่มเหรียญได้ครั้งเดียว
CREATE UNIQUE INDEX IF NOT EXISTS coin_transactions_reason_reference_idx
  ON coin_transactions (reason, reference) WHERE reference IS NOT NULL;
CREATE INDEX IF NOT EXISTS coin_transactions_user_created_idx
  ON coin_transactions (user_id, created_at DESC);

-- รายการเติมเงินผ่าน payment gateway (ปัจจุบันรองรับ Omise)
CREATE TABLE IF NOT EXISTS payments (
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

CREATE INDEX IF NOT EXISTS payments_user_created_idx ON payments (user_id, created_at DESC);

-- ตั๋วดูโฆษณาแลกเหรียญ: ออกตั๋วก่อนดู -> ผู้ใช้ดูจบ -> ขึ้นเงินด้วยตั๋วใบนั้นได้ครั้งเดียว
-- ถ้าไม่มีตั๋ว ใครก็ยิง API ขอเหรียญรัวๆ ได้โดยไม่ต้องดูโฆษณาจริง
CREATE TABLE IF NOT EXISTS ad_reward_tickets (
  id BIGSERIAL PRIMARY KEY,
  ticket TEXT NOT NULL UNIQUE,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,  -- 'gam' (Google Ad Manager) | 'mock' (โหมดทดสอบ) | 'adsense' (รับได้ถ้าเปิดกลับ — ไม่มี CHECK จึงไม่ต้อง migration) · ทั้งเส้นปิดด้วย ADS_REWARDED_ENABLED ตั้งแต่ 2026-09-12
  coins INT NOT NULL CHECK (coins > 0),
  status TEXT NOT NULL DEFAULT 'issued' CHECK (status IN ('issued', 'rewarded', 'rejected')),
  issued_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  rewarded_at TIMESTAMPTZ,
  ip TEXT,
  user_agent TEXT
);

-- ใช้เช็คโควตารายวันและ cooldown ต่อบัญชี
CREATE INDEX IF NOT EXISTS ad_reward_tickets_user_rewarded_idx
  ON ad_reward_tickets (user_id, rewarded_at DESC) WHERE status = 'rewarded';

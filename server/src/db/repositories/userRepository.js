const { query } = require('../pool');
const { ConflictError } = require('../../shared/errors');

// คอลัมน์ที่ปลอดภัยจะส่งออกไปนอก server ได้ — ห้ามมี google_id / apple_id / guest_device_hash ติดไปเด็ดขาด (ผูกกับบัญชีจริงของผู้ใช้)
// แทนที่จะดึงตัว id ออกมา ดึงแค่ "มีหรือไม่มี" (has_google / has_apple) ไว้ให้บอก provider ใน toPublicUser เท่านั้น
// "PUBLIC" ที่นี่แปลว่า "ปลอดภัยพอที่จะออกจาก server ได้" ไม่ได้แปลว่า "เอาไปโชว์หน้าสาธารณะได้ทั้งก้อน"
// — `email` กับ `display_name` (ชื่อจริงจาก Google) อยู่ในนี้ด้วย และทั้งคู่ต้องไม่หลุดไปหน้าที่ guest เปิดดูได้
// ทุกเส้นทางจึงต้องกรองผ่าน `toPublicUser()` หรือ `publicAvatar()` ก่อนเสมอ ห้าม `res.json({ user })` ตรงๆ
// email / display_name เป็น NULL ได้ตั้งแต่ 0002_mobile_app (guest ไม่มี · Apple ให้ครั้งแรกครั้งเดียวและอาจซ่อน) — ผู้อ่านต้องรับ NULL
// account_kind: 'guest' | 'member' — **ด่านสิทธิ์ทุกด่านต้องอ่านจากคอลัมน์นี้ (ที่มาจากฐาน) ไม่ใช่จาก claim ใน token** (design.md MA-4)
const PUBLIC_COLUMNS = `id, email, display_name, public_name, public_name_set_at, coin_balance, token_version, is_active, created_at,
  avatar_kind, avatar_ref, equipped_frame_code, account_kind,
  deletion_due_at, (deletion_due_at <= now()) AS deletion_due,
  (google_id IS NOT NULL) AS has_google, (apple_id IS NOT NULL) AS has_apple`;

async function findByGoogleId(googleId) {
  const { rows } = await query(`SELECT ${PUBLIC_COLUMNS}, merged_into_user_id FROM users WHERE google_id = $1`, [googleId]);
  return rows[0] || null;
}

// อ้างด้วย apple_id (= claim `sub` ของ identity token) เท่านั้น — ห้ามหาด้วยอีเมลเด็ดขาด (design.md MA-9)
async function findByAppleId(appleId) {
  const { rows } = await query(`SELECT ${PUBLIC_COLUMNS}, merged_into_user_id FROM users WHERE apple_id = $1`, [appleId]);
  return rows[0] || null;
}

// บัญชี guest อ้างด้วย sha256 ของ device secret เท่านั้น (design.md GA-2) — ผู้เรียกส่งค่าที่ hash แล้ว ห้ามส่งค่าดิบมาถึงชั้นนี้
async function findByGuestDeviceHash(hash) {
  const { rows } = await query(`SELECT ${PUBLIC_COLUMNS}, merged_into_user_id FROM users WHERE guest_device_hash = $1`, [hash]);
  return rows[0] || null;
}

// แถว guest ใหม่: ไม่มี google_id/apple_id/email/display_name · ชื่อ = guest<เลขจาก SEQUENCE> (PN-10) · public_name_set_at = NULL (GA-1)
async function createGuest(hash) {
  const { rows } = await query(
    `INSERT INTO users (account_kind, guest_device_hash, public_name)
     VALUES ('guest', $1, 'guest' || nextval('guest_name_seq'))
     RETURNING ${PUBLIC_COLUMNS}`,
    [hash]
  );
  return rows[0];
}

// public_name ตั้งจาก id ที่เพิ่งได้มา จึงไม่มีทางซ้ำและไม่ต้องวนสุ่มใหม่ให้ชนกันเอง
// ห้ามหยิบมาจาก displayName เด็ดขาด — นั่นคือชื่อ-นามสกุลจริงจาก Google และตารางคะแนนเป็นหน้าสาธารณะ
// ไม่รับและไม่เก็บรูปจาก Google (design.md AV-2) — avatar_kind เริ่มที่ 'letter' ตาม DEFAULT ของคอลัมน์
// email / displayName เป็น null ได้ (Google ไม่ส่งมา) — account_kind เป็น 'member' ตาม DEFAULT ของคอลัมน์
async function createWithGoogle({ googleId, email, displayName }) {
  const { rows } = await query(
    `INSERT INTO users (google_id, email, display_name, public_name)
     VALUES ($1, $2, $3, 'ผู้เล่น' || nextval(pg_get_serial_sequence('users', 'id')))
     RETURNING ${PUBLIC_COLUMNS}`,
    [googleId, email ?? null, displayName ?? null]
  );
  return rows[0];
}

// สมาชิกที่เข้าด้วย Apple — email มีแค่ตอนแรกและอาจเป็น relay · fullName ที่เก็บใน display_name ห้ามแสดงที่ไหน (F-2)
async function createWithApple({ appleId, email, displayName }) {
  const { rows } = await query(
    `INSERT INTO users (apple_id, email, display_name, public_name)
     VALUES ($1, $2, $3, 'ผู้เล่น' || nextval(pg_get_serial_sequence('users', 'id')))
     RETURNING ${PUBLIC_COLUMNS}`,
    [appleId, email ?? null, displayName ?? null]
  );
  return rows[0];
}

// client = ทรานแซกชันของผู้เรียก (ไม่ส่ง = ใช้ pool) — ใช้ตอนต้องอ่านแถวที่เพิ่งแก้ในทรานแซกชันเดียวกัน (GA-5 · GA-6)
async function findById(id, client = { query }) {
  // merged_into_user_id: requireAuth ใช้แยก "บัญชีถูกปิด" ออกจาก "guest ที่ถูกรวม" โดยไม่คิวรีเพิ่ม (design.md MA-18)
  const { rows } = await client.query(`SELECT ${PUBLIC_COLUMNS}, merged_into_user_id FROM users WHERE id = $1`, [id]);
  return rows[0] || null;
}

// ===== การอัปเกรด/รวมบัญชี guest (design.md GA-5 · GA-6 · plan.md T-1403 · T-1404) — รับ client ของทรานแซกชันเท่านั้น =====
// การเพิ่ม token_version / ตั้ง is_active=false ไม่อยู่ที่นี่ (auth/sessionRevocation.js ที่เดียว · MA-16)

// บัญชีที่แถวนี้ถูกรวมเข้า (GA-14 · อ่านด้วย PK ไม่ต้องล็อก — ตั้งครั้งเดียวไม่เปลี่ยน) · null = ไม่เคยถูกรวม หรือไม่มีแถว
async function findMergedInto(id, client = { query }) {
  const { rows } = await client.query('SELECT merged_into_user_id FROM users WHERE id = $1', [id]);
  return rows[0]?.merged_into_user_id ?? null;
}

// บัญชีปัจจุบันของแถว X = COALESCE(X.merged_into_user_id, X.id) ตามหนึ่งชั้นเท่านั้น (GA-14) — ใช้กับการปิด/เปิดบัญชีจากหน้ารายงาน (MD-14)
// คืน { id, requestedId, chainTooDeep } หรือ null ถ้าไม่มีแถว X · ปลายทางที่ถูกรวมต่ออีกชั้น (ข้อมูลผิด) ไม่ตามต่อ — chainTooDeep=true ให้ผู้เรียก log
async function findCurrentAccount(requestedId) {
  const { rows } = await query(
    `SELECT u.id, u.merged_into_user_id, t.merged_into_user_id AS target_merged
       FROM users u LEFT JOIN users t ON t.id = u.merged_into_user_id
      WHERE u.id = $1`,
    [requestedId]
  );
  if (!rows[0]) return null;
  return {
    id: rows[0].merged_into_user_id ?? rows[0].id,
    requestedId: rows[0].id,
    chainTooDeep: rows[0].merged_into_user_id !== null && rows[0].target_merged !== null,
  };
}

// ล็อกแถว (FOR UPDATE) แล้วอ่านสถานะที่ใช้ตัดสินว่ารวม/อัปเกรดได้ไหม — ผู้เรียกต้องล็อกทีละแถวตามลำดับ id น้อยไปมาก (GA-6 กัน deadlock)
async function lockForMerge(client, id) {
  const { rows } = await client.query(
    `SELECT ${PUBLIC_COLUMNS}, merged_into_user_id FROM users WHERE id = $1 FOR UPDATE`,
    [id]
  );
  return rows[0] || null;
}

// GA-5: แถว guest เดิม → member ในคำสั่งเดียว (CHECK users_identity_check ต้องการ identity + guest_device_hash NULL พร้อมกัน)
// ฝั่ง provider ที่ไม่ใช้ส่ง null · เงื่อนไข account_kind='guest' ที่นี่เป็นด่านสุดท้ายกันแปลงแถวสมาชิก
// ชน UNIQUE ของ google_id/apple_id (23505) = มีคนสร้างสมาชิกด้วย identity นี้ไปก่อน — ผู้เรียกจับแล้วเปลี่ยนเป็นเส้นรวมบัญชี
async function convertGuestToMember(client, id, { googleId = null, appleId = null, email = null, displayName = null }) {
  const { rowCount } = await client.query(
    `UPDATE users
        SET google_id = $2, apple_id = $3, email = $4, display_name = $5,
            account_kind = 'member', guest_device_hash = NULL, updated_at = now()
      WHERE id = $1 AND account_kind = 'guest' AND is_active AND merged_into_user_id IS NULL`,
    [id, googleId, appleId, email ?? null, displayName ?? null]
  );
  return rowCount === 1;
}

// GA-6 (2026-12-22): ย้ายกรอบของ guest ไปสมาชิก — คง source / season_id / acquired_at เดิม · สมาชิกมีกรอบนั้นอยู่แล้ว = แถวสมาชิกคงเดิม แถวของ guest ทิ้ง
// ไม่แตะ users.equipped_frame_code ของทั้งสองบัญชี (สมาชิกเลือกใส่เองผ่าน PUT /api/profile/frame) · คืนจำนวนที่ย้ายได้จริง / ที่ทิ้ง
async function moveFramesToMember(client, guestId, memberId) {
  const moved = await client.query(
    `INSERT INTO user_frames (user_id, frame_code, source, season_id, acquired_at)
       SELECT $2, frame_code, source, season_id, acquired_at FROM user_frames WHERE user_id = $1
       ON CONFLICT (user_id, frame_code) DO NOTHING`,
    [guestId, memberId]
  );
  const removed = await client.query('DELETE FROM user_frames WHERE user_id = $1', [guestId]);
  return { moved: moved.rowCount, dropped: removed.rowCount - moved.rowCount };
}

// GA-6: ร่องรอยการรวมบนแถว guest — is_active=false และ token_version ทำที่ tx.revoke(guestId, { deactivate: true }) (ห้ามทำที่นี่)
async function markGuestMerged(client, guestId, memberId) {
  const { rowCount } = await client.query(
    `UPDATE users SET merged_into_user_id = $2, guest_device_hash = NULL, updated_at = now()
      WHERE id = $1 AND account_kind = 'guest' AND merged_into_user_id IS NULL`,
    [guestId, memberId]
  );
  return rowCount === 1;
}

// GA-6: ย้ายของใน user_items ของ guest ไปสมาชิก — ชิ้นที่สมาชิกมีอยู่แล้วทิ้ง ไม่คืนเหรียญ (UQ-12) แล้วลบแถวของ guest
// คืนจำนวนชิ้นที่ย้ายได้จริง / ที่ทิ้ง
async function moveItemsToMember(client, guestId, memberId) {
  const moved = await client.query(
    `INSERT INTO user_items (user_id, item_code, qty, updated_at)
       SELECT $2, item_code, qty, now() FROM user_items WHERE user_id = $1
       ON CONFLICT (user_id, item_code) DO NOTHING`,
    [guestId, memberId]
  );
  const removed = await client.query('DELETE FROM user_items WHERE user_id = $1', [guestId]);
  return { moved: moved.rowCount, dropped: removed.rowCount - moved.rowCount };
}

// เปลี่ยนรูปโปรไฟล์ — 'letter' (ref null) หรือ 'preset' (ref = อีโมจิในลิสต์) · CHECK users_avatar_kind_check คุมค่าที่ระดับฐาน
async function setAvatar(id, { kind, ref }) {
  const { rows } = await query(
    `UPDATE users SET avatar_kind = $2, avatar_ref = $3, updated_at = now()
      WHERE id = $1
      RETURNING ${PUBLIC_COLUMNS}`,
    [id, kind, ref]
  );
  return rows[0] || null;
}

// ใส่/ถอดกรอบ — null = ไม่ใส่กรอบ · ผู้เรียกต้องเช็คก่อนว่าเป็นเจ้าของกรอบนั้นจริง
// (FK users_equipped_frame_fk การันตีแค่ว่ากรอบมีอยู่จริง ไม่ได้การันตีว่าเป็นของคนนี้)
async function setEquippedFrame(id, frameCode) {
  const { rows } = await query(
    `UPDATE users SET equipped_frame_code = $2, updated_at = now()
      WHERE id = $1
      RETURNING ${PUBLIC_COLUMNS}`,
    [id, frameCode]
  );
  return rows[0] || null;
}

// เปลี่ยนชื่อที่แสดงต่อสาธารณะ — ความไม่ซ้ำบังคับโดย unique index บน lower(public_name)
// จับ error 23505 ตรงนี้แทนที่จะ SELECT เช็คก่อน เพราะการเช็คก่อนแล้วค่อยเขียนมีช่องว่างระหว่างสองคำสั่ง
// ที่คำขออีกอันชิงชื่อไปได้พอดี (check-then-act race) — ให้ฐานข้อมูลเป็นคนตัดสินคนแพ้เสมอ
// public_name_set_at = now() ในคำสั่งเดียวกัน (PN-9/IT-6): NULL → ตั้งครั้งแรก (ฟรี) · ไม่ NULL → เคยตั้งแล้ว (ครั้งถัดไปต้องใช้การ์ด)
// รับ client ของทรานแซกชันได้ เพื่อให้การกินการ์ดเปลี่ยนชื่อโรลแบ็กพร้อมกันเมื่อชื่อซ้ำ (IT-7)
async function setPublicName(id, publicName, client = { query }) {
  try {
    const { rows } = await client.query(
      `UPDATE users SET public_name = $2, public_name_set_at = now(), updated_at = now()
        WHERE id = $1
        RETURNING ${PUBLIC_COLUMNS}`,
      [id, publicName]
    );
    return rows[0] || null;
  } catch (err) {
    if (err.code === '23505') throw new ConflictError('ชื่อนี้มีคนใช้แล้ว กรุณาเลือกชื่ออื่น');
    throw err;
  }
}

// ชื่อ guest = 'guest' || nextval('guest_name_seq') (design.md §2.6 · PN-10) — ไม่ซ้ำแม้รีสตาร์ทหรือรันหลายอินสแตนซ์
// guest ไม่มีแถวใน users จึงไม่มี unique index ไหนกันชื่อซ้ำให้ได้ ต้องพึ่ง SEQUENCE ของฐานข้อมูล
async function nextGuestName() {
  const { rows } = await query("SELECT 'guest' || nextval('guest_name_seq') AS name");
  return rows[0].name;
}

// การเพิ่ม token_version และการตั้ง is_active = false ไม่อยู่ที่นี่ — อยู่ที่ auth/sessionRevocation.js ที่เดียว
// เพราะต้องตัด socket ที่เชื่อมอยู่หลัง COMMIT ด้วย (design.md MA-16 · plan.md T-1407) ห้ามเขียนซ้ำที่นี่

module.exports = {
  findByGoogleId,
  findByAppleId,
  findByGuestDeviceHash,
  createGuest,
  createWithGoogle,
  createWithApple,
  findById,
  lockForMerge,
  convertGuestToMember,
  markGuestMerged,
  moveItemsToMember,
  moveFramesToMember,
  findMergedInto,
  findCurrentAccount,
  setAvatar,
  setEquippedFrame,
  setPublicName,
  nextGuestName,
};

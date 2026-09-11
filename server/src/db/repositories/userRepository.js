const { query } = require('../pool');
const { ConflictError } = require('../../shared/errors');

// คอลัมน์ที่ปลอดภัยจะส่งออกไปนอก server ได้ — ห้ามมี google_id ติดไปเด็ดขาด (ผูกกับบัญชี Google จริงของผู้ใช้)
// "PUBLIC" ที่นี่แปลว่า "ปลอดภัยพอที่จะออกจาก server ได้" ไม่ได้แปลว่า "เอาไปโชว์หน้าสาธารณะได้ทั้งก้อน"
// — `email` กับ `display_name` (ชื่อจริงจาก Google) อยู่ในนี้ด้วย และทั้งคู่ต้องไม่หลุดไปหน้าที่ guest เปิดดูได้
// ทุกเส้นทางจึงต้องกรองผ่าน `toPublicUser()` หรือ `publicAvatar()` ก่อนเสมอ ห้าม `res.json({ user })` ตรงๆ
const PUBLIC_COLUMNS = `id, email, display_name, public_name, coin_balance, token_version, is_active, created_at,
  avatar_kind, avatar_ref, google_picture, equipped_frame_code`;

async function findByGoogleId(googleId) {
  const { rows } = await query(`SELECT ${PUBLIC_COLUMNS} FROM users WHERE google_id = $1`, [googleId]);
  return rows[0] || null;
}

// public_name ตั้งจาก id ที่เพิ่งได้มา จึงไม่มีทางซ้ำและไม่ต้องวนสุ่มใหม่ให้ชนกันเอง
// ห้ามหยิบมาจาก displayName เด็ดขาด — นั่นคือชื่อ-นามสกุลจริงจาก Google และตารางคะแนนเป็นหน้าสาธารณะ
async function createWithGoogle({ googleId, email, displayName, picture }) {
  const { rows } = await query(
    `INSERT INTO users (google_id, email, display_name, avatar_kind, google_picture, public_name)
     VALUES ($1, $2, $3, 'google', $4, 'ผู้เล่น' || nextval(pg_get_serial_sequence('users', 'id')))
     RETURNING ${PUBLIC_COLUMNS}`,
    [googleId, email, displayName, picture || null]
  );
  return rows[0];
}

async function findById(id) {
  const { rows } = await query(`SELECT ${PUBLIC_COLUMNS} FROM users WHERE id = $1`, [id]);
  return rows[0] || null;
}

// รูปโปรไฟล์ Google ของผู้ใช้เปลี่ยนได้ตลอดเวลาและ URL ก็หมดอายุเองด้วย จึงเก็บทับทุกครั้งที่ล็อกอิน
// แทนที่จะเก็บครั้งเดียวตอนสมัคร — นี่คือทางที่บัญชีเก่า (สมัครก่อนมีฟีเจอร์นี้) ได้รูปของตัวเอง
// โดยไม่ต้องมี migration ย้อนหลัง
//
// เขียนทับ **โดยไม่สนว่าตอนนี้ผู้ใช้ใช้รูปแบบไหนอยู่** เพราะ google_picture เป็นคอลัมน์ของ Google
// ล้วนๆ ไม่ใช่ "รูปที่กำลังแสดง" — คนที่ใช้ preset อยู่ก็ยังต้องได้ URL ล่าสุดเก็บไว้ ไม่งั้นพอสลับ
// กลับมาที่ "รูป Google" จะไม่มีอะไรให้แสดง (QA #17)
async function refreshGooglePicture(id, picture) {
  if (!picture) return null;
  const { rows } = await query(
    `UPDATE users SET google_picture = $2, updated_at = now()
      WHERE id = $1 AND google_picture IS DISTINCT FROM $2
      RETURNING google_picture`,
    [id, picture]
  );
  return rows[0]?.google_picture ?? null;
}

// เปลี่ยนรูปโปรไฟล์ — 'google' = กลับไปใช้ google_picture ที่เก็บไว้, 'preset' = ใช้ค่าใน avatar_ref
// ห้ามแตะ google_picture ที่นี่เด็ดขาด: การเลือก preset ไม่ใช่การลบรูป Google ทิ้ง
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
async function setPublicName(id, publicName) {
  try {
    const { rows } = await query(
      `UPDATE users SET public_name = $2, updated_at = now()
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

// เตะ JWT เก่าทุกใบของบัญชีนี้ (ใช้ตอนกด "ออกจากระบบทุกเครื่อง")
async function bumpTokenVersion(id) {
  const { rows } = await query(
    'UPDATE users SET token_version = token_version + 1, updated_at = now() WHERE id = $1 RETURNING token_version',
    [id]
  );
  return rows[0]?.token_version ?? null;
}

module.exports = {
  findByGoogleId,
  createWithGoogle,
  findById,
  refreshGooglePicture,
  setAvatar,
  setEquippedFrame,
  setPublicName,
  bumpTokenVersion,
};

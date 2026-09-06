const { query } = require('../pool');

// คอลัมน์ที่ปลอดภัยจะส่งออกไปนอก server ได้ — ห้ามมี google_id ติดไปเด็ดขาด (ผูกกับบัญชี Google จริงของผู้ใช้)
const PUBLIC_COLUMNS = 'id, email, display_name, coin_balance, token_version, is_active, created_at';

async function findByGoogleId(googleId) {
  const { rows } = await query(`SELECT ${PUBLIC_COLUMNS} FROM users WHERE google_id = $1`, [googleId]);
  return rows[0] || null;
}

async function createWithGoogle({ googleId, email, displayName }) {
  const { rows } = await query(
    `INSERT INTO users (google_id, email, display_name)
     VALUES ($1, $2, $3)
     RETURNING ${PUBLIC_COLUMNS}`,
    [googleId, email, displayName]
  );
  return rows[0];
}

async function findById(id) {
  const { rows } = await query(`SELECT ${PUBLIC_COLUMNS} FROM users WHERE id = $1`, [id]);
  return rows[0] || null;
}

// เตะ JWT เก่าทุกใบของบัญชีนี้ (ใช้ตอนกด "ออกจากระบบทุกเครื่อง")
async function bumpTokenVersion(id) {
  const { rows } = await query(
    'UPDATE users SET token_version = token_version + 1, updated_at = now() WHERE id = $1 RETURNING token_version',
    [id]
  );
  return rows[0]?.token_version ?? null;
}

module.exports = { findByGoogleId, createWithGoogle, findById, bumpTokenVersion };

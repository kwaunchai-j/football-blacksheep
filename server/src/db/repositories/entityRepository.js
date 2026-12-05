const { query } = require('../pool');

// หมายเหตุ: repository คืนค่าเป็น row ตามชื่อคอลัมน์จริง (snake_case)
// ชั้นบนเป็นคนแปลงให้เป็นรูปแบบที่ client ใช้ (ดู realtime/payloads.js)

async function findAll() {
  const { rows } = await query(
    `SELECT id, entity_type, name_en, name_th, category, difficulty, is_active
     FROM entities ORDER BY id DESC`
  );
  return rows;
}

// สุ่ม entity มา count ตัวสำหรับโหมด whoami (ไม่ต้อง join entity_pairs เพราะแค่ต้องการ "ตัวตน" เดี่ยวๆ ให้แต่ละคน)
// difficulty = null → ทุกชั้น (ระดับมาตรฐาน) · 'ยาก' → โหมด hard (game/hardMode.js)
async function findRandomMany(count, difficulty = null) {
  const { rows } = await query(
    `SELECT id, entity_type, name_en, name_th, category, difficulty
     FROM entities WHERE is_active AND ($2::text IS NULL OR difficulty = $2) ORDER BY random() LIMIT $1`,
    [count, difficulty]
  );
  return rows;
}

async function countByDifficulty(difficulty) {
  const { rows } = await query('SELECT count(*)::int AS n FROM entities WHERE is_active AND difficulty = $1', [difficulty]);
  return rows[0].n;
}

async function countAll() {
  const { rows } = await query('SELECT COUNT(*)::int AS count FROM entities');
  return rows[0].count;
}

async function insert({ entityType, nameEn, nameTh, category, difficulty }) {
  const { rows } = await query(
    `INSERT INTO entities (entity_type, name_en, name_th, category, difficulty)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, entity_type, name_en, name_th, category, difficulty, is_active`,
    [entityType, nameEn, nameTh, category, difficulty]
  );
  return rows[0];
}

async function remove(id) {
  await query('DELETE FROM entities WHERE id = $1', [id]);
}

module.exports = {
  countByDifficulty, findAll, findRandomMany, countAll, insert, remove };

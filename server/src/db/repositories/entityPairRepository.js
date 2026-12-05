const { query } = require('../pool');

async function findAll() {
  const { rows } = await query(
    `SELECT ep.id, ep.is_active,
       a.id AS entity_a_id, a.name_th AS entity_a_name_th, a.name_en AS entity_a_name_en,
       b.id AS entity_b_id, b.name_th AS entity_b_name_th, b.name_en AS entity_b_name_en,
       a.entity_type, a.category
     FROM entity_pairs ep
     JOIN entities a ON a.id = ep.entity_a_id
     JOIN entities b ON b.id = ep.entity_b_id
     ORDER BY ep.id DESC`
  );
  return rows;
}

// สุ่มคู่คำมา 1 คู่สำหรับโหมดแกะดำ พร้อมสุ่มสลับว่าฝั่งไหนเป็นคำของคนหมู่มาก/แกะดำ
// difficulty = null → ทุกชั้น (ระดับมาตรฐาน — ของที่เล่นฟรีอยู่วันนี้ ห้ามล็อก) · 'ยาก' → คู่ที่มีฝั่งใดฝั่งหนึ่งเป็นชั้นยาก (โหมด hard)
async function findRandomPair(difficulty = null) {
  const { rows } = await query(
    `SELECT ep.id, a.category, a.name_th AS a_name, b.name_th AS b_name
     FROM entity_pairs ep
     JOIN entities a ON a.id = ep.entity_a_id
     JOIN entities b ON b.id = ep.entity_b_id
     WHERE ep.is_active AND a.is_active AND b.is_active
       AND ($1::text IS NULL OR a.difficulty = $1 OR b.difficulty = $1)
     ORDER BY random() LIMIT 1`,
    [difficulty]
  );
  const row = rows[0];
  if (!row) return null;
  const swap = Math.random() < 0.5;
  return {
    id: row.id,
    category: row.category,
    majorityWord: swap ? row.b_name : row.a_name,
    blacksheepWord: swap ? row.a_name : row.b_name,
  };
}

async function insert({ entityAId, entityBId }) {
  const [lowId, highId] = [entityAId, entityBId].sort((x, y) => x - y);
  const { rows } = await query(
    `INSERT INTO entity_pairs (entity_a_id, entity_b_id)
     VALUES ($1, $2)
     RETURNING id, entity_a_id, entity_b_id, is_active`,
    [lowId, highId]
  );
  return rows[0];
}

async function remove(id) {
  await query('DELETE FROM entity_pairs WHERE id = $1', [id]);
}

// จำนวนคู่ที่ใช้ได้ในชั้นความยากที่ระบุ — ใช้เช็คก่อนหักเหรียญโหมด hard (game/hardMode.js)
async function countByDifficulty(difficulty) {
  const { rows } = await query(
    `SELECT count(*)::int AS n FROM entity_pairs ep
       JOIN entities a ON a.id = ep.entity_a_id
       JOIN entities b ON b.id = ep.entity_b_id
      WHERE ep.is_active AND a.is_active AND b.is_active AND (a.difficulty = $1 OR b.difficulty = $1)`,
    [difficulty]
  );
  return rows[0].n;
}

module.exports = {
  countByDifficulty, findAll, findRandomPair, insert, remove };

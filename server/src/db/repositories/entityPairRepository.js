const { query, withTransaction } = require('../pool');
const { filterBuilder } = require('../like');
const { ConflictError, ValidationError } = require('../../shared/errors');
const { readDifficulty, pairDifficulty } = require('../entityDifficulty');

/** @param {{ q?: string, entityType?: string, category?: string, active?: boolean, entityId?: number }} [filters] */
function listFilter({ q, entityType, category, active, entityId } = {}) {
  const f = filterBuilder();
  f.search(q, ['a.name_th', 'a.name_en', 'b.name_th', 'b.name_en', 'a.category']);
  if (entityType) f.add(entityType, 'a.entity_type = $?');
  if (category) f.add(category, 'a.category = $?');
  if (active !== undefined) f.add(active, 'ep.is_active = $?');
  if (entityId !== undefined) f.add(entityId, '(ep.entity_a_id = $? OR ep.entity_b_id = $?)');
  return f;
}

const FROM = `FROM entity_pairs ep
  JOIN entities a ON a.id = ep.entity_a_id
  JOIN entities b ON b.id = ep.entity_b_id`;

// has_rounds = คู่นี้ถูกนำไปเล่นแล้ว (game_rounds อ้างอยู่) → ลบ/เปลี่ยนตัวคู่ไม่ได้ ปิดใช้งานได้อย่างเดียว
// ไม่ส่ง limit = ได้ทั้งหมด
async function findAll({ limit = null, offset = 0, ...filters } = {}) {
  const f = listFilter(filters);
  const { rows } = await query(
    `SELECT ep.id, ep.is_active,
       a.id AS entity_a_id, a.name_th AS entity_a_name_th, a.name_en AS entity_a_name_en,
       a.is_active AS entity_a_is_active, ${readDifficulty('a.difficulty')} AS entity_a_difficulty,
       b.id AS entity_b_id, b.name_th AS entity_b_name_th, b.name_en AS entity_b_name_en,
       b.is_active AS entity_b_is_active, ${readDifficulty('b.difficulty')} AS entity_b_difficulty,
       a.entity_type, a.category,
       EXISTS (SELECT 1 FROM game_rounds g WHERE g.entity_pair_id = ep.id) AS has_rounds
     ${FROM} ${f.clause()} ORDER BY ep.id DESC ${f.page({ limit, offset })}`,
    f.params
  );
  return rows;
}

async function count(filters = {}) {
  const f = listFilter(filters);
  const { rows } = await query(`SELECT count(*)::int AS n ${FROM} ${f.clause()}`, f.params);
  return rows[0].n;
}

// สุ่มคู่คำมา 1 คู่สำหรับโหมดแกะดำ พร้อมสุ่มสลับว่าฝั่งไหนเป็นคำของคนหมู่มาก/แกะดำ
// difficulty = null → ทุกชั้น (ระดับมาตรฐาน — ของที่เล่นฟรีอยู่วันนี้ ห้ามล็อก) · 'ยาก' → คู่ที่มีฝั่งใดฝั่งหนึ่งเป็นชั้นยาก (โหมด hard) รวมฝั่งที่ฐานเก็บเป็น 'กลาง' · 'ง่าย' → คู่ที่ทั้งสองฝั่งง่าย (§2.16 ระดับของคู่)
async function findRandomPair(difficulty = null) {
  const { rows } = await query(
    `SELECT ep.id, a.category, a.name_th AS a_name, b.name_th AS b_name
     FROM entity_pairs ep
     JOIN entities a ON a.id = ep.entity_a_id
     JOIN entities b ON b.id = ep.entity_b_id
     WHERE ep.is_active AND a.is_active AND b.is_active
       AND ($1::text IS NULL OR ${pairDifficulty('a.difficulty', 'b.difficulty')} = $1)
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

const LOCK = "SELECT pg_advisory_xact_lock(hashtext('admin:entity_pairs'))";

async function assertEntitiesExist(client, ids) {
  const { rows } = await client.query('SELECT id FROM entities WHERE id = ANY($1::int[])', [ids]);
  if (rows.length !== new Set(ids).size) throw new ValidationError('ไม่พบ entity ที่เลือก (อาจถูกลบไปแล้ว)');
}

// คู่เดียวกันสลับข้างก็ซ้ำ (แถวเก่าอาจเก็บสลับข้าง) — ตรวจทั้งสองทิศ
async function assertNoDuplicate(client, lowId, highId, exceptId = null) {
  const { rows } = await client.query(
    `SELECT id FROM entity_pairs
      WHERE ((entity_a_id = $1 AND entity_b_id = $2) OR (entity_a_id = $2 AND entity_b_id = $1)) AND ($3::int IS NULL OR id <> $3)
      LIMIT 1`,
    [lowId, highId, exceptId]
  );
  if (rows[0]) throw new ConflictError(`คู่นี้มีอยู่แล้ว (#${rows[0].id})`);
}

async function insert({ entityAId, entityBId }) {
  const [lowId, highId] = [entityAId, entityBId].sort((x, y) => x - y);
  return withTransaction(async (client) => {
    await client.query(LOCK);
    await assertEntitiesExist(client, [lowId, highId]);
    await assertNoDuplicate(client, lowId, highId);
    const { rows } = await client.query(
      `INSERT INTO entity_pairs (entity_a_id, entity_b_id)
       VALUES ($1, $2)
       RETURNING id, entity_a_id, entity_b_id, is_active`,
      [lowId, highId]
    );
    return rows[0];
  });
}

// แก้ไขคู่: เปลี่ยนตัวคู่ (entityAId + entityBId ส่งพร้อมกัน) และ/หรือเปิด-ปิด (isActive) · คู่ที่ถูกนำไปเล่นแล้วเปลี่ยนตัวคู่ไม่ได้
// (ประวัติเกมอ้างอยู่) · คืน null ถ้าไม่มี id นี้
/** @param {number} id @param {{ entityAId?: number, entityBId?: number, isActive?: boolean }} changes */
async function update(id, changes) {
  const { entityAId, entityBId, isActive } = changes;
  return withTransaction(async (client) => {
    await client.query(LOCK);
    const { rows: current } = await client.query('SELECT * FROM entity_pairs WHERE id = $1 FOR UPDATE', [id]);
    const pair = current[0];
    if (!pair) return null;
    let [lowId, highId] = [pair.entity_a_id, pair.entity_b_id];
    if (entityAId !== undefined) {
      [lowId, highId] = [entityAId, entityBId].sort((x, y) => x - y);
      const changed = lowId !== pair.entity_a_id || highId !== pair.entity_b_id;
      if (changed) {
        const used = await client.query('SELECT 1 FROM game_rounds WHERE entity_pair_id = $1 LIMIT 1', [id]);
        if (used.rowCount > 0) throw new ConflictError('คู่นี้ถูกนำไปเล่นแล้ว เปลี่ยนตัวคู่ไม่ได้ — ปิดใช้งานแล้วสร้างคู่ใหม่');
        await assertEntitiesExist(client, [lowId, highId]);
        await assertNoDuplicate(client, lowId, highId, id);
      }
    }
    const { rows } = await client.query(
      `UPDATE entity_pairs SET entity_a_id = $2, entity_b_id = $3, is_active = $4 WHERE id = $1
       RETURNING id, entity_a_id, entity_b_id, is_active`,
      [id, lowId, highId, isActive ?? pair.is_active]
    );
    return rows[0];
  });
}

// คืน false ถ้าไม่มี id นี้ · คู่ที่ถูกนำไปเล่นแล้ว (game_rounds อ้างอยู่) ลบไม่ได้ → 409 ให้ปิดใช้งานแทน
async function remove(id) {
  try {
    const { rowCount } = await query('DELETE FROM entity_pairs WHERE id = $1', [id]);
    return rowCount > 0;
  } catch (err) {
    if (err.code === '23503') throw new ConflictError('ลบไม่ได้: คู่นี้ถูกนำไปเล่นแล้ว — ปิดใช้งานแทน');
    throw err;
  }
}

// จำนวนคู่ที่ใช้ได้ในชั้นความยากที่ระบุ — ใช้เช็คก่อนหักเหรียญโหมด hard (game/hardMode.js)
async function countByDifficulty(difficulty) {
  const { rows } = await query(
    `SELECT count(*)::int AS n FROM entity_pairs ep
       JOIN entities a ON a.id = ep.entity_a_id
       JOIN entities b ON b.id = ep.entity_b_id
      WHERE ep.is_active AND a.is_active AND b.is_active AND ${pairDifficulty('a.difficulty', 'b.difficulty')} = $1`,
    [difficulty]
  );
  return rows[0].n;
}

module.exports = {
  countByDifficulty, findAll, count, findRandomPair, insert, update, remove };

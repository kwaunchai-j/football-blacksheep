const { query, withTransaction } = require('../pool');
const { filterBuilder } = require('../like');
const { ConflictError } = require('../../shared/errors');
const { readDifficulty } = require('../entityDifficulty');

// หมายเหตุ: repository คืนค่าเป็น row ตามชื่อคอลัมน์จริง (snake_case)
// ชั้นบนเป็นคนแปลงให้เป็นรูปแบบที่ client ใช้ (ดู realtime/payloads.js)

// difficulty ที่ส่งออกผ่าน readDifficulty เสมอ (§2.16 · R-26: ไม่มี response ใดของคลังคำที่มี 'กลาง')
const COLUMNS = `e.id, e.entity_type, e.name_en, e.name_th, e.category, ${readDifficulty('e.difficulty')} AS difficulty, e.is_active`;
const RETURNING = `id, entity_type, name_en, name_th, category, ${readDifficulty('difficulty')} AS difficulty, is_active`;

/** @param {{ q?: string, entityType?: string, category?: string, difficulty?: string, active?: boolean }} [filters] */
function listFilter({ q, entityType, category, difficulty, active } = {}) {
  const f = filterBuilder();
  f.search(q, ['e.name_en', 'e.name_th', 'e.category']);
  if (entityType) f.add(entityType, 'e.entity_type = $?');
  if (category) f.add(category, 'e.category = $?');
  if (difficulty) f.add(difficulty, `${readDifficulty('e.difficulty')} = $?`);
  if (active !== undefined) f.add(active, 'e.is_active = $?');
  return f;
}

// รายการสำหรับหน้าแอดมิน · pair_count = จำนวนคู่ที่ใช้ entity นี้ (ลบ entity = คู่เหล่านั้นถูกลบตาม) · headsup_count = จำนวนหมวด Heads Up ที่มีตัวนี้
// ไม่ส่ง limit = ได้ทั้งหมด
async function findAll({ limit = null, offset = 0, ...filters } = {}) {
  const f = listFilter(filters);
  const { rows } = await query(
    `SELECT ${COLUMNS},
            (SELECT count(*)::int FROM entity_pairs p WHERE p.entity_a_id = e.id OR p.entity_b_id = e.id) AS pair_count,
            (SELECT count(*)::int FROM headsup_category_players h WHERE h.entity_id = e.id) AS headsup_count
       FROM entities e ${f.clause()} ORDER BY e.id DESC ${f.page({ limit, offset })}`,
    f.params
  );
  return rows;
}

async function count(filters = {}) {
  const f = listFilter(filters);
  const { rows } = await query(`SELECT count(*)::int AS n FROM entities e ${f.clause()}`, f.params);
  return rows[0].n;
}

async function categories() {
  const { rows } = await query(
    `SELECT category, count(*)::int AS count FROM entities WHERE category IS NOT NULL GROUP BY category ORDER BY category`
  );
  return rows;
}

// สุ่ม entity มา count ตัวสำหรับโหมด whoami (ไม่ต้อง join entity_pairs เพราะแค่ต้องการ "ตัวตน" เดี่ยวๆ ให้แต่ละคน)
// difficulty = null → ทุกชั้น (ระดับมาตรฐาน) · 'ยาก' → โหมด hard (game/hardMode.js) รวมแถวที่ฐานเก็บเป็น 'กลาง' (§2.16)
// entityTypes = null → ทุกชนิด
async function findRandomMany(count, difficulty = null, entityTypes = null) {
  const { rows } = await query(
    `SELECT id, entity_type, name_en, name_th, category, ${readDifficulty('difficulty')} AS difficulty
     FROM entities WHERE is_active AND ($2::text IS NULL OR ${readDifficulty('difficulty')} = $2)
       AND ($3::text[] IS NULL OR entity_type = ANY($3)) ORDER BY random() LIMIT $1`,
    [count, difficulty, entityTypes]
  );
  return rows;
}

async function countByDifficulty(difficulty, entityTypes = null) {
  const { rows } = await query(`SELECT count(*)::int AS n FROM entities WHERE is_active AND ${readDifficulty('difficulty')} = $1 AND ($2::text[] IS NULL OR entity_type = ANY($2))`, [difficulty, entityTypes]);
  return rows[0].n;
}

async function countAll() {
  const { rows } = await query('SELECT COUNT(*)::int AS count FROM entities');
  return rows[0].count;
}

// ซ้ำ = ชนิดเดียวกัน และชื่อ EN หรือ TH ตรงกัน (ไม่สนตัวพิมพ์/ช่องว่างหัวท้าย) — ฐานไม่มี UNIQUE จึงตรวจในโค้ด
// ทุกการเขียนอยู่ในทรานแซกชันที่ล็อกเดียวกัน (กดซ้ำสองครั้งเร็ว ๆ ไม่ทะลุ)
const LOCK = "SELECT pg_advisory_xact_lock(hashtext('admin:entities'))";

async function findDuplicate(client, { entityType, nameEn, nameTh }, exceptId = null) {
  const { rows } = await client.query(
    `SELECT id, name_th FROM entities
      WHERE entity_type = $1 AND (lower(btrim(name_en)) = lower($2) OR lower(btrim(name_th)) = lower($3))
        AND ($4::int IS NULL OR id <> $4)
      ORDER BY id LIMIT 1`,
    [entityType, nameEn, nameTh, exceptId]
  );
  return rows[0] || null;
}

const duplicateError = (d) => new ConflictError(`มีรายการนี้อยู่แล้ว (#${d.id} ${d.name_th})`);

async function insertRow(client, { entityType, nameEn, nameTh, category, difficulty }) {
  const { rows } = await client.query(
    `INSERT INTO entities (entity_type, name_en, name_th, category, difficulty)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING ${RETURNING}`,
    [entityType, nameEn, nameTh, category, difficulty]
  );
  return rows[0];
}

async function insert(data) {
  return withTransaction(async (client) => {
    await client.query(LOCK);
    const dup = await findDuplicate(client, data);
    if (dup) throw duplicateError(dup);
    return insertRow(client, data);
  });
}

// เพิ่มทีละหลายรายการ: ซ้ำกับของเดิมหรือซ้ำกันเองในชุด → ข้ามและรายงาน · dryRun = ตรวจอย่างเดียวไม่เขียน
async function insertMany(items, { dryRun = false } = {}) {
  return withTransaction(async (client) => {
    await client.query(LOCK);
    const created = [];
    const skipped = [];
    const seen = new Map();
    for (let index = 0; index < items.length; index += 1) {
      const item = items[index];
      const keys = [`${item.entityType}|en|${item.nameEn.toLowerCase()}`, `${item.entityType}|th|${item.nameTh.toLowerCase()}`];
      const inBatch = keys.map((k) => seen.get(k)).find((v) => v !== undefined);
      if (inBatch !== undefined) {
        skipped.push({ index, reason: `ซ้ำกับรายการที่ ${inBatch + 1} ในชุดเดียวกัน`, existingId: null });
        continue;
      }
      const dup = await findDuplicate(client, item);
      if (dup) {
        skipped.push({ index, reason: `มีรายการนี้อยู่แล้ว (#${dup.id} ${dup.name_th})`, existingId: dup.id });
        continue;
      }
      for (const k of keys) seen.set(k, index);
      created.push(dryRun ? { index, ...item } : await insertRow(client, item));
    }
    return { created, skipped };
  });
}

// แก้ไขแบบเต็ม (ส่งครบทุกช่อง) · isActive ไม่ส่ง = คงค่าเดิม · คืน null ถ้าไม่มี id นี้
async function update(id, data) {
  return withTransaction(async (client) => {
    await client.query(LOCK);
    const { rows: current } = await client.query('SELECT * FROM entities WHERE id = $1 FOR UPDATE', [id]);
    if (!current[0]) return null;
    const changedIdentity = current[0].entity_type !== data.entityType
      || current[0].name_en !== data.nameEn || current[0].name_th !== data.nameTh;
    if (changedIdentity) {
      const dup = await findDuplicate(client, data, id);
      if (dup) throw duplicateError(dup);
    }
    const { rows } = await client.query(
      `UPDATE entities SET entity_type = $2, name_en = $3, name_th = $4, category = $5, difficulty = $6, is_active = $7
        WHERE id = $1
        RETURNING ${RETURNING}`,
      [id, data.entityType, data.nameEn, data.nameTh, data.category, data.difficulty, data.isActive ?? current[0].is_active]
    );
    return rows[0];
  });
}

// คืน false ถ้าไม่มี id นี้ · ลบ entity = คู่ที่ใช้มันและแถวในหมวด Heads Up ถูกลบตาม (ON DELETE CASCADE)
// ถ้าคู่ใดถูกใช้เล่นไปแล้ว (game_rounds อ้างอยู่) ฐานปฏิเสธ → 409 ให้ปิดใช้งานแทน
async function remove(id) {
  try {
    const { rowCount } = await query('DELETE FROM entities WHERE id = $1', [id]);
    return rowCount > 0;
  } catch (err) {
    if (err.code === '23503') throw new ConflictError('ลบไม่ได้: มีคู่ที่ใช้รายการนี้ถูกนำไปเล่นแล้ว — ปิดใช้งานแทน');
    throw err;
  }
}

module.exports = {
  countByDifficulty, findAll, count, categories, findRandomMany, countAll, insert, insertMany, update, remove };

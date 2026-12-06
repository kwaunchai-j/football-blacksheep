const { query, withTransaction } = require('../pool');
const { filterBuilder } = require('../like');
const { ConflictError } = require('../../shared/errors');

const COLUMNS = 'id, question_th, choice_a, choice_b, choice_c, choice_d, correct_choice, category, difficulty, is_active';

/** @param {{ q?: string, category?: string, difficulty?: string, active?: boolean }} [filters] */
function listFilter({ q, category, difficulty, active } = {}) {
  const f = filterBuilder();
  f.search(q, ['question_th', 'choice_a', 'choice_b', 'choice_c', 'choice_d', 'category']);
  if (category) f.add(category, 'category = $?');
  if (difficulty) f.add(difficulty, 'difficulty = $?');
  if (active !== undefined) f.add(active, 'is_active = $?');
  return f;
}

// ไม่ส่ง limit = ได้ทั้งหมด
async function findAll({ limit = null, offset = 0, ...filters } = {}) {
  const f = listFilter(filters);
  const { rows } = await query(
    `SELECT ${COLUMNS} FROM quiz_questions ${f.clause()} ORDER BY id DESC ${f.page({ limit, offset })}`,
    f.params
  );
  return rows;
}

async function count(filters = {}) {
  const f = listFilter(filters);
  const { rows } = await query(`SELECT count(*)::int AS n FROM quiz_questions ${f.clause()}`, f.params);
  return rows[0].n;
}

async function categories() {
  const { rows } = await query(
    `SELECT category, count(*)::int AS count FROM quiz_questions WHERE category IS NOT NULL GROUP BY category ORDER BY category`
  );
  return rows;
}

// difficulty = null → ทุกชั้น (ระดับมาตรฐาน) · 'ยาก' → โหมด hard (game/hardMode.js)
async function findRandomMany(count, difficulty = null) {
  const { rows } = await query(
    `SELECT id, question_th, choice_a, choice_b, choice_c, choice_d, correct_choice, category
     FROM quiz_questions WHERE is_active AND ($2::text IS NULL OR difficulty = $2) ORDER BY random() LIMIT $1`,
    [count, difficulty]
  );
  return rows;
}

async function countByDifficulty(difficulty) {
  const { rows } = await query('SELECT count(*)::int AS n FROM quiz_questions WHERE is_active AND difficulty = $1', [difficulty]);
  return rows[0].n;
}

// ซ้ำ = คำถามเดียวกัน (ไม่สนตัวพิมพ์/ช่องว่างหัวท้าย) — ฐานไม่มี UNIQUE จึงตรวจในโค้ดภายใต้ล็อกเดียวกัน
const LOCK = "SELECT pg_advisory_xact_lock(hashtext('admin:quiz_questions'))";

async function findDuplicate(client, questionTh, exceptId = null) {
  const { rows } = await client.query(
    `SELECT id, question_th FROM quiz_questions
      WHERE lower(btrim(question_th)) = lower($1) AND ($2::int IS NULL OR id <> $2) ORDER BY id LIMIT 1`,
    [questionTh, exceptId]
  );
  return rows[0] || null;
}

const duplicateError = (d) => new ConflictError(`มีคำถามนี้อยู่แล้ว (#${d.id})`);

async function insertRow(client, { questionTh, choiceA, choiceB, choiceC, choiceD, correctChoice, category, difficulty }) {
  const { rows } = await client.query(
    `INSERT INTO quiz_questions (question_th, choice_a, choice_b, choice_c, choice_d, correct_choice, category, difficulty)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING ${COLUMNS}`,
    [questionTh, choiceA, choiceB, choiceC, choiceD, correctChoice, category || null, difficulty]
  );
  return rows[0];
}

async function insert(data) {
  return withTransaction(async (client) => {
    await client.query(LOCK);
    const dup = await findDuplicate(client, data.questionTh);
    if (dup) throw duplicateError(dup);
    return insertRow(client, data);
  });
}

// เพิ่มทีละหลายข้อ: ซ้ำกับของเดิมหรือซ้ำกันเองในชุด → ข้ามและรายงาน · dryRun = ตรวจอย่างเดียวไม่เขียน
async function insertMany(items, { dryRun = false } = {}) {
  return withTransaction(async (client) => {
    await client.query(LOCK);
    const created = [];
    const skipped = [];
    const seen = new Map();
    for (let index = 0; index < items.length; index += 1) {
      const item = items[index];
      const key = item.questionTh.toLowerCase();
      if (seen.has(key)) {
        skipped.push({ index, reason: `ซ้ำกับข้อที่ ${seen.get(key) + 1} ในชุดเดียวกัน`, existingId: null });
        continue;
      }
      const dup = await findDuplicate(client, item.questionTh);
      if (dup) {
        skipped.push({ index, reason: `มีคำถามนี้อยู่แล้ว (#${dup.id})`, existingId: dup.id });
        continue;
      }
      seen.set(key, index);
      created.push(dryRun ? { index, ...item } : await insertRow(client, item));
    }
    return { created, skipped };
  });
}

// แก้ไขแบบเต็ม · isActive ไม่ส่ง = คงค่าเดิม · คืน null ถ้าไม่มี id นี้
async function update(id, data) {
  return withTransaction(async (client) => {
    await client.query(LOCK);
    const { rows: current } = await client.query('SELECT question_th, is_active FROM quiz_questions WHERE id = $1 FOR UPDATE', [id]);
    if (!current[0]) return null;
    if (current[0].question_th !== data.questionTh) {
      const dup = await findDuplicate(client, data.questionTh, id);
      if (dup) throw duplicateError(dup);
    }
    const { rows } = await client.query(
      `UPDATE quiz_questions SET
         question_th = $2, choice_a = $3, choice_b = $4, choice_c = $5, choice_d = $6,
         correct_choice = $7, category = $8, difficulty = $9, is_active = $10
       WHERE id = $1
       RETURNING ${COLUMNS}`,
      [id, data.questionTh, data.choiceA, data.choiceB, data.choiceC, data.choiceD, data.correctChoice, data.category || null, data.difficulty, data.isActive ?? current[0].is_active]
    );
    return rows[0];
  });
}

// คืน false ถ้าไม่มี id นี้
async function remove(id) {
  const { rowCount } = await query('DELETE FROM quiz_questions WHERE id = $1', [id]);
  return rowCount > 0;
}

module.exports = {
  countByDifficulty, findAll, count, categories, findRandomMany, insert, insertMany, update, remove };

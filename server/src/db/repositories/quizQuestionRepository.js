const { query } = require('../pool');

async function findAll() {
  const { rows } = await query(
    `SELECT id, question_th, choice_a, choice_b, choice_c, choice_d, correct_choice, category, difficulty, is_active
     FROM quiz_questions ORDER BY id DESC`
  );
  return rows;
}

async function findRandomMany(count) {
  const { rows } = await query(
    `SELECT id, question_th, choice_a, choice_b, choice_c, choice_d, correct_choice, category
     FROM quiz_questions WHERE is_active ORDER BY random() LIMIT $1`,
    [count]
  );
  return rows;
}

async function insert({ questionTh, choiceA, choiceB, choiceC, choiceD, correctChoice, category, difficulty }) {
  const { rows } = await query(
    `INSERT INTO quiz_questions (question_th, choice_a, choice_b, choice_c, choice_d, correct_choice, category, difficulty)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING id, question_th, choice_a, choice_b, choice_c, choice_d, correct_choice, category, difficulty, is_active`,
    [questionTh, choiceA, choiceB, choiceC, choiceD, correctChoice, category || null, difficulty]
  );
  return rows[0];
}

async function update(id, { questionTh, choiceA, choiceB, choiceC, choiceD, correctChoice, category, difficulty, isActive }) {
  const { rows } = await query(
    `UPDATE quiz_questions SET
       question_th = $2, choice_a = $3, choice_b = $4, choice_c = $5, choice_d = $6,
       correct_choice = $7, category = $8, difficulty = $9, is_active = $10
     WHERE id = $1
     RETURNING id, question_th, choice_a, choice_b, choice_c, choice_d, correct_choice, category, difficulty, is_active`,
    [id, questionTh, choiceA, choiceB, choiceC, choiceD, correctChoice, category || null, difficulty, isActive]
  );
  return rows[0];
}

async function remove(id) {
  await query('DELETE FROM quiz_questions WHERE id = $1', [id]);
}

module.exports = { findAll, findRandomMany, insert, update, remove };

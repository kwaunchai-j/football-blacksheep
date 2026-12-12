const { ValidationError } = require('../../shared/errors');
const { QUIZ_DIFFICULTIES, DEFAULT_QUIZ_DIFFICULTY } = require('../../db/enums');
const { QUIZ_CHOICES } = require('../../game/constants');
const { asTrimmedString, assertMaxLength, parsePaging, parseSearch, parseBooleanParam, parseOptionalBoolean } = require('./common');
const { parseBulk } = require('./entityValidator');

// เพดานความยาวเท่ากับช่องกรอกของหน้าแอดมินเดิม (client/public/admin.html)
const MAX_QUESTION = 200;
const MAX_CHOICE = 100;
const MAX_CATEGORY = 60;

function parseQuizQuestionBody(body = {}) {
  const questionTh = asTrimmedString(body.questionTh);
  const choiceA = asTrimmedString(body.choiceA);
  const choiceB = asTrimmedString(body.choiceB);
  const choiceC = asTrimmedString(body.choiceC);
  const choiceD = asTrimmedString(body.choiceD);
  const correctChoice = asTrimmedString(body.correctChoice).toLowerCase();
  const category = asTrimmedString(body.category);
  const difficulty = asTrimmedString(body.difficulty) || DEFAULT_QUIZ_DIFFICULTY;

  if (!questionTh || !choiceA || !choiceB || !choiceC || !choiceD) {
    throw new ValidationError('กรุณากรอกคำถามและตัวเลือกให้ครบทั้ง 4 ข้อ');
  }
  assertMaxLength(questionTh, MAX_QUESTION, 'คำถาม');
  for (const [label, choice] of [['A', choiceA], ['B', choiceB], ['C', choiceC], ['D', choiceD]]) assertMaxLength(choice, MAX_CHOICE, `ตัวเลือก ${label} `);
  assertMaxLength(category, MAX_CATEGORY, 'หมวดหมู่');
  if (!QUIZ_CHOICES.includes(correctChoice)) throw new ValidationError('กรุณาเลือกข้อที่ถูกต้อง (a/b/c/d)');
  if (!QUIZ_DIFFICULTIES.includes(difficulty)) throw new ValidationError('difficulty ไม่ถูกต้อง');

  return { questionTh, choiceA, choiceB, choiceC, choiceD, correctChoice, category: category || null, difficulty };
}

// แก้ไข: ช่องเดียวกับตอนสร้าง + isActive (boolean · ไม่ส่ง = คงค่าเดิม)
function parseQuizQuestionUpdateBody(body = {}) {
  return { ...parseQuizQuestionBody(body), isActive: parseOptionalBoolean(body.isActive, 'isActive') };
}

const parseQuizQuestionBulkBody = (body) => parseBulk(body, parseQuizQuestionBody);

function parseQuizQuestionListQuery(query = {}) {
  const difficulty = asTrimmedString(query.difficulty);
  const category = asTrimmedString(query.category);
  if (difficulty && !QUIZ_DIFFICULTIES.includes(difficulty)) throw new ValidationError('difficulty ไม่ถูกต้อง');
  assertMaxLength(category, MAX_CATEGORY, 'category ');
  return {
    q: parseSearch(query.q),
    category: category || undefined,
    difficulty: difficulty || undefined,
    active: parseBooleanParam(query.active, 'active'),
    ...parsePaging(query),
  };
}

module.exports = { parseQuizQuestionBody, parseQuizQuestionUpdateBody, parseQuizQuestionBulkBody, parseQuizQuestionListQuery };

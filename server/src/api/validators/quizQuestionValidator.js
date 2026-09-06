const { ValidationError } = require('../../shared/errors');
const { DIFFICULTIES, DEFAULT_DIFFICULTY } = require('../../db/enums');
const { QUIZ_CHOICES } = require('../../game/constants');
const { asTrimmedString } = require('./common');

function parseQuizQuestionBody(body = {}) {
  const questionTh = asTrimmedString(body.questionTh);
  const choiceA = asTrimmedString(body.choiceA);
  const choiceB = asTrimmedString(body.choiceB);
  const choiceC = asTrimmedString(body.choiceC);
  const choiceD = asTrimmedString(body.choiceD);
  const correctChoice = asTrimmedString(body.correctChoice).toLowerCase();
  const category = asTrimmedString(body.category);
  const difficulty = asTrimmedString(body.difficulty) || DEFAULT_DIFFICULTY;

  if (!questionTh || !choiceA || !choiceB || !choiceC || !choiceD) {
    throw new ValidationError('กรุณากรอกคำถามและตัวเลือกให้ครบทั้ง 4 ข้อ');
  }
  if (!QUIZ_CHOICES.includes(correctChoice)) throw new ValidationError('กรุณาเลือกข้อที่ถูกต้อง (a/b/c/d)');
  if (!DIFFICULTIES.includes(difficulty)) throw new ValidationError('difficulty ไม่ถูกต้อง');

  return { questionTh, choiceA, choiceB, choiceC, choiceD, correctChoice, category: category || null, difficulty };
}

module.exports = { parseQuizQuestionBody };

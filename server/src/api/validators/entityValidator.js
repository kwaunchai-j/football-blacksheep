const { ValidationError } = require('../../shared/errors');
const { ENTITY_TYPES, DIFFICULTIES, DEFAULT_DIFFICULTY } = require('../../db/enums');
const { asTrimmedString } = require('./common');

// ตรวจ + แปลง body ดิบจาก client ให้เป็นข้อมูลที่ repository ใช้ได้ทันที
function parseEntityBody(body = {}) {
  const entityType = asTrimmedString(body.entityType);
  const nameEn = asTrimmedString(body.nameEn);
  const nameTh = asTrimmedString(body.nameTh);
  const category = asTrimmedString(body.category);
  const difficulty = asTrimmedString(body.difficulty) || DEFAULT_DIFFICULTY;

  if (!ENTITY_TYPES.includes(entityType)) throw new ValidationError('entityType ไม่ถูกต้อง');
  if (!nameEn || !nameTh) throw new ValidationError('กรุณากรอกชื่อ EN และ TH ให้ครบ');
  if (!DIFFICULTIES.includes(difficulty)) throw new ValidationError('difficulty ไม่ถูกต้อง');

  return { entityType, nameEn, nameTh, category: category || null, difficulty };
}

function parseEntityPairBody(body = {}) {
  const entityAId = Number(body.entityAId);
  const entityBId = Number(body.entityBId);
  if (!Number.isInteger(entityAId) || !Number.isInteger(entityBId) || entityAId === entityBId) {
    throw new ValidationError('กรุณาเลือก entity สองตัวที่ไม่ซ้ำกัน');
  }
  return { entityAId, entityBId };
}

module.exports = { parseEntityBody, parseEntityPairBody };

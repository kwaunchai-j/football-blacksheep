const { ValidationError } = require('../../shared/errors');
const { ENTITY_TYPES, ENTITY_DIFFICULTIES, DEFAULT_ENTITY_DIFFICULTY } = require('../../db/enums');
const {
  asTrimmedString, assertMaxLength, parsePositiveId, parsePaging, parseSearch, parseBooleanParam, parseOptionalBoolean,
} = require('./common');

// เพดานความยาวเท่ากับช่องกรอกของหน้าแอดมินเดิม (client/public/admin.html)
const MAX_NAME = 80;
const MAX_CATEGORY = 60;
const MAX_BULK = 200;

// ตรวจ + แปลง body ดิบจาก client ให้เป็นข้อมูลที่ repository ใช้ได้ทันที
function parseEntityBody(body = {}) {
  const entityType = asTrimmedString(body.entityType);
  const nameEn = asTrimmedString(body.nameEn);
  const nameTh = asTrimmedString(body.nameTh);
  const category = asTrimmedString(body.category);
  const difficulty = asTrimmedString(body.difficulty) || DEFAULT_ENTITY_DIFFICULTY; // ไม่ส่ง = 'ยาก' เขียนค่าตรง ๆ ไม่พึ่ง DEFAULT ของฐาน (§2.16)

  if (!ENTITY_TYPES.includes(entityType)) throw new ValidationError('entityType ไม่ถูกต้อง');
  if (!nameEn || !nameTh) throw new ValidationError('กรุณากรอกชื่อ EN และ TH ให้ครบ');
  assertMaxLength(nameEn, MAX_NAME, 'ชื่อ EN ');
  assertMaxLength(nameTh, MAX_NAME, 'ชื่อ TH ');
  assertMaxLength(category, MAX_CATEGORY, 'หมวดย่อย ');
  if (!ENTITY_DIFFICULTIES.includes(difficulty)) throw new ValidationError('difficulty ไม่ถูกต้อง'); // 'กลาง' จากผู้เรียก → 400 (§2.16)

  return { entityType, nameEn, nameTh, category: category || null, difficulty };
}

// แก้ไข: ช่องเดียวกับตอนสร้าง + isActive (boolean · ไม่ส่ง = คงค่าเดิม)
function parseEntityUpdateBody(body = {}) {
  return { ...parseEntityBody(body), isActive: parseOptionalBoolean(body.isActive, 'isActive') };
}

// เพิ่มหลายรายการ: { items: [...], dryRun? } · รายการใดผิด → ปฏิเสธทั้งชุด บอกลำดับที่ผิด (ไม่เพิ่มอะไรเลย)
function parseBulk(body, parseItem) {
  const items = body?.items;
  if (!Array.isArray(items) || items.length < 1 || items.length > MAX_BULK) {
    throw new ValidationError(`items ต้องเป็นรายการ 1–${MAX_BULK} รายการ`);
  }
  const parsed = [];
  const problems = [];
  items.forEach((item, index) => {
    try {
      parsed.push(parseItem(item && typeof item === 'object' ? item : {}));
    } catch (err) {
      if (!err.isAppError) throw err;
      problems.push(`รายการที่ ${index + 1}: ${err.message}`);
    }
  });
  if (problems.length > 0) {
    const shown = problems.slice(0, 5).join(' · ');
    throw new ValidationError(problems.length > 5 ? `${shown} · และอีก ${problems.length - 5} รายการ` : shown);
  }
  return { items: parsed, dryRun: parseOptionalBoolean(body.dryRun, 'dryRun') === true };
}

const parseEntityBulkBody = (body) => parseBulk(body, parseEntityBody);

function parseEntityPairBody(body = {}) {
  const entityAId = parsePositiveId(body.entityAId, 'entityAId');
  const entityBId = parsePositiveId(body.entityBId, 'entityBId');
  if (entityAId === entityBId) throw new ValidationError('กรุณาเลือก entity สองตัวที่ไม่ซ้ำกัน');
  return { entityAId, entityBId };
}

// แก้ไขคู่: เปลี่ยนตัวคู่ (ส่ง entityAId + entityBId พร้อมกัน) และ/หรือ isActive · ต้องส่งอย่างน้อยหนึ่งอย่าง
function parseEntityPairUpdateBody(body = {}) {
  const hasA = body.entityAId !== undefined;
  const hasB = body.entityBId !== undefined;
  const isActive = parseOptionalBoolean(body.isActive, 'isActive');
  if (hasA !== hasB) throw new ValidationError('เปลี่ยนตัวคู่ต้องส่ง entityAId และ entityBId พร้อมกัน');
  if (!hasA && isActive === undefined) throw new ValidationError('ไม่มีอะไรให้แก้ไข');
  return { ...(hasA ? parseEntityPairBody(body) : {}), isActive };
}

function parseEntityListQuery(query = {}) {
  const entityType = asTrimmedString(query.entityType);
  const difficulty = asTrimmedString(query.difficulty);
  const category = asTrimmedString(query.category);
  if (entityType && !ENTITY_TYPES.includes(entityType)) throw new ValidationError('entityType ไม่ถูกต้อง');
  if (difficulty && !ENTITY_DIFFICULTIES.includes(difficulty)) throw new ValidationError('difficulty ไม่ถูกต้อง');
  assertMaxLength(category, MAX_CATEGORY, 'category ');
  return {
    q: parseSearch(query.q),
    entityType: entityType || undefined,
    category: category || undefined,
    difficulty: difficulty || undefined,
    active: parseBooleanParam(query.active, 'active'),
    ...parsePaging(query),
  };
}

function parseEntityPairListQuery(query = {}) {
  const entityType = asTrimmedString(query.entityType);
  const category = asTrimmedString(query.category);
  const entityId = asTrimmedString(query.entityId);
  if (entityType && !ENTITY_TYPES.includes(entityType)) throw new ValidationError('entityType ไม่ถูกต้อง');
  assertMaxLength(category, MAX_CATEGORY, 'category ');
  return {
    q: parseSearch(query.q),
    entityType: entityType || undefined,
    category: category || undefined,
    active: parseBooleanParam(query.active, 'active'),
    entityId: entityId ? parsePositiveId(entityId, 'entityId') : undefined,
    ...parsePaging(query),
  };
}

module.exports = {
  parseEntityBody,
  parseEntityUpdateBody,
  parseEntityBulkBody,
  parseBulk,
  parseEntityPairBody,
  parseEntityPairUpdateBody,
  parseEntityListQuery,
  parseEntityPairListQuery,
};

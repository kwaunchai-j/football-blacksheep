const { ValidationError } = require('../../shared/errors');
const { stripControlChars } = require('../../shared/textClean');

const PG_INT_MAX = 2147483647;
const MAX_PAGE_SIZE = 500;
const MAX_SEARCH_LENGTH = 100;

function parseIdParam(value) {
  const id = Number(value);
  if (!Number.isInteger(id)) throw new ValidationError('id ไม่ถูกต้อง');
  return id;
}

// ค่าจาก query/body → สตริง · object ที่ toString ผิดรูป (`?limit[toString]=1` → { toString: '1' }) ทำให้ String() โยน TypeError = 500 (review.md #120 · ชนิดเดียวกับ #65)
// → 400 "ค่าที่ส่งมาไม่ถูกต้อง" แทน · ค่าอื่นทำงานเหมือนเดิมทุกอย่าง
function asTrimmedString(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') {
    let text;
    try { text = String(value); } catch (_) { throw new ValidationError('ค่าที่ส่งมาไม่ถูกต้อง'); }
    return stripControlChars(text).trim();
  }
  return stripControlChars(value).trim(); // NUL → ฐานข้อมูลปฏิเสธ = 500 (review.md #124)
}

// ตัวเลขจาก body — object/array ที่ valueOf ผิดรูปทำให้ Number() โยน TypeError = 500 (review.md #124) → NaN ให้ผู้เรียกตอบ 400 ตามปกติ
function toNumber(value) {
  if (value !== null && typeof value === 'object') return Number.NaN;
  return Number(value);
}

// เลขล้วน 1…ค่าสูงสุดของ INT — "12abc" "-1" "1e9" ไม่ผ่าน และเลขเกินช่วงไม่หลุดไปให้ฐานตอบ 500
function parsePositiveId(value, label = 'id') {
  const text = asTrimmedString(value);
  const id = /^\d+$/.test(text) ? Number(text) : 0;
  if (id < 1 || id > PG_INT_MAX) throw new ValidationError(`${label} ไม่ถูกต้อง`);
  return id;
}

function parseOffset(value) {
  const text = asTrimmedString(value);
  if (!text) return 0;
  if (!/^\d+$/.test(text) || Number(text) > PG_INT_MAX) throw new ValidationError('offset ต้องเป็นจำนวนเต็มตั้งแต่ 0');
  return Number(text);
}

// แบ่งหน้าของรายการแอดมิน — ไม่ส่ง limit = ได้ทั้งหมด (พฤติกรรมเดิมของเส้นคลังคำ)
function parsePaging(query = {}) {
  const text = asTrimmedString(query.limit);
  let limit = null;
  if (text) {
    limit = /^\d+$/.test(text) ? Number(text) : 0;
    if (limit < 1 || limit > MAX_PAGE_SIZE) throw new ValidationError(`limit ต้องเป็น 1–${MAX_PAGE_SIZE}`);
  }
  return { limit, offset: parseOffset(query.offset) };
}

function parseSearch(value) {
  const q = asTrimmedString(value);
  if (q.length > MAX_SEARCH_LENGTH) throw new ValidationError(`คำค้นต้องไม่เกิน ${MAX_SEARCH_LENGTH} ตัวอักษร`);
  return q;
}

// ตัวกรอง ?active=true|false · ไม่ส่ง = ไม่กรอง
function parseBooleanParam(value, label) {
  const text = asTrimmedString(value);
  if (!text) return undefined;
  if (text !== 'true' && text !== 'false') throw new ValidationError(`${label} ต้องเป็น true หรือ false`);
  return text === 'true';
}

// ค่า boolean ใน body — ไม่ส่ง = undefined (คงค่าเดิม) · "false" หรือ 0 ไม่ถูกตีความแทนคน
function parseOptionalBoolean(value, label) {
  if (value === undefined) return undefined;
  if (typeof value !== 'boolean') throw new ValidationError(`${label} ต้องเป็น true หรือ false`);
  return value;
}

function assertMaxLength(value, max, label) {
  if (value.length > max) throw new ValidationError(`${label}ต้องไม่เกิน ${max} ตัวอักษร`);
}

module.exports = {
  parseIdParam,
  asTrimmedString,
  toNumber,
  parsePositiveId,
  parseOffset,
  parsePaging,
  parseSearch,
  parseBooleanParam,
  parseOptionalBoolean,
  assertMaxLength,
};

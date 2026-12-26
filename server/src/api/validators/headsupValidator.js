const { ValidationError } = require('../../shared/errors');
const { asTrimmedString, toNumber } = require('./common');

const HAIR_STYLES = ['spiky', 'short', 'afro', 'long', 'mohawk'];
const HEX = /^#[0-9a-fA-F]{6}$/;
const MAX_DECK = 80;
const ALLOWED_SECONDS = [30, 60, 90]; // เวลาเล่นที่เลือกได้ (RM-19) — ค่าอื่น/ไม่ส่ง/ไม่ใช่ตัวเลข = 400

function color(value, fallback, label) {
  const v = asTrimmedString(value) || fallback;
  if (!HEX.test(v)) throw new ValidationError(`สี${label}ต้องเป็นรูปแบบ #rrggbb`);
  return v;
}

// body ของหมวดที่แอดมินส่งมา — ราคาจำเป็นเฉพาะหมวดที่ไม่ฟรี
function parseCategoryBody(body = {}, { requireCode }) {
  const code = asTrimmedString(body.code).toLowerCase();
  if (requireCode && !/^[a-z0-9]{1,24}$/.test(code)) {
    throw new ValidationError('รหัสหมวดต้องเป็นตัวพิมพ์เล็กหรือตัวเลข 1–24 ตัว (ไม่มีช่องว่าง/ขีด)');
  }
  const nameTh = asTrimmedString(body.nameTh);
  if (!nameTh || nameTh.length > 40) throw new ValidationError('ชื่อหมวดต้องมี 1–40 ตัวอักษร');
  const subtitle = asTrimmedString(body.subtitle);
  if (subtitle.length > 60) throw new ValidationError('คำอธิบายสั้นต้องไม่เกิน 60 ตัวอักษร');

  const isFree = body.isFree === true;
  const priceCoins = isFree ? null : toNumber(body.priceCoins);
  if (!isFree && (!Number.isInteger(priceCoins) || priceCoins < 1 || priceCoins > 100000)) {
    throw new ValidationError('หมวดที่เสียเหรียญต้องระบุราคา 1–100000 เหรียญ');
  }

  const hairStyle = asTrimmedString(body.hairStyle) || 'short';
  if (!HAIR_STYLES.includes(hairStyle)) throw new ValidationError('ทรงผมไม่ถูกต้อง');
  const shirtNo = body.shirtNo === undefined ? 10 : toNumber(body.shirtNo);
  if (!Number.isInteger(shirtNo) || shirtNo < 1 || shirtNo > 99) throw new ValidationError('เลขเสื้อต้องเป็น 1–99');
  const sortOrder = body.sortOrder === undefined ? 0 : toNumber(body.sortOrder);
  if (!Number.isInteger(sortOrder) || sortOrder < -1000 || sortOrder > 1000) throw new ValidationError('ลำดับไม่ถูกต้อง');

  let entityIds;
  if (body.entityIds !== undefined) {
    if (!Array.isArray(body.entityIds) || body.entityIds.length > 2000) throw new ValidationError('รายชื่อนักเตะไม่ถูกต้อง');
    entityIds = [...new Set(body.entityIds.map(Number))];
    if (entityIds.some((n) => !Number.isInteger(n) || n < 1)) throw new ValidationError('รายชื่อนักเตะไม่ถูกต้อง');
  }

  return {
    code, nameTh, subtitle, isFree, priceCoins,
    isActive: body.isActive !== false,
    sortOrder, hairStyle, shirtNo, entityIds,
    kitColor: color(body.kitColor, '#c8333b', 'เสื้อ'),
    trimColor: color(body.trimColor, '#f2f2f2', 'ขอบเสื้อ'),
    skinColor: color(body.skinColor, '#f1c7a5', 'ผิว'),
    hairColor: color(body.hairColor, '#3a2618', 'ผม'),
  };
}

function parseDeckBody(body = {}) {
  const codes = Array.isArray(body.categories) ? body.categories.map((c) => asTrimmedString(c)) : [];
  if (codes.length === 0 || codes.some((c) => !/^[a-z0-9]{1,24}$/.test(c))) throw new ValidationError('กรุณาเลือกหมวด');
  // เล่นได้ครั้งละ 1 หมวด (ผู้ใช้ตัดสิน 2026-12-19) — ฟิลด์ยังเป็นอาร์เรย์ `categories` ตามสัญญาเดิม
  if (codes.length > 1) throw new ValidationError('เลือกได้ครั้งละ 1 หมวด');
  const count = body.count === undefined ? 40 : toNumber(body.count);
  if (!Number.isInteger(count) || count < 1 || count > MAX_DECK) throw new ValidationError(`จำนวนต้องเป็น 1–${MAX_DECK}`);
  // seconds บังคับ: ต้องเป็นจำนวนเต็ม 30/60/90 (ไม่แปลงจากสตริง) — server ใช้คำนวณ minSec ของ deckToken
  if (!ALLOWED_SECONDS.includes(body.seconds)) throw new ValidationError('เวลาเล่นต้องเป็น 30, 60 หรือ 90 วินาที');
  return { codes, count, seconds: body.seconds };
}

module.exports = { parseCategoryBody, parseDeckBody, HAIR_STYLES };

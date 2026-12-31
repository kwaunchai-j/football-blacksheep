const { ValidationError } = require('../../shared/errors');
const { asTrimmedString } = require('./common');
const { isValidPreset } = require('../../config/avatarPresets');
const { isNameAllowed } = require('../../shared/nameFilter');
const { PUBLIC_NAME_MIN, PUBLIC_NAME_MAX, PUBLIC_NAME_PATTERN, GUEST_NAME_PATTERN } = require('../../shared/publicName');

// รูปโปรไฟล์มีสองแบบเท่านั้น ตรงกับ CHECK users_avatar_kind_check (design.md AV-1 · เคาะ 2026-09-12)
//   letter = ตัวอักษรแรกบนพื้นสี (ค่าตั้งต้น · ref null)
//   preset = ใช้ค่าจากลิสต์ที่ระบบกำหนด — ต้องอยู่ในลิสต์จริง ไม่งั้นเป็นช่องให้ยัดอะไรก็ได้ลง DB
//   แล้วไปโผล่บนหน้าจอของผู้เล่นคนอื่นทั้งห้อง (AV-3)
// 'google' เลิกรับตั้งแต่ 2026-09-13 — ไม่มีรูปจาก Google ในระบบอีก (AV-2)
function parseAvatarChoice(body = {}) {
  const kind = asTrimmedString(body.kind);
  if (kind === 'letter') return { kind: 'letter', ref: null };
  if (kind !== 'preset') throw new ValidationError('ชนิดรูปโปรไฟล์ไม่ถูกต้อง');

  const ref = asTrimmedString(body.ref);
  if (!isValidPreset(ref)) throw new ValidationError('ไม่พบรูปโปรไฟล์ที่เลือก');
  return { kind: 'preset', ref };
}

// null = ถอดกรอบออก (ไม่ใส่กรอบ) ซึ่งเป็นค่าที่ถูกต้อง ไม่ใช่ค่าว่างที่ต้องปฏิเสธ
function parseFrameChoice(body = {}) {
  if (body.code === null || body.code === undefined || body.code === '') return null;
  const code = asTrimmedString(body.code);
  if (!/^[a-z0-9_]{1,40}$/.test(code)) throw new ValidationError('รหัสกรอบไม่ถูกต้อง');
  return code;
}

function parseFrameCodeParam(value) {
  const code = asTrimmedString(value);
  if (!/^[a-z0-9_]{1,40}$/.test(code)) throw new ValidationError('รหัสกรอบไม่ถูกต้อง');
  return code;
}

// ชื่อสาธารณะ — กติกา design.md §3.2 PN-1…PN-6, PN-11 (requirement.md F-2 เคาะ 2026-09-12)
//   PN-6  ตรวจอักขระควบคุมจาก "ค่าดิบ" ก่อนอย่างอื่นทุกอย่าง (ห้ามสลับลำดับ — เทสต์ 2026-09-10 จับได้ว่าถ้ายุบช่องว่างก่อน \n จะรอด)
//   PN-1  3–20 ตัว · PN-11 นับ code point ("น้ำ" = 3) — client ต้องนับวิธีเดียวกัน (shared/publicName.js)
//   PN-2/PN-3 ไทย · a–z A–Z · 0–9 · _ เท่านั้น ไม่มีช่องว่าง (เปลี่ยนจากเดิมที่ยุบช่องว่างแล้วปล่อยผ่าน)
//   PN-5  ห้ามรูป guest<เลข> — เป็นชื่อที่ระบบออกให้ guest ถ้าปล่อย ผู้เล่นปลอมเป็น guest คนอื่นหรือจองเลขที่ SEQUENCE จะแจกได้
//   PN-4  ดักคำหยาบผ่านตะเข็บเดียว isNameAllowed (รายการอยู่หลังฟังก์ชันนั้น ไม่ใช่ที่นี่)
// ความ "ห้ามซ้ำ" ไม่ได้ตรวจที่นี่ — เป็นหน้าที่ของ unique index ในฐานข้อมูล (ดู setPublicName · 23505 → 409)
function parsePublicName(body = {}) {
  const raw = asTrimmedString(body.name);
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(raw)) throw new ValidationError('ชื่อมีอักขระที่ใช้ไม่ได้');
  if (!raw) throw new ValidationError('กรุณาใส่ชื่อที่จะให้คนอื่นเห็น');

  const length = [...raw].length;
  if (length < PUBLIC_NAME_MIN || length > PUBLIC_NAME_MAX) {
    throw new ValidationError(`ชื่อต้องยาว ${PUBLIC_NAME_MIN}–${PUBLIC_NAME_MAX} ตัวอักษร (ตัวอักษรไทยนับสระและวรรณยุกต์ด้วย)`);
  }
  if (!PUBLIC_NAME_PATTERN.test(raw)) {
    throw new ValidationError('ชื่อใช้ได้แค่ตัวอักษรไทย อังกฤษ ตัวเลข และ _ (ไม่มีช่องว่าง)');
  }
  if (GUEST_NAME_PATTERN.test(raw)) throw new ValidationError('ชื่อแบบ guest ตามด้วยตัวเลข ระบบใช้ตั้งให้เอง กรุณาเลือกชื่ออื่น');
  if (!isNameAllowed(raw)) throw new ValidationError('ชื่อนี้มีคำที่ไม่เหมาะสม กรุณาเลือกชื่ออื่น');

  return raw;
}

module.exports = { parseAvatarChoice, parseFrameChoice, parseFrameCodeParam, parsePublicName };

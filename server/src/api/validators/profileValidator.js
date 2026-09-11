const { ValidationError } = require('../../shared/errors');
const { asTrimmedString } = require('./common');
const { isValidPreset } = require('../../config/avatarPresets');
const { MAX_NICKNAME_LENGTH } = require('../../game/constants');

// รูปโปรไฟล์มีสองแบบเท่านั้น ตรงกับ CHECK users_avatar_kind_check
//   google = ใช้รูปจากบัญชี Google (ref ถูกเขียนทับตอนล็อกอินครั้งถัดไป จึงส่ง null ไปเลย)
//   preset = ใช้ค่าจากลิสต์ที่ระบบกำหนด — ต้องอยู่ในลิสต์จริง ไม่งั้นเป็นช่องให้ยัดอะไรก็ได้ลง DB
//   แล้วไปโผล่บนหน้าจอของผู้เล่นคนอื่นทั้งห้อง
function parseAvatarChoice(body = {}) {
  const kind = asTrimmedString(body.kind);
  if (kind === 'google') return { kind: 'google', ref: null };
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

// ชื่อที่คนอื่นเห็นบนตารางคะแนนสาธารณะ — ผ่านตัวกรองเดียวกับชื่อเล่นในห้อง (ยาวไม่เกิน 20)
// บวกข้อห้ามของหน้าสาธารณะ: ต้องไม่ว่าง, ห้ามมีอักขระควบคุม/ขึ้นบรรทัดใหม่ที่ทำเลย์เอาต์ตารางพัง
// ความ "ห้ามซ้ำ" ไม่ได้ตรวจที่นี่ — เป็นหน้าที่ของ unique index ในฐานข้อมูล (ดู setPublicName)
function parsePublicName(body = {}) {
  // ลำดับสำคัญ: ต้องตรวจอักขระควบคุมจาก "ค่าดิบ" ก่อนยุบช่องว่าง
  // เพราะ /\s+/ กิน \n และ \t ด้วย ถ้ายุบก่อน ตัวขึ้นบรรทัดใหม่จะกลายเป็นเว้นวรรค
  // แล้วผ่านด่านไปเฉยๆ = ตัวตรวจตายสนิท (เทสต์จับได้ 2026-09-10)
  const raw = asTrimmedString(body.name);
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(raw)) throw new ValidationError('ชื่อมีอักขระที่ใช้ไม่ได้');

  const name = raw.replace(/\s+/g, ' ');
  if (!name) throw new ValidationError('กรุณาใส่ชื่อที่จะให้คนอื่นเห็น');
  if (name.length > MAX_NICKNAME_LENGTH) {
    throw new ValidationError(`ชื่อยาวเกินไป (ไม่เกิน ${MAX_NICKNAME_LENGTH} ตัวอักษร)`);
  }

  return name;
}

module.exports = { parseAvatarChoice, parseFrameChoice, parseFrameCodeParam, parsePublicName };

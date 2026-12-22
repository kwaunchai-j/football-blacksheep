const { ValidationError } = require('../../shared/errors');
const { asTrimmedString } = require('./common');

// ขนาดสูงสุดที่ยอมรับ — ID token จริงยาวไม่เกินหลักพันตัวอักษร · กันก้อนใหญ่ผิดปกติถูกส่งเข้าตัวตรวจลายเซ็น
const MAX_TOKEN_LENGTH = 8192;
const MAX_NONCE_LENGTH = 512;
const MAX_FULL_NAME_LENGTH = 100;

function requireToken(value, message) {
  const token = asTrimmedString(typeof value === 'string' ? value : '');
  if (!token) throw new ValidationError(message);
  if (token.length > MAX_TOKEN_LENGTH) throw new ValidationError(message);
  return token;
}

// guestToken (design.md GA-5 · GA-7 · T-1403) — token ของ guest ที่แอปแนบมากับ login · **ไม่ใช่ข้อมูลบังคับและไม่เคยทำให้ login ล้ม**:
// ไม่ใช่สตริง · ว่าง · ยาวเกินไป → null (= login ปกติโดยไม่รวม) · ความถูกต้องของ token ตัดสินทีหลังที่ authService.resolveGuestForUpgrade
function parseGuestToken(value) {
  if (typeof value !== 'string') return null;
  const token = asTrimmedString(value);
  return token && token.length <= MAX_TOKEN_LENGTH ? token : null;
}

// POST /api/auth/google { idToken, guestToken? }
function parseGoogleLogin(body = {}) {
  return { idToken: requireToken(body.idToken, 'ไม่พบข้อมูลยืนยันตัวตนจาก Google'), guestToken: parseGuestToken(body.guestToken) };
}

// ชื่อจริงจาก Apple (มีแค่ครั้งแรกที่ผู้ใช้ยอมให้) — รับเป็นสตริง หรือ { givenName, familyName } ตามที่ expo-apple-authentication ส่งมา
// เก็บใน display_name เท่านั้น ซึ่ง **ห้ามแสดงที่ไหน** (F-2) · ตัดอักขระควบคุม · ยาวเกินไม่ถือเป็น error ล็อกอินต้องไม่ล้มเพราะชื่อ → ตัดทิ้งเป็น null
function parseFullName(raw) {
  let text = '';
  if (typeof raw === 'string') text = raw;
  else if (raw && typeof raw === 'object') {
    text = [raw.givenName, raw.middleName, raw.familyName].filter((p) => typeof p === 'string' && p.trim()).join(' ');
  }
  // eslint-disable-next-line no-control-regex -- ตั้งใจตัดอักขระควบคุมออกจากชื่อ
  const cleaned = text.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned || cleaned.length > MAX_FULL_NAME_LENGTH) return null;
  return cleaned;
}

// POST /api/auth/apple { identityToken, rawNonce, fullName?, guestToken? }
function parseAppleLogin(body = {}) {
  const identityToken = requireToken(body.identityToken, 'ไม่พบข้อมูลยืนยันตัวตนจาก Apple');
  // ไม่ trim rawNonce — ค่าที่ client ใช้คำนวณ sha256 ต้องถูกเทียบแบบไบต์ต่อไบต์
  const rawNonce = typeof body.rawNonce === 'string' ? body.rawNonce : '';
  if (!rawNonce || rawNonce.length > MAX_NONCE_LENGTH) throw new ValidationError('ไม่พบ rawNonce ของการเข้าสู่ระบบด้วย Apple');
  return { identityToken, rawNonce, fullName: parseFullName(body.fullName), guestToken: parseGuestToken(body.guestToken) };
}

// device secret ของ guest = สุ่ม 256 บิตจากแอป (design.md GA-2) เขียนเป็น hex (64 ตัว) · base64 (44) · base64url (43)
// บังคับความยาวอย่างน้อย 43 ตัว (= 256 บิตในรูปที่สั้นที่สุด) · ไม่ trim/ไม่แปลง: server เก็บ sha256 ของสตริงตามที่ส่งมา
// ห้ามใส่ค่าที่ได้รับลงในข้อความ error หรือ log
const DEVICE_SECRET_PATTERN = /^[A-Za-z0-9+/_-]{43,128}={0,2}$/;

// POST /api/auth/guest { deviceSecret }
function parseGuestLogin(body = {}) {
  const { deviceSecret } = body;
  if (typeof deviceSecret !== 'string' || !DEVICE_SECRET_PATTERN.test(deviceSecret)) {
    throw new ValidationError('ข้อมูลอุปกรณ์ไม่ถูกต้อง');
  }
  return { deviceSecret };
}

module.exports = { parseGoogleLogin, parseAppleLogin, parseGuestLogin, parseFullName };

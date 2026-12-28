const { ValidationError } = require('../../shared/errors');
const { asTrimmedString } = require('./common');

// ตรวจ input ของการลบบัญชีและการบล็อก (design.md §3.21) — ห้ามใส่ค่าที่ได้รับลงในข้อความ error หรือ log

const MAX_TOKEN_LENGTH = 8192;
const MAX_CODE_LENGTH = 2048;
const MAX_NONCE_LENGTH = 512;
const MAX_NOTE_LENGTH = 200; // ตรง CHECK ของ account_deletion_requests.admin_note

const text = (value, max) => (typeof value === 'string' && value.length <= max ? asTrimmedString(value) : '');

// ต้องส่ง confirm: true ตรง ๆ — body ว่างหรือ "true" ต้องไม่ถูกตีความเป็นการลบ
function requireConfirm(body) {
  if (body?.confirm !== true) throw new ValidationError('กรุณายืนยันการลบบัญชี');
}

// POST /api/account/deletion { confirm: true, appleAuthorizationCode?, deletionToken? (แทน Bearer · DL-13) }
function parseDeletionRequest(body = {}) {
  requireConfirm(body);
  return { appleAuthorizationCode: text(body.appleAuthorizationCode, MAX_CODE_LENGTH) || undefined };
}

// deletionToken ใน body — ผิดรูป/ยาวเกิน = ว่าง (ถือว่าไม่ได้ส่ง)
const readDeletionToken = (body) => text(body?.deletionToken, MAX_TOKEN_LENGTH);

// POST /api/account/deletion/cancel { cancelToken } — ไม่ส่งมา = 400 (คำขอผิดรูป) · ส่งมาแต่ใช้ไม่ได้ = 401
function parseCancel(body = {}) {
  const cancelToken = text(body.cancelToken, MAX_TOKEN_LENGTH);
  if (!cancelToken) throw new ValidationError('ไม่พบคำขอยกเลิกการลบ');
  return { cancelToken };
}

// POST /api/account/deletion/web — { provider: 'google', idToken, confirm } | { provider: 'apple', identityToken, rawNonce, authorizationCode, confirm }
function parseWebDeletion(body = {}) {
  requireConfirm(body);
  if (body.provider === 'google') {
    const idToken = text(body.idToken, MAX_TOKEN_LENGTH);
    if (!idToken) throw new ValidationError('ไม่พบข้อมูลยืนยันตัวตนจาก Google');
    return { provider: /** @type {const} */ ('google'), idToken };
  }
  if (body.provider === 'apple') {
    const identityToken = text(body.identityToken, MAX_TOKEN_LENGTH);
    const rawNonce = typeof body.rawNonce === 'string' && body.rawNonce.length <= MAX_NONCE_LENGTH ? body.rawNonce : '';
    if (!identityToken || !rawNonce) throw new ValidationError('ไม่พบข้อมูลยืนยันตัวตนจาก Apple');
    return { provider: /** @type {const} */ ('apple'), identityToken, rawNonce, authorizationCode: text(body.authorizationCode, MAX_CODE_LENGTH) };
  }
  throw new ValidationError('เลือกวิธียืนยันตัวตนไม่ถูกต้อง');
}

// id ใน path — เลขจำนวนเต็มบวกล้วน
function parseId(value) {
  const id = asTrimmedString(value);
  if (!/^[1-9][0-9]{0,15}$/.test(id)) throw new ValidationError('id ไม่ถูกต้อง');
  return id;
}

// หมายเหตุของแอดมินตอนปฏิเสธคำขอ (WD-4)
function parseAdminNote(body = {}) {
  if (body.note === undefined || body.note === null) return '';
  if (typeof body.note !== 'string') throw new ValidationError('หมายเหตุไม่ถูกต้อง');
  const note = asTrimmedString(body.note);
  if ([...note].length > MAX_NOTE_LENGTH) throw new ValidationError(`หมายเหตุยาวเกิน ${MAX_NOTE_LENGTH} ตัวอักษร`);
  return note;
}

module.exports = { parseDeletionRequest, readDeletionToken, parseCancel, parseWebDeletion, parseId, parseAdminNote };

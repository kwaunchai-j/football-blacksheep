const { ValidationError } = require('../../shared/errors');
const { asTrimmedString } = require('./common');

// ตรวจ input ของ /api/reports (admin เท่านั้น · design.md MD-8)

// เลขล้วนเท่านั้น — "12abc" ต้องไม่กลายเป็นบัญชี 12
function parseReportId(value) {
  const text = asTrimmedString(value);
  const id = /^\d+$/.test(text) ? Number(text) : 0;
  if (!Number.isSafeInteger(id) || id <= 0) throw new ValidationError('id ไม่ถูกต้อง');
  return id;
}

// ต้องส่ง boolean ตรง ๆ — body ว่างหรือ "true" ต้องไม่ถูกตีความเป็น "ปิดบัญชี"
function parseActive(body) {
  const active = body?.active;
  if (typeof active !== 'boolean') throw new ValidationError('ต้องระบุ active เป็น true หรือ false');
  return active;
}

module.exports = { parseReportId, parseActive };

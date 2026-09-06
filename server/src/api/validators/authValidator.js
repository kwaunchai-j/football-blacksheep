const { ValidationError } = require('../../shared/errors');
const { asTrimmedString } = require('./common');

function parseGoogleCredential(body = {}) {
  const credential = asTrimmedString(body.credential);
  if (!credential) throw new ValidationError('ไม่พบข้อมูลยืนยันตัวตนจาก Google');
  return credential;
}

module.exports = { parseGoogleCredential };

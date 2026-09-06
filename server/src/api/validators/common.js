const { ValidationError } = require('../../shared/errors');

function parseIdParam(value) {
  const id = Number(value);
  if (!Number.isInteger(id)) throw new ValidationError('id ไม่ถูกต้อง');
  return id;
}

function asTrimmedString(value) {
  return String(value ?? '').trim();
}

module.exports = { parseIdParam, asTrimmedString };

const itemRepository = require('../../db/repositories/itemRepository');
const asyncHandler = require('../middlewares/asyncHandler');
const { ValidationError } = require('../../shared/errors');
const { asTrimmedString } = require('../validators/common');

// ของที่ซื้อด้วยเหรียญที่ไม่ใช่กรอบ (design.md §3.8) — แคตตาล็อกและการซื้อต้องมี Bearer ทั้งคู่ (MA-11)

const catalog = asyncHandler(async (req, res) => {
  res.json({ items: await itemRepository.listCatalog(req.user.id) });
}, 'โหลดร้านค้าไม่สำเร็จ');

function parseItemCode(value) {
  const code = asTrimmedString(value);
  if (!/^[a-z0-9_]{1,40}$/.test(code)) throw new ValidationError('รหัสสินค้าไม่ถูกต้อง');
  return code;
}

// Idempotency-Key: client สร้าง 1 ค่าต่อ 1 ความตั้งใจซื้อ · ไม่มี → 400 ไม่ใช่ซื้อโดยไม่มี key (IT-3)
// เพราะการกดสองครั้งต้องหักเหรียญครั้งเดียว และของที่ซื้อซ้ำได้ใช้ reference รูปอื่นไม่ได้ (design.md R-5)
function parseIdempotencyKey(req) {
  const key = asTrimmedString(req.get('idempotency-key'));
  if (!/^[A-Za-z0-9_-]{8,128}$/.test(key)) throw new ValidationError('ต้องมี header Idempotency-Key (8–128 ตัวอักษร a-z 0-9 _ -)');
  return key;
}

const purchase = asyncHandler(async (req, res) => {
  const code = parseItemCode(req.params.code);
  const key = parseIdempotencyKey(req);
  const result = await itemRepository.purchase(req.user.id, code, key);
  res.json(result);
}, 'ซื้อสินค้าไม่สำเร็จ');

module.exports = { catalog, purchase };

const entityRepository = require('../../db/repositories/entityRepository');
const asyncHandler = require('../middlewares/asyncHandler');
const { parseEntityBody } = require('../validators/entityValidator');
const { parseIdParam } = require('../validators/common');

const list = asyncHandler(async (req, res) => {
  const entities = await entityRepository.findAll();
  res.json({ entities });
}, 'ไม่สามารถโหลดรายการได้');

const create = asyncHandler(async (req, res) => {
  const entity = await entityRepository.insert(parseEntityBody(req.body));
  res.status(201).json({ entity });
}, 'เพิ่มรายการไม่สำเร็จ');

const remove = asyncHandler(async (req, res) => {
  await entityRepository.remove(parseIdParam(req.params.id));
  res.status(204).end();
}, 'ลบรายการไม่สำเร็จ (อาจถูกใช้อยู่ในคู่)');

module.exports = { list, create, remove };

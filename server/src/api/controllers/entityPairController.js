const entityPairRepository = require('../../db/repositories/entityPairRepository');
const asyncHandler = require('../middlewares/asyncHandler');
const { ConflictError } = require('../../shared/errors');
const { parseEntityPairBody } = require('../validators/entityValidator');
const { parseIdParam } = require('../validators/common');

const UNIQUE_VIOLATION = '23505';

const list = asyncHandler(async (req, res) => {
  const entityPairs = await entityPairRepository.findAll();
  res.json({ entityPairs });
}, 'ไม่สามารถโหลดรายการคู่ได้');

const create = asyncHandler(async (req, res) => {
  const payload = parseEntityPairBody(req.body);
  try {
    const entityPair = await entityPairRepository.insert(payload);
    res.status(201).json({ entityPair });
  } catch (err) {
    if (err.code === UNIQUE_VIOLATION) throw new ConflictError('คู่นี้มีอยู่แล้ว');
    throw err;
  }
}, 'จับคู่ไม่สำเร็จ');

const remove = asyncHandler(async (req, res) => {
  await entityPairRepository.remove(parseIdParam(req.params.id));
  res.status(204).end();
}, 'ลบคู่ไม่สำเร็จ');

module.exports = { list, create, remove };

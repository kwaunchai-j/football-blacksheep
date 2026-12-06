const entityPairRepository = require('../../db/repositories/entityPairRepository');
const asyncHandler = require('../middlewares/asyncHandler');
const { ConflictError, NotFoundError } = require('../../shared/errors');
const { parseEntityPairBody, parseEntityPairUpdateBody, parseEntityPairListQuery } = require('../validators/entityValidator');
const { parsePositiveId } = require('../validators/common');

const UNIQUE_VIOLATION = '23505';

// คู่คำของโหมดแกะดำ (ตัวหนึ่งเป็นคำของคนหมู่มาก อีกตัวเป็นคำของแกะดำ)

const list = asyncHandler(async (req, res) => {
  const filters = parseEntityPairListQuery(req.query);
  const [entityPairs, total] = await Promise.all([entityPairRepository.findAll(filters), entityPairRepository.count(filters)]);
  res.json({ entityPairs, total, limit: filters.limit, offset: filters.offset });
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

const update = asyncHandler(async (req, res) => {
  const entityPair = await entityPairRepository.update(parsePositiveId(req.params.id), parseEntityPairUpdateBody(req.body));
  if (!entityPair) throw new NotFoundError('ไม่พบคู่นี้');
  res.json({ entityPair });
}, 'แก้ไขคู่ไม่สำเร็จ');

const remove = asyncHandler(async (req, res) => {
  if (!(await entityPairRepository.remove(parsePositiveId(req.params.id)))) throw new NotFoundError('ไม่พบคู่นี้');
  res.status(204).end();
}, 'ลบคู่ไม่สำเร็จ');

module.exports = { list, create, update, remove };

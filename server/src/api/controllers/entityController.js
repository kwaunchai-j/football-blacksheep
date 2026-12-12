const entityRepository = require('../../db/repositories/entityRepository');
const asyncHandler = require('../middlewares/asyncHandler');
const { NotFoundError } = require('../../shared/errors');
const { ENTITY_TYPES, ENTITY_DIFFICULTIES } = require('../../db/enums');
const { parseEntityBody, parseEntityUpdateBody, parseEntityBulkBody, parseEntityListQuery } = require('../validators/entityValidator');
const { parsePositiveId } = require('../validators/common');

// คลังคำของโหมดใครคือใคร (whoami ใช้ entity เดี่ยว) และวัตถุดิบของคู่คำโหมดแกะดำ — ทุกเส้นอยู่หลัง requireAdmin (ที่ route)

const list = asyncHandler(async (req, res) => {
  const filters = parseEntityListQuery(req.query);
  const [entities, total] = await Promise.all([entityRepository.findAll(filters), entityRepository.count(filters)]);
  res.json({ entities, total, limit: filters.limit, offset: filters.offset });
}, 'ไม่สามารถโหลดรายการได้');

// ค่าสำหรับ dropdown ตัวกรอง/ฟอร์ม
const meta = asyncHandler(async (req, res) => {
  res.json({ entityTypes: ENTITY_TYPES, difficulties: ENTITY_DIFFICULTIES, categories: await entityRepository.categories() });
}, 'ไม่สามารถโหลดรายการหมวดได้');

const create = asyncHandler(async (req, res) => {
  const entity = await entityRepository.insert(parseEntityBody(req.body));
  res.status(201).json({ entity });
}, 'เพิ่มรายการไม่สำเร็จ');

const bulkCreate = asyncHandler(async (req, res) => {
  const { items, dryRun } = parseEntityBulkBody(req.body);
  const { created, skipped } = await entityRepository.insertMany(items, { dryRun });
  res.status(dryRun ? 200 : 201).json({ dryRun, createdCount: created.length, skippedCount: skipped.length, entities: created, skipped });
}, 'เพิ่มรายการหลายรายการไม่สำเร็จ');

const update = asyncHandler(async (req, res) => {
  const entity = await entityRepository.update(parsePositiveId(req.params.id), parseEntityUpdateBody(req.body));
  if (!entity) throw new NotFoundError('ไม่พบรายการนี้');
  res.json({ entity });
}, 'แก้ไขรายการไม่สำเร็จ');

const remove = asyncHandler(async (req, res) => {
  if (!(await entityRepository.remove(parsePositiveId(req.params.id)))) throw new NotFoundError('ไม่พบรายการนี้');
  res.status(204).end();
}, 'ลบรายการไม่สำเร็จ');

module.exports = { list, meta, create, bulkCreate, update, remove };

const quizQuestionRepository = require('../../db/repositories/quizQuestionRepository');
const asyncHandler = require('../middlewares/asyncHandler');
const { NotFoundError } = require('../../shared/errors');
const { QUIZ_DIFFICULTIES } = require('../../db/enums');
const {
  parseQuizQuestionBody, parseQuizQuestionUpdateBody, parseQuizQuestionBulkBody, parseQuizQuestionListQuery,
} = require('../validators/quizQuestionValidator');
const { parsePositiveId } = require('../validators/common');

const list = asyncHandler(async (req, res) => {
  const filters = parseQuizQuestionListQuery(req.query);
  const [questions, total] = await Promise.all([quizQuestionRepository.findAll(filters), quizQuestionRepository.count(filters)]);
  res.json({ questions, total, limit: filters.limit, offset: filters.offset });
}, 'ไม่สามารถโหลดคำถามได้');

// ค่าสำหรับ dropdown ตัวกรอง/ฟอร์ม
const meta = asyncHandler(async (req, res) => {
  res.json({ difficulties: QUIZ_DIFFICULTIES, categories: await quizQuestionRepository.categories() });
}, 'ไม่สามารถโหลดรายการหมวดได้');

const create = asyncHandler(async (req, res) => {
  const question = await quizQuestionRepository.insert(parseQuizQuestionBody(req.body));
  res.status(201).json({ question });
}, 'เพิ่มคำถามไม่สำเร็จ');

const bulkCreate = asyncHandler(async (req, res) => {
  const { items, dryRun } = parseQuizQuestionBulkBody(req.body);
  const { created, skipped } = await quizQuestionRepository.insertMany(items, { dryRun });
  res.status(dryRun ? 200 : 201).json({ dryRun, createdCount: created.length, skippedCount: skipped.length, questions: created, skipped });
}, 'เพิ่มคำถามหลายข้อไม่สำเร็จ');

const update = asyncHandler(async (req, res) => {
  const question = await quizQuestionRepository.update(parsePositiveId(req.params.id), parseQuizQuestionUpdateBody(req.body));
  if (!question) throw new NotFoundError('ไม่พบคำถามนี้');
  res.json({ question });
}, 'แก้ไขคำถามไม่สำเร็จ');

const remove = asyncHandler(async (req, res) => {
  if (!(await quizQuestionRepository.remove(parsePositiveId(req.params.id)))) throw new NotFoundError('ไม่พบคำถามนี้');
  res.status(204).end();
}, 'ลบคำถามไม่สำเร็จ');

module.exports = { list, meta, create, bulkCreate, update, remove };

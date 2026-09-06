const quizQuestionRepository = require('../../db/repositories/quizQuestionRepository');
const asyncHandler = require('../middlewares/asyncHandler');
const { NotFoundError } = require('../../shared/errors');
const { parseQuizQuestionBody } = require('../validators/quizQuestionValidator');
const { parseIdParam } = require('../validators/common');

const list = asyncHandler(async (req, res) => {
  const questions = await quizQuestionRepository.findAll();
  res.json({ questions });
}, 'ไม่สามารถโหลดคำถามได้');

const create = asyncHandler(async (req, res) => {
  const question = await quizQuestionRepository.insert(parseQuizQuestionBody(req.body));
  res.status(201).json({ question });
}, 'เพิ่มคำถามไม่สำเร็จ');

const update = asyncHandler(async (req, res) => {
  const id = parseIdParam(req.params.id);
  const payload = parseQuizQuestionBody(req.body);
  const question = await quizQuestionRepository.update(id, { ...payload, isActive: req.body.isActive !== false });
  if (!question) throw new NotFoundError('ไม่พบคำถามนี้');
  res.json({ question });
}, 'แก้ไขคำถามไม่สำเร็จ');

const remove = asyncHandler(async (req, res) => {
  await quizQuestionRepository.remove(parseIdParam(req.params.id));
  res.status(204).end();
}, 'ลบคำถามไม่สำเร็จ');

module.exports = { list, create, update, remove };

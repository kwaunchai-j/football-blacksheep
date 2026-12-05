const headsupRepository = require('../../db/repositories/headsupRepository');
const asyncHandler = require('../middlewares/asyncHandler');
const { parseCategoryBody, parseDeckBody } = require('../validators/headsupValidator');
const { parseIdParam } = require('../validators/common');

// เกมทายนักเตะบนหัว — ฝั่งผู้เล่น: ต้องมี Bearer (MA-11 — guest ก็มี token) · ซื้อหมวดใช้ POST /api/items/:code/purchase เดิม
// (รหัสสินค้า = headsup_cat_<code>) จึงไม่มี endpoint ซื้อของตัวเองที่นี่

const categories = asyncHandler(async (req, res) => {
  res.json({ categories: await headsupRepository.listForPlayer(req.user.id) });
}, 'โหลดหมวดนักเตะไม่สำเร็จ');

const deck = asyncHandler(async (req, res) => {
  const { codes, count } = parseDeckBody(req.body);
  const players = await headsupRepository.drawDeck(req.user.id, codes, count);
  res.json({ players });
}, 'เตรียมชุดนักเตะไม่สำเร็จ');

// ----- แอดมิน (ด่าน requireAdmin อยู่ที่ route) -----

const adminList = asyncHandler(async (req, res) => {
  res.json({ categories: await headsupRepository.listForAdmin() });
}, 'โหลดหมวดไม่สำเร็จ');

const adminCreate = asyncHandler(async (req, res) => {
  const data = parseCategoryBody(req.body, { requireCode: true });
  const id = await headsupRepository.create({ ...data, entityIds: data.entityIds ?? [] });
  res.status(201).json({ id });
}, 'สร้างหมวดไม่สำเร็จ');

const adminUpdate = asyncHandler(async (req, res) => {
  await headsupRepository.update(parseIdParam(req.params.id), parseCategoryBody(req.body, { requireCode: false }));
  res.status(204).end();
}, 'แก้ไขหมวดไม่สำเร็จ');

const adminRemove = asyncHandler(async (req, res) => {
  await headsupRepository.remove(parseIdParam(req.params.id));
  res.status(204).end();
}, 'ลบหมวดไม่สำเร็จ');

module.exports = { categories, deck, adminList, adminCreate, adminUpdate, adminRemove };

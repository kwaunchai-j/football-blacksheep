const blockRepository = require('../../db/repositories/blockRepository');
const blockNotifier = require('../../realtime/blockNotifier');
const { publicAvatar } = require('../../shared/avatar');
const asyncHandler = require('../middlewares/asyncHandler');
const { parseId } = require('../validators/accountValidator');

// ดู/เลิกบล็อกในโปรไฟล์ (design.md BL-2) — เห็นและลบได้เฉพาะรายการของตัวเอง · การบล็อกทำได้จากในห้องเท่านั้น (socket blockPlayer)

const list = asyncHandler(async (req, res) => {
  const rows = await blockRepository.listFor(req.user.id);
  res.json(rows.map((row) => ({ userId: Number(row.id), publicName: row.public_name, avatar: publicAvatar(row) })));
}, 'โหลดรายการที่บล็อกไม่สำเร็จ');

// ไม่มีแถวก็ 204
const remove = asyncHandler(async (req, res) => {
  const blockedId = parseId(req.params.userId);
  const changed = await blockRepository.remove(req.user.id, blockedId);
  await blockNotifier.afterBlockChange(req.user.id, blockedId, { changed });
  res.status(204).end();
}, 'เลิกบล็อกไม่สำเร็จ');

module.exports = { list, remove };

const playerRepository = require('../../db/repositories/playerRepository');
const asyncHandler = require('../middlewares/asyncHandler');

// เปิดให้ทุกคนดูได้ตามเดิม (guest เป็นพลเมืองชั้นหนึ่งของเกมนี้ ห้ามใส่ requireAuth ตรงนี้)
// แต่ "คนที่ล็อกอินแล้ว" กับ "คนที่ไม่ล็อกอิน" ได้ข้อมูลไม่เท่ากัน — คนนอกไม่ได้ URL รูปโปรไฟล์ Google
// `attachUser` วิ่งก่อน route นี้อยู่แล้ว (app.js) จึงอ่าน req.user ได้เลยโดยไม่ต้องต่อท่ออะไรใหม่
const list = asyncHandler(async (req, res) => {
  const leaderboard = await playerRepository.findLeaderboard(20, { viewerIsMember: Boolean(req.user) });
  res.json({ leaderboard });
}, 'ไม่สามารถโหลดตารางคะแนนได้');

module.exports = { list };

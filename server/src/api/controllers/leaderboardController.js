const playerRepository = require('../../db/repositories/playerRepository');
const asyncHandler = require('../middlewares/asyncHandler');

// เปิดให้ทุกคนดูได้ตามเดิม (guest เป็นพลเมืองชั้นหนึ่งของเกมนี้ ห้ามใส่ requireAuth ตรงนี้ — LB-1)
// ทุกคนได้ payload เดียวกัน: ไม่มีด่าน viewerIsMember อีก (LB-6) เพราะไม่มี URL รูป Google ในระบบให้กัน (AV-2)
// ชื่อที่ส่งออกคือ public_name เท่านั้น — ห้ามมี displayName/email (LB-3/LB-4)
const list = asyncHandler(async (req, res) => {
  const leaderboard = await playerRepository.findLeaderboard(20);
  res.json({ leaderboard });
}, 'ไม่สามารถโหลดตารางคะแนนได้');

module.exports = { list };

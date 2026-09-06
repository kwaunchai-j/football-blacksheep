const playerRepository = require('../../db/repositories/playerRepository');
const asyncHandler = require('../middlewares/asyncHandler');

const list = asyncHandler(async (req, res) => {
  const leaderboard = await playerRepository.findLeaderboard();
  res.json({ leaderboard });
}, 'ไม่สามารถโหลดตารางคะแนนได้');

module.exports = { list };

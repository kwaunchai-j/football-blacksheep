const { Router } = require('express');
const leaderboardController = require('../controllers/leaderboardController');

const router = Router();

// สาธารณะ ไม่ต้องมี token (design.md MA-11 · LB-1) — เส้นเดียวที่ผู้เล่นเรียกได้โดยไม่มี Bearer นอกจากทางได้ token
router.get('/', leaderboardController.list);

module.exports = router;

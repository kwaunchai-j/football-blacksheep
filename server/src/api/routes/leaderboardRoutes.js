const { Router } = require('express');
const leaderboardController = require('../controllers/leaderboardController');

const router = Router();

// สาธารณะ — หน้าเกมเรียกดูตารางคะแนนรวมได้เลย
router.get('/', leaderboardController.list);

module.exports = router;

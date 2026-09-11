const { Router } = require('express');
const leaderboardRoutes = require('./leaderboardRoutes');
const entityRoutes = require('./entityRoutes');
const entityPairRoutes = require('./entityPairRoutes');
const quizQuestionRoutes = require('./quizQuestionRoutes');
const authRoutes = require('./authRoutes');
const walletRoutes = require('./walletRoutes');
const adRoutes = require('./adRoutes');
const profileRoutes = require('./profileRoutes');
const frameRoutes = require('./frameRoutes');

// แผนผัง REST API ทั้งหมดของระบบอยู่ในไฟล์นี้ไฟล์เดียว
const router = Router();

router.get('/health', (req, res) => res.json({ status: 'ok', uptime: process.uptime() }));
router.use('/auth', authRoutes);
router.use('/wallet', walletRoutes);
router.use('/ads', adRoutes);
router.use('/profile', profileRoutes);
router.use('/frames', frameRoutes);
router.use('/leaderboard', leaderboardRoutes);
router.use('/entities', entityRoutes);
router.use('/entity-pairs', entityPairRoutes);
router.use('/quiz-questions', quizQuestionRoutes);

module.exports = router;

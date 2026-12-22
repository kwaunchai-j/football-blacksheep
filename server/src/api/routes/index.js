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
const itemRoutes = require('./itemRoutes');
const reportRoutes = require('./reportRoutes');
const adminStatsRoutes = require('./adminStatsRoutes');
const headsupRoutes = require('./headsupRoutes');
const appRoutes = require('./appRoutes');
const { features } = require('../../config/features');
const { env } = require('../../config/env');

// แผนผัง REST API ทั้งหมดของระบบอยู่ในไฟล์นี้ไฟล์เดียว
//
// กติกายืนยันตัวตน (design.md MA-11): **ทุกเส้นต้องมี Bearer token** ยกเว้นเฉพาะ
//   (1) GET /api/health  (2) POST /api/auth/google · /apple (ทางได้ token · /guest เป็นงาน T-1401)  (3) GET /api/leaderboard
//   (4) callback ที่เชื่อด้วยลายเซ็น (SSV · IAP — ยังไม่มี เพิ่มในเฟส 16/18)
//   (5) เส้นแอดมิน (/entities · /entity-pairs · /quiz-questions · /reports · /admin · /headsup/admin) ใช้ ADMIN_KEY ผ่าน requireAdmin ไม่ใช่ Bearer
// การบังคับอยู่ที่ requireAuth ในแต่ละ route (ไม่ใช่ที่นี่) · tests/auth-bearer.test.js วนทุกเส้นของ router นี้
// เทียบกับรายการยกเว้น — เส้นใหม่ที่ลืมใส่ requireAuth จะทำให้เทสต์ล้ม
const router = Router();

// commit = 7 ตัวแรกของ commit ที่ deploy อยู่ (null เมื่อรันบนเครื่อง) — เทียบกับ tag ในตาราง Deploy History (deploy.md §14.7)
router.get('/health', (req, res) => res.json({ status: 'ok', uptime: process.uptime(), commit: env.gitCommit }));
router.use('/auth', authRoutes);
router.use('/app', appRoutes);
// ความสามารถที่ปิดในโหมดปล่อยนี้ **ไม่ถูกเมานต์** → 404 เหมือนเส้นที่ไม่มีอยู่ (design.md RM-4 ก · config/features.js)
// /iap ยังไม่มีโค้ด — เมื่อเพิ่มต้องเมานต์ใต้ features.iap · /frames และ PUT /profile/frame เมานต์ทั้งสองโหมด (RM-17)
if (features.economy) router.use('/wallet', walletRoutes);
if (features.ads) router.use('/ads', adRoutes);
router.use('/profile', profileRoutes);
router.use('/frames', frameRoutes);
if (features.shop) router.use('/items', itemRoutes);
router.use('/reports', reportRoutes);
router.use('/admin', adminStatsRoutes);
if (features.headsup) router.use('/headsup', headsupRoutes);
if (features.leaderboard) router.use('/leaderboard', leaderboardRoutes);
router.use('/entities', entityRoutes);
router.use('/entity-pairs', entityPairRoutes);
router.use('/quiz-questions', quizQuestionRoutes);

module.exports = router;

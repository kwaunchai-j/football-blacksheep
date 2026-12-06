const { Router } = require('express');
const adminStatsController = require('../controllers/adminStatsController');
const requireAdmin = require('../middlewares/requireAdmin');
const { adminLimiter } = require('../middlewares/rateLimiters');

// dashboard แอดมิน — อ่านอย่างเดียว · ไม่มีเส้นของผู้เล่น (ADMIN_KEY ผ่าน requireAdmin ไม่ใช่ Bearer)
const router = Router();

router.use(adminLimiter, requireAdmin);
router.get('/stats', adminStatsController.stats);
router.get('/content-summary', adminStatsController.contentSummary);

module.exports = router;

const { Router } = require('express');
const reportController = require('../controllers/reportController');
const requireAdmin = require('../middlewares/requireAdmin');
const { adminLimiter } = require('../middlewares/rateLimiters');

// รายงานผู้เล่น — ฝั่ง "ดู" เท่านั้น (แอดมิน) · ฝั่ง "กดรายงาน" เป็น socket event reportPlayer (realtime/handlers/reportHandlers.js)
const router = Router();

router.use(adminLimiter, requireAdmin);
router.get('/', reportController.list);
router.post('/:id/review', reportController.review);
router.post('/users/:id/active', reportController.setActive);

module.exports = router;

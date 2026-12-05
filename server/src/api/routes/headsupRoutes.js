const { Router } = require('express');
const headsupController = require('../controllers/headsupController');
const requireAdmin = require('../middlewares/requireAdmin');
const { requireAuth } = require('../middlewares/requireAuth');
const { adminLimiter } = require('../middlewares/rateLimiters');

const router = Router();

// ฝั่งผู้เล่นต้องมี Bearer (design.md MA-11: เปลี่ยนจากสาธารณะเป็นต้องมี token)
router.get('/categories', requireAuth, headsupController.categories);
router.post('/deck', requireAuth, headsupController.deck);

// จัดการหมวดโดยแอดมิน — shared secret เดียวกับ entities/quiz-questions
router.use('/admin', adminLimiter, requireAdmin);
router.get('/admin/categories', headsupController.adminList);
router.post('/admin/categories', headsupController.adminCreate);
router.put('/admin/categories/:id', headsupController.adminUpdate);
router.delete('/admin/categories/:id', headsupController.adminRemove);

module.exports = router;

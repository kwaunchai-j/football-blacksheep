const { Router } = require('express');
const profileController = require('../controllers/profileController');
const { requireAuth } = require('../middlewares/requireAuth');
const { writeLimiter } = require('../middlewares/rateLimiters');

// ทั้งไฟล์ต้องล็อกอิน — guest ไม่มีบัญชีจึงไม่มีรูปโปรไฟล์/กรอบให้ปรับ (เห็นเป็นตัวอักษรแรกเสมอ)
const router = Router();

router.get('/options', requireAuth, profileController.options);
router.put('/name', requireAuth, writeLimiter, profileController.setPublicName);
router.put('/avatar', requireAuth, writeLimiter, profileController.setAvatar);
router.put('/frame', requireAuth, writeLimiter, profileController.setFrame);
router.post('/frames/:code/purchase', requireAuth, writeLimiter, profileController.purchaseFrame);

module.exports = router;

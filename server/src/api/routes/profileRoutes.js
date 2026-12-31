const { Router } = require('express');
const profileController = require('../controllers/profileController');
const { requireAuth } = require('../middlewares/requireAuth');
const { writeLimiter } = require('../middlewares/rateLimiters');
const { features } = require('../../config/features');

// ทั้งไฟล์ต้องมี Bearer (requireAuth) — **guest เป็นบัญชีจริงและผ่านด่านนี้ได้** · ด่านสิทธิ์ตาม account_kind (GA-4) ต้องเช็กต่อเส้นใน controller:
// PUT /name (guest ใช้ได้ตอนร้านปิด) · PUT /avatar · PUT /frame · POST /frames/:code/purchase เป็นของสมาชิกเท่านั้น (requireMember ใน controller · T-1402)
// GET /options อ่านข้อมูลของตัวเอง guest ดูได้
const router = Router();

router.get('/options', requireAuth, profileController.options);
router.put('/name', requireAuth, writeLimiter, profileController.setPublicName);
router.put('/avatar', requireAuth, writeLimiter, profileController.setAvatar);
router.put('/frame', requireAuth, writeLimiter, profileController.setFrame);
// ซื้อกรอบด้วยเหรียญเป็นของร้าน — ร้านปิด = ไม่เมานต์ (404) · PUT /frame ยังเมานต์เพื่อใส่กรอบที่มีอยู่ (RM-4 ก · RM-17)
if (features.shop) router.post('/frames/:code/purchase', requireAuth, writeLimiter, profileController.purchaseFrame);

module.exports = router;

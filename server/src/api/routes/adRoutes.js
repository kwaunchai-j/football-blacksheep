const { Router } = require('express');
const adController = require('../controllers/adController');
const { requireAuth } = require('../middlewares/requireAuth');
const { adRewardLimiter } = require('../middlewares/rateLimiters');

const router = Router();

router.get('/config', adController.config);

// สมาชิก: ได้เหรียญเข้ากระเป๋า
router.post('/rewarded/ticket', adRewardLimiter, requireAuth, adController.issueRewardedTicket);
router.post('/rewarded/claim', adRewardLimiter, requireAuth, adController.claimRewardedTicket);

// guest: ได้สิทธิ์สร้างห้อง 1 ครั้ง (ไม่ต้องล็อกอิน จึงไม่มี requireAuth)
router.post('/guest-room/ticket', adRewardLimiter, adController.issueGuestRoomTicket);
router.post('/guest-room/claim', adRewardLimiter, adController.claimGuestRoomPass);

module.exports = router;

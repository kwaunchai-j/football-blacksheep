const { Router } = require('express');
const adController = require('../controllers/adController');
const { requireAuth } = require('../middlewares/requireAuth');
const { adRewardLimiter } = require('../middlewares/rateLimiters');

const router = Router();

// ต้องมี Bearer ทุกเส้น (design.md MA-11: /config เปลี่ยนจากสาธารณะเป็นต้องมี token) ยกเว้น callback SSV ด้านล่าง
router.get('/config', requireAuth, adController.config);

// callback ของ AdMob — ไม่มี requireAuth โดยเจตนา (MA-11 ข้อ 4 · AD-6): ผู้เรียกคือ Google ไม่ใช่ผู้ใช้ ความน่าเชื่อถือมาจากลายเซ็นเท่านั้น
// ไม่ใส่ adRewardLimiter: ตัวนั้นกำหนดความถี่ต่อ IP ซึ่งอาจบล็อก Google เอง — เพดานความถี่ที่ไม่บล็อก Google ยังเป็นงานค้าง (ดูรายงาน T-1601)
router.get('/admob/ssv', adController.admobSsvCallback);

// ผู้ใช้ที่ล็อกอิน (สมาชิกและ guest): ขอตั๋วก่อนดูโฆษณา แล้ว poll สถานะหลังดูจบ — เหรียญมาจาก SSV callback เท่านั้น (AD-2)
// `POST /rewarded/claim` ถอดแล้ว (T-1602) · poll ไม่ผ่าน adRewardLimiter: limiter นั้นนับรวมกับการขอตั๋วที่ 60 ครั้ง/ชม./IP
// ซึ่งไม่พอสำหรับ poll ถี่ ๆ หลังดูจบ (ตั๋วของคนอื่นเปิดดูไม่ได้ · ยังอยู่ใต้ apiLimiter กว้าง ๆ ของ /api)
router.post('/rewarded/ticket', adRewardLimiter, requireAuth, adController.issueRewardedTicket);
router.get('/rewarded/ticket/:ticket', requireAuth, adController.getRewardedTicketStatus);

module.exports = router;

const { Router } = require('express');
const authController = require('../controllers/authController');
const { requireAuth } = require('../middlewares/requireAuth');
const { authLimiter, appleNonceLimiter, guestCreateLimiter } = require('../middlewares/rateLimiters');

// เส้นที่ "เป็นทางได้ token" ไม่ต้องมี Bearer (design.md MA-11 ข้อ 2): /google · /apple · /apple/nonce [T-1310] · /guest [T-1401]
// ที่เหลือต้องมี Bearer · ไม่มี GET /config แล้ว — แอปฝัง client ID ผ่าน Expo config (MA-7/MA-11)
const router = Router();

// /guest มีเพดานของตัวเอง (GA-3) นับเฉพาะการสร้างบัญชีใหม่ · เมานต์ทั้ง beta และ full (เป็นทางเข้าเล่น)
router.post('/guest', authController.prepareGuestLogin, guestCreateLimiter, authController.guestLogin);
router.post('/google', authLimiter, authController.googleLogin);
// ถังของเส้น nonce แยกจาก authLimiter (MA-8 ข้อ 2) — การออกไม่มีต้นทุนแล้ว และไม่ควรกินโควตาล็อกอินของคนหลัง NAT เดียวกัน
router.post('/apple/nonce', appleNonceLimiter, authController.appleNonce);
router.post('/apple', authLimiter, authController.appleLogin);
router.post('/logout', requireAuth, authController.logout);
router.get('/me', requireAuth, authController.me);

module.exports = router;

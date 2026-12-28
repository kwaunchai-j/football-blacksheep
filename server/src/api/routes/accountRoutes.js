const { Router } = require('express');
const accountController = require('../controllers/accountController');
const { requireAuth } = require('../middlewares/requireAuth');
const { writeLimiter, authLimiter, deletionWebLimiter } = require('../middlewares/rateLimiters');

// ลบบัญชี (design.md §3.21) — ขอลบต้องมี Bearer (ทุกคนรวม guest · ST-14) หรือ deletionToken ของบัญชีที่ถูกปิด (DL-13)
// ยกเลิกและคำขอจากเว็บไม่มี token ใช้งานได้ จึงไม่มี requireAuth: เชื่อ cancelToken / token ของ Google·Apple แทน
const router = Router();

// ทาง deletionToken ไม่ผ่าน requireAuth จึงมีเพดานของตัวเองแบบเดียวกับเส้นยกเลิก
const disabledAccountPath = (req, res, next) => (accountController.usesDeletionToken(req)
  ? authLimiter(req, res, () => accountController.requestDeletionWithToken(req, res, next))
  : next());

router.post('/deletion', disabledAccountPath, requireAuth, writeLimiter, accountController.requestDeletion);
router.post('/deletion/cancel', authLimiter, accountController.cancelDeletion);
router.post('/deletion/web', deletionWebLimiter, accountController.webRequest);

module.exports = router;

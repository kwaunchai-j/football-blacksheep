const { Router } = require('express');
const adminDeletionController = require('../controllers/adminDeletionController');
const requireAdmin = require('../middlewares/requireAdmin');
const { adminLimiter } = require('../middlewares/rateLimiters');

// คำขอลบบัญชีและบัญชีรอลบ (design.md WD-4) — ADMIN_KEY เท่านั้น
const router = Router();

router.use(adminLimiter, requireAdmin);
router.get('/', adminDeletionController.overview);
router.post('/run', adminDeletionController.run);
router.post('/requests/:id/delete', adminDeletionController.deleteRequest);
router.post('/requests/:id/reject', adminDeletionController.rejectRequest);

module.exports = router;

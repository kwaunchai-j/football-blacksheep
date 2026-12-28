const { Router } = require('express');
const blockController = require('../controllers/blockController');
const { requireAuth } = require('../middlewares/requireAuth');
const { writeLimiter } = require('../middlewares/rateLimiters');

// รายการที่บล็อกของตัวเอง (design.md BL-2) — guest ใช้ได้
const router = Router();

router.get('/', requireAuth, blockController.list);
router.delete('/:userId', requireAuth, writeLimiter, blockController.remove);

module.exports = router;

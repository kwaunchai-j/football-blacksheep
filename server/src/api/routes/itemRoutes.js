const { Router } = require('express');
const itemController = require('../controllers/itemController');
const { requireAuth } = require('../middlewares/requireAuth');
const { writeLimiter } = require('../middlewares/rateLimiters');

const router = Router();

// ต้องมี Bearer (design.md MA-11) — แคตตาล็อกต้องรู้ account_kind เพื่อบอกว่าอะไรซื้อได้ (IT-8)
router.get('/', requireAuth, itemController.catalog);
// ต้องมี header Idempotency-Key (design.md IT-3)
router.post('/:code/purchase', writeLimiter, requireAuth, itemController.purchase);

module.exports = router;

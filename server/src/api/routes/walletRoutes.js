const { Router } = require('express');
const walletController = require('../controllers/walletController');
const { requireAuth } = require('../middlewares/requireAuth');

const router = Router();

router.get('/', requireAuth, walletController.summary);
// ประวัติเหรียญ — เจ้าตัวเท่านั้น (design.md CH-1)
router.get('/history', requireAuth, walletController.history);

module.exports = router;

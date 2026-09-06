const { Router } = require('express');
const entityController = require('../controllers/entityController');
const requireAdmin = require('../middlewares/requireAdmin');
const { adminLimiter } = require('../middlewares/rateLimiters');

const router = Router();

router.use(adminLimiter, requireAdmin);
router.get('/', entityController.list);
router.post('/', entityController.create);
router.delete('/:id', entityController.remove);

module.exports = router;

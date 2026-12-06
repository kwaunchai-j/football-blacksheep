const { Router } = require('express');
const entityPairController = require('../controllers/entityPairController');
const requireAdmin = require('../middlewares/requireAdmin');
const { adminLimiter } = require('../middlewares/rateLimiters');

const router = Router();

router.use(adminLimiter, requireAdmin);
router.get('/', entityPairController.list);
router.post('/', entityPairController.create);
router.put('/:id', entityPairController.update);
router.delete('/:id', entityPairController.remove);

module.exports = router;

const { Router } = require('express');
const quizQuestionController = require('../controllers/quizQuestionController');
const requireAdmin = require('../middlewares/requireAdmin');
const { adminLimiter } = require('../middlewares/rateLimiters');

const router = Router();

router.use(adminLimiter, requireAdmin);
router.get('/', quizQuestionController.list);
router.post('/', quizQuestionController.create);
router.put('/:id', quizQuestionController.update);
router.delete('/:id', quizQuestionController.remove);

module.exports = router;

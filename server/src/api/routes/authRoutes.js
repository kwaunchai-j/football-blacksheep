const { Router } = require('express');
const authController = require('../controllers/authController');
const { authLimiter } = require('../middlewares/rateLimiters');

const router = Router();

router.get('/config', authController.config);
router.post('/google', authLimiter, authController.googleLogin);
router.post('/logout', authController.logout);
router.get('/me', authController.me);

module.exports = router;

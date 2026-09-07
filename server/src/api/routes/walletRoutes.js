const { Router } = require('express');
const walletController = require('../controllers/walletController');
const { requireAuth } = require('../middlewares/requireAuth');

const router = Router();

router.get('/', requireAuth, walletController.summary);

module.exports = router;

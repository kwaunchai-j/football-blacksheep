const { Router } = require('express');
const frameController = require('../controllers/frameController');
const { requireAuth } = require('../middlewares/requireAuth');

// แคตตาล็อกกรอบ — ต้องมี Bearer (design.md MA-11: เปลี่ยนจากสาธารณะเป็นต้องมี token — ทุก guest ก็มี token)
// (playerList ส่งมาแค่ frameCode ฝั่ง client ต้องมีตารางแปลง code → รูป/ชื่อ อยู่ในมือ)
// สิ่งที่ "ใครเป็นเจ้าของกรอบไหน" ไม่ได้อยู่ที่นี่ — อยู่ที่ /api/profile/options
const router = Router();

router.get('/', requireAuth, frameController.catalog);

module.exports = router;

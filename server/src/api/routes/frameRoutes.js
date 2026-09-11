const { Router } = require('express');
const frameController = require('../controllers/frameController');

// แคตตาล็อกกรอบแบบสาธารณะ — ไม่ต้องล็อกอิน เพราะ guest ก็ต้องเห็นกรอบของผู้เล่นคนอื่นในห้อง
// (playerList ส่งมาแค่ frameCode ฝั่ง client ต้องมีตารางแปลง code → รูป/ชื่อ อยู่ในมือ)
// สิ่งที่ "ใครเป็นเจ้าของกรอบไหน" ไม่ได้อยู่ที่นี่ — อยู่หลัง requireAuth ที่ /api/profile/options
const router = Router();

router.get('/', frameController.catalog);

module.exports = router;

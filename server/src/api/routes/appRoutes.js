const { Router } = require('express');
const { requireAuth } = require('../middlewares/requireAuth');
const { features, releaseMode } = require('../../config/features');

// GET /api/app/config — แอปรู้โหมดจาก server ไม่ใช่จาก build (design.md RM-8 · plan.md T-2705)
// ต้องมี Bearer (MA-11) · คืนค่าเดียวกับที่ server ใช้ตัดสิน ไม่มีค่าลับ · ไม่รับพารามิเตอร์ใด ๆ จากคำขอ (RM-7)
const router = Router();

router.get('/config', requireAuth, (req, res) => {
  res.json({ releaseMode, features: { ...features } });
});

module.exports = router;

const frameRepository = require('../../db/repositories/frameRepository');
const asyncHandler = require('../middlewares/asyncHandler');

// รายการกรอบที่เปิดใช้งานทั้งหมด พร้อม assetUrl ถ้ามีไฟล์รูปที่อัปโหลดไว้
// owned เป็น false เสมอที่นี่ (ไม่รู้ว่าใครเรียก) — ฝั่งที่ต้องรู้ความเป็นเจ้าของใช้ /api/profile/options
const catalog = asyncHandler(async (req, res) => {
  const frames = await frameRepository.listWithOwnership(null);
  // ตัด owned/ownedVia ทิ้ง — ที่นี่ไม่รู้ว่าใครเรียก ค่าที่ได้จึงเป็น false เสมอและจะทำให้ client เข้าใจผิด
  res.json({
    frames: frames.map((f) => ({
      code: f.code,
      nameTh: f.nameTh,
      source: f.source,
      priceCoins: f.priceCoins,
      rankMin: f.rankMin,
      rankMax: f.rankMax,
      assetUrl: f.assetUrl,
    })),
  });
}, 'โหลดรายการกรอบไม่สำเร็จ');

module.exports = { catalog };

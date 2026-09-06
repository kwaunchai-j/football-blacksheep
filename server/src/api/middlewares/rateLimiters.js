const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const { TooManyRequestsError } = require('../../shared/errors');

// ทุก limiter ในระบบรวมไว้ที่ไฟล์นี้ที่เดียว จะได้เห็นภาพรวมว่าอะไรถูกจำกัดแค่ไหน
//
// หมายเหตุสำคัญเรื่องความถูกต้องของ IP: limiter ทุกตัวนับตาม IP ผู้เรียก
// ถ้า deploy หลัง reverse proxy ต้องตั้ง TRUST_PROXY ให้ตรงจำนวนชั้น (ดู config/env.js)
// ไม่งั้น express จะเห็น IP ของ proxy เหมือนกันหมด = ผู้ใช้ทุกคนใช้โควตาร่วมถังเดียว

function createLimiter({ windowMs, limit, message, keyGenerator }) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator,
    // ส่งต่อให้ errorHandler จัดการ เพื่อให้รูปแบบ response ({ error }) เหมือนกันทั้งระบบ
    handler: (req, res, next) => next(new TooManyRequestsError(message)),
  });
}

// ด่านกว้างๆ ของ /api ทั้งหมด กันยิงถล่มแบบไม่เจาะจง
const apiLimiter = createLimiter({
  windowMs: 5 * 60 * 1000,
  limit: 600,
  message: 'มีคำขอเข้ามาถี่เกินไป กรุณารอสักครู่แล้วลองใหม่',
});

// เข้าสู่ระบบด้วย Google (POST /api/auth/google) — ไม่ใช่ด่านกันเดารหัสผ่านอีกต่อไป (Google เป็นคน
// ตรวจตัวตนแล้วส่ง id token ที่เซ็นมาให้แค่ verify) จำกัดไว้แค่กันยิง verifyIdToken ถล่มเฉยๆ
// ตั้งสูงกว่านี้เพราะเกมปาร์ตี้เล่นกันเป็นกลุ่ม ทุกคนมักอยู่หลัง NAT/WiFi เดียวกัน = IP เดียวกัน
// ถ้าจำกัดแค่ 10 ครั้ง/15 นาทีเหมือนเดิม กลุ่มที่มากกว่า 10 คนจะล็อกอินพร้อมกันไม่ได้ครบทุกคน
const authLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  message: 'พยายามเข้าสู่ระบบบ่อยเกินไป กรุณารอสักครู่แล้วลองใหม่',
});

// หน้าแอดมินใช้ shared secret ตัวเดียว ถ้าไม่จำกัดก็ brute-force ได้เรื่อยๆ
const adminLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  message: 'พยายามเข้าถึงส่วนแอดมินบ่อยเกินไป กรุณารอสักครู่',
});

// สร้างรายการชำระเงิน — จำกัดกันสร้าง charge ค้างเป็นพันรายการ
const paymentLimiter = createLimiter({
  windowMs: 10 * 60 * 1000,
  limit: 20,
  message: 'สร้างรายการชำระเงินถี่เกินไป กรุณารอสักครู่',
});

// ขอตั๋ว/ขึ้นเงินโฆษณา — ด่านแรกกันฟาร์มเหรียญ (ด่านจริงคือโควตารายวันใน adRewardService)
const adRewardLimiter = createLimiter({
  windowMs: 60 * 60 * 1000,
  limit: 60,
  message: 'ขอรับเหรียญจากโฆษณาถี่เกินไป กรุณารอสักครู่',
});

// เปิดห้อง = เสียเหรียญจริง ถ้าปล่อยให้ยิงรัวได้จะหักเหรียญพลาดได้ง่ายตอนเน็ตกระตุก
// ipKeyGenerator จัดการ IPv6 ให้ถูกต้อง (นับเป็น /64 ไม่ใช่รายที่อยู่) — อย่าเขียน req.ip เองตรงๆ
const roomCreateLimiter = createLimiter({
  windowMs: 60 * 1000,
  limit: 10,
  message: 'สร้างห้องถี่เกินไป กรุณารอสักครู่',
  keyGenerator: (req) => (req.user ? `user:${req.user.id}` : ipKeyGenerator(req.ip)),
});

module.exports = {
  apiLimiter,
  authLimiter,
  adminLimiter,
  paymentLimiter,
  adRewardLimiter,
  roomCreateLimiter,
};

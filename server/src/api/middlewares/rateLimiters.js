const { rateLimit } = require('express-rate-limit');
const { TooManyRequestsError } = require('../../shared/errors');

// ทุก limiter ในระบบรวมไว้ที่ไฟล์นี้ที่เดียว จะได้เห็นภาพรวมว่าอะไรถูกจำกัดแค่ไหน
//
// หมายเหตุสำคัญเรื่องความถูกต้องของ IP: limiter ทุกตัวนับตาม IP ผู้เรียก
// ถ้า deploy หลัง reverse proxy ต้องตั้ง TRUST_PROXY ให้ตรงจำนวนชั้น (ดู config/env.js)
// ไม่งั้น express จะเห็น IP ของ proxy เหมือนกันหมด = ผู้ใช้ทุกคนใช้โควตาร่วมถังเดียว

/**
 * @param {{ windowMs: number, limit: number, message: string, keyGenerator?: (req: any) => string }} options
 */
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

// ปรับแต่งโปรไฟล์ (เปลี่ยนรูป/ใส่กรอบ/ซื้อกรอบ) — เป็นการเขียน DB ที่ผู้ใช้กดเองได้ไม่จำกัด
// ตั้งไว้หลวมพอให้กดเล่นเลือกกรอบไปมาได้จริง แต่ยังกันสคริปต์ยิงรัวเขียนทับ users ทั้งวัน
// การซื้อกรอบมีด่านจริงอยู่แล้วที่ยอดเหรียญ + PK ของ user_frames อันนี้เป็นแค่ด่านหน้า
const writeLimiter = createLimiter({
  windowMs: 5 * 60 * 1000,
  limit: 120,
  message: 'ปรับแต่งโปรไฟล์ถี่เกินไป กรุณารอสักครู่',
});

// การสร้างห้องไม่ได้อยู่ที่นี่: มันเกิดบน socket ไม่ใช่ HTTP route — เพดานของมันอยู่ที่ realtime/rateLimit.js
// (เคยมี roomCreateLimiter เขียนไว้ตรงนี้แต่ไม่เคยถูกใช้เลย เพราะ express ครอบช่องทาง socket ไม่ได้)

module.exports = {
  apiLimiter,
  authLimiter,
  adminLimiter,
  paymentLimiter,
  adRewardLimiter,
  writeLimiter,
};

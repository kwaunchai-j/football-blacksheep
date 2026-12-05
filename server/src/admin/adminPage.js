const path = require('path');
const express = require('express');
// helmet ประกาศชนิดแบบ ESM ทำให้ tsc มองว่า require() ได้ namespace ที่เรียกไม่ได้ — ตัดชนิดที่จุดเดียวเหมือน app.js
/** @type {any} */
const helmet = require('helmet');

// หน้าแอดมิน /admin (design.md MA-15 · M-23 · plan.md T-2401) — **ข้อยกเว้นเดียวของ MA-10** ที่ server เสิร์ฟไฟล์ static
// ไฟล์อยู่ที่ server/admin/ (แยกจาก client/ — ไม่เสิร์ฟ client/dist และไม่ย้อนการถอดของ T-1307)
//
// กติกา:
//   · เสิร์ฟเฉพาะ /admin (หน้า) และ /admin/<ไฟล์ใน server/admin/> — ไม่มี /admin.html · ไม่มีไฟล์นอกโฟลเดอร์นั้น
//   · CSP เข้มของหน้านี้เอง แยกจาก CSP ของ /api (helmet ทั้งชุดใน app.js): ไม่มี 'unsafe-inline' ไม่มีโดเมนภายนอก
//     สคริปต์/สไตล์ต้องเป็นไฟล์ของ origin เดียวกัน · เรียก API ได้เฉพาะ origin เดียวกัน (connect-src 'self')
//   · หน้าเป็น static ล้วน ไม่มีความลับในไฟล์ — ADMIN_KEY ผู้ดูแลพิมพ์เองแล้วอยู่ใน sessionStorage (T-2402 · TP-M23 ข้อ 3)
//   · เส้น API ที่หน้านี้เรียกยังเป็น requireAdmin (x-admin-key) เหมือนเดิม — Bearer ของผู้เล่นไม่ใช่ทางผ่าน (MA-11)
const ADMIN_DIR = path.join(__dirname, '..', '..', 'admin');

// ไม่ใช้ useDefaults: ตั้งทุก directive เอง ไม่รับ directive ที่ helmet เพิ่มในรุ่นถัดไปโดยไม่รู้ตัว
// ไม่ใส่ upgrade-insecure-requests เพราะ dev รันบน http://localhost — การบังคับ HTTPS เป็นเรื่องของ proxy/HSTS ตอน deploy
const ADMIN_CSP_DIRECTIVES = {
  defaultSrc: ["'none'"],
  scriptSrc: ["'self'"],
  styleSrc: ["'self'"],
  imgSrc: ["'self'"],
  connectSrc: ["'self'"],
  baseUri: ["'none'"],
  formAction: ["'none'"], // ถ้า JS ไม่ทำงาน ฟอร์มกรอกคีย์ส่งไปไหนไม่ได้ — คีย์ไม่มีทางไปอยู่ใน URL
  frameAncestors: ["'none'"],
  objectSrc: ["'none'"],
};

function createAdminPageRouter() {
  const router = express.Router();

  // helmet ของหน้านี้เอง (CSP + header อื่นตาม default) — app.js เมานต์ router นี้ก่อน helmet ทั่วไป
  // จึงไม่มี CSP สองชุดทับกัน
  router.use(helmet({ contentSecurityPolicy: { useDefaults: false, directives: ADMIN_CSP_DIRECTIVES } }));
  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  router.get('/', (req, res, next) => {
    res.sendFile('index.html', { root: ADMIN_DIR, dotfiles: 'deny' }, (err) => (err ? next(err) : undefined));
  });

  // ไฟล์ประกอบ (css/js) — ไม่มี index (ให้ GET / ข้างบนเป็นทางเดียวของหน้า) · ไม่ redirect · ไม่ตอบไฟล์ที่ขึ้นต้นด้วยจุด
  router.use(express.static(ADMIN_DIR, { index: false, redirect: false, dotfiles: 'ignore', fallthrough: true, maxAge: 0 }));

  return router;
}

module.exports = { createAdminPageRouter, ADMIN_CSP_DIRECTIVES, ADMIN_DIR };

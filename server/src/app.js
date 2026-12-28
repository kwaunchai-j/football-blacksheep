const express = require('express');
// helmet ประกาศชนิดไว้แบบ ESM (default export) ทำให้ tsc มองว่า require() ได้ namespace ที่เรียกไม่ได้
// ทั้งที่ตัว CJS จริงคือฟังก์ชัน — เป็นปัญหาของ declaration ไม่ใช่ของโค้ดนี้ จึงตัดชนิดทิ้งที่จุดเดียว
/** @type {any} */
const helmet = require('helmet');
const apiRoutes = require('./api/routes');
const { apiLimiter } = require('./api/middlewares/rateLimiters');
const { notFoundHandler, errorHandler } = require('./api/middlewares/errorHandler');
const { env } = require('./config/env');
const { createAdminPageRouter } = require('./admin/adminPage');
const { createWebAppRouter } = require('./web/webApp');
const { createPublicPagesRouter } = require('./pages/publicPages');
const logger = require('./shared/logger');
const { limitBodyChunks } = require('./shared/httpLimits');

// สร้าง express app (ไม่ listen เอง) — ทำให้เอาไปทดสอบด้วย supertest ได้โดยไม่ต้องเปิดพอร์ตจริง
//
// server นี้เป็น API ให้แอปมือถือ (design.md MA-1/MA-10 · T-1307) — **ไม่เสิร์ฟหน้าเว็บของผู้เล่น**:
//   - ไม่เสิร์ฟ client/dist (CLIENT_DIST_DIR ถูกถอด) · ไม่มี CSP/COOP ที่ปรับให้ปุ่ม Google Sign-In บนเว็บหรือ AdSense
//     (แอป native ไม่ใช้ Google Identity Services ของเว็บ และ AdSense ถูกแทนด้วย AdMob — DA-3)
//   - ไม่มี CORS: แอป native ไม่ผ่าน CORS ของเบราว์เซอร์ (CORS_ORIGIN ถูกถอด) · ไม่มี cookie parser: auth เป็น Bearer (MA-4)
// ข้อยกเว้นของ MA-10 คือหน้าแอดมิน /admin (MA-15 · T-2401) — ไฟล์ static ชุดเล็กใน server/admin/ แยกจาก client/
// มี CSP เข้มของมันเอง (admin/adminPage.js) ซึ่งเมานต์ก่อน helmet ทั่วไปด้านล่าง เพื่อไม่ให้ CSP สองชุดทับกัน
// และแอปรุ่นเว็บ (web/webApp.js · ผู้ใช้สั่ง 2026-12-27) — ปิดจนกว่าจะตั้ง WEB_APP_DIR · ไม่แตะ /api /admin /socket.io
function createApp() {
  const app = express();

  // ต้องตั้งก่อน middleware ที่อ่าน req.ip ทุกตัว (rate limiter, ตั๋วโฆษณาที่บันทึก IP)
  // ค่าเริ่มต้น 0 = ไม่เชื่อ X-Forwarded-For เลย ปลอดภัยเมื่อรันตรงๆ ไม่มี proxy หน้า
  // (ถ้าเชื่อทั้งที่ไม่มี proxy ใครก็ปลอม header นี้เพื่อหนี rate limit ได้)
  // ตั้ง TRUST_PROXY ให้เท่าจำนวนชั้น proxy จริงตอน deploy ไม่งั้น limiter จะเห็น IP ของ proxy
  // เหมือนกันหมด = ผู้ใช้ทุกคนใช้โควตาถังเดียวกัน
  app.set('trust proxy', env.trustProxy);

  // ต้องมาก่อน middleware อื่นทุกตัว โดยเฉพาะตัวอ่าน body — ปิดสายที่หั่น body เป็นชิ้นจิ๋ว (security.md #79)
  app.use(limitBodyChunks);

  // หน้าแอดมิน: ต้องมาก่อน helmet() ทั่วไป — router นี้ตั้ง header ชุดของตัวเอง (CSP เข้มและแยกจากของ /api)
  app.use('/admin', createAdminPageRouter());

  // /privacy · /account/delete (design.md WD-1 · PP-1): ก่อนแอปรุ่นเว็บ (ไม่งั้น SPA กลืน) และก่อน helmet() ทั่วไป (CSP ของตัวเอง)
  app.use(createPublicPagesRouter());

  // แอปรุ่นเว็บ: ต้องมาก่อน helmet() ทั่วไปเช่นกัน (CSP ของตัวเอง)
  if (env.webAppDir) {
    const webApp = createWebAppRouter({ dir: env.webAppDir, googleSignIn: env.webGoogleSignIn });
    if (webApp) app.use(webApp);
    else logger.warn(`WEB_APP_DIR=${env.webAppDir} ไม่มี index.html — ไม่เสิร์ฟหน้าเว็บ (สร้างด้วย npm run export:web -w mobile)`);
  }

  // header ความปลอดภัยตามค่า default ของ helmet ทั้งชุด (สำหรับ /api) — ไม่ผ่อนอะไรให้หน้าเว็บอีกต่อไป
  // (เดิมต้องผ่อน COOP เป็น same-origin-allow-popups และเปิดโดเมน Google/AdSense ใน CSP — เหตุของเว็บทั้งหมด ถอดแล้ว)
  app.use(helmet());

  app.use(express.json());

  // REST API ทั้งหมดอยู่ใต้ /api · ด่านกว้างกันยิงถล่มแบบไม่เจาะจง route ที่มี limiter ของตัวเอง
  // (เช่น authLimiter/adminLimiter) ยังทำงานซ้อนทับต่อไป
  // การยืนยันตัวตนอยู่ที่ requireAuth ในแต่ละ route (MA-11) — ไม่มี middleware กลางที่อ่าน token ให้ทุกคำขอ
  app.use('/api', apiLimiter, apiRoutes);
  app.use(notFoundHandler);

  app.use(errorHandler);
  return app;
}

module.exports = createApp;

const fs = require('fs');
const express = require('express');
const cors = require('cors');
// helmet ประกาศชนิดไว้แบบ ESM (default export) ทำให้ tsc มองว่า require() ได้ namespace ที่เรียกไม่ได้
// ทั้งที่ตัว CJS จริงคือฟังก์ชัน — เป็นปัญหาของ declaration ไม่ใช่ของโค้ดนี้ จึงตัดชนิดทิ้งที่จุดเดียว
/** @type {any} */
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const apiRoutes = require('./api/routes');
const { attachUser } = require('./api/middlewares/requireAuth');
const { apiLimiter } = require('./api/middlewares/rateLimiters');
const { notFoundHandler, errorHandler } = require('./api/middlewares/errorHandler');
const { env } = require('./config/env');
const logger = require('./shared/logger');

// สร้าง express app (ไม่ listen เอง) — ทำให้เอาไปทดสอบด้วย supertest ได้โดยไม่ต้องเปิดพอร์ตจริง
function createApp() {
  const app = express();

  // ต้องตั้งก่อน middleware ที่อ่าน req.ip ทุกตัว (rate limiter, ตั๋วโฆษณาที่บันทึก IP)
  // ค่าเริ่มต้น 0 = ไม่เชื่อ X-Forwarded-For เลย ปลอดภัยเมื่อรันตรงๆ ไม่มี proxy หน้า
  // (ถ้าเชื่อทั้งที่ไม่มี proxy ใครก็ปลอม header นี้เพื่อหนี rate limit ได้)
  // ตั้ง TRUST_PROXY ให้เท่าจำนวนชั้น proxy จริงตอน deploy ไม่งั้น limiter จะเห็น IP ของ proxy
  // เหมือนกันหมด = ผู้ใช้ทุกคนใช้โควตาถังเดียวกัน
  app.set('trust proxy', env.trustProxy);

  // crossOriginEmbedderPolicy/crossOriginResourcePolicy ปิดไว้ เพราะเสิร์ฟรูป/ไฟล์ static ให้หน้าอื่น embed ได้ปกติ
  // CSP default ของ helmet (script-src/connect-src/frame-src 'self') บล็อกปุ่ม Google Sign-In
  // (สคริปต์ accounts.google.com/gsi/client + XHR + iframe ยืนยันตัวตนของมัน) ต้องเปิดเฉพาะโดเมนนี้เพิ่ม
  //
  // COOP ต้องเป็น same-origin-allow-popups ห้ามใช้ค่า default ของ helmet (same-origin):
  // ปุ่ม Google Sign-In เปิด popup ไป accounts.google.com แล้วส่ง id_token กลับด้วย
  // window.opener.postMessage — COOP: same-origin ตัดสาย opener ของ popup ข้ามโดเมนทิ้ง ทำให้ opener
  // เป็น null ฝั่ง Google โยน "Cannot read properties of null (reading 'postMessage')" ที่หน้า
  // accounts.google.com/gsi/transform แล้วค้างเป็นหน้าขาวถาวร โดยที่ฝั่งเราไม่เห็น error อะไรเลย
  // same-origin-allow-popups ยังกันหน้าอื่นเปิดเราแล้วถือ opener ไว้เหมือนเดิม ต่างกันแค่ popup ที่เราเปิดเอง
  app.use(
    helmet({
      crossOriginEmbedderPolicy: false,
      crossOriginResourcePolicy: false,
      crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
      contentSecurityPolicy: {
        // ต้องใช้ชื่อ directive แบบ dash-case ให้ตรงกับที่ getDefaultDirectives() คืนมา
        // (ผสม scriptSrc แบบ camelCase เข้าไปด้วยจะกลายเป็นคนละ key แล้ว helmet โยน "duplicate directive")
        directives: {
          ...helmet.contentSecurityPolicy.getDefaultDirectives(),
          'script-src': ["'self'", 'https://accounts.google.com'],
          'connect-src': ["'self'", 'https://accounts.google.com'],
          'frame-src': ["'self'", 'https://accounts.google.com'],
          // รูปโปรไฟล์จากบัญชี Google เสิร์ฟจาก lh3..lh6.googleusercontent.com (โฮสต์เปลี่ยนได้รายบัญชี)
          // ค่า default ของ helmet คือ 'self' data: เท่านั้น — ถ้าไม่เปิดตรงนี้ <img> ของอวาตาร์
          // จะถูกบล็อกเงียบๆ ทุกใบ เห็นเป็นตัวอักษรแรกไปทั้งระบบโดยไม่มี error ที่ฝั่ง server เลย
          'img-src': ["'self'", 'data:', 'https://*.googleusercontent.com'],
        },
      },
    })
  );

  if (env.corsOrigins.length > 0) {
    app.use(cors({ origin: env.corsOrigins, credentials: true }));
  }
  app.use(express.json());
  app.use(cookieParser());
  app.use(attachUser);

  // REST API ทั้งหมดอยู่ใต้ /api — ที่เหลือเป็นไฟล์ static ของ frontend
  // ด่านกว้างกันยิงถล่มแบบไม่เจาะจง route ที่มี limiter ของตัวเอง (เช่น authLimiter/adminLimiter) ยังทำงานซ้อนทับต่อไป
  app.use('/api', apiLimiter, apiRoutes);
  app.use('/api', notFoundHandler);

  serveClientBuild(app);

  app.use(errorHandler);
  return app;
}

// deploy จริงเสิร์ฟ frontend ที่ build แล้วจากโดเมนเดียวกับ API
// ตอน dev ปกติจะไม่มีโฟลเดอร์นี้ (ใช้ vite dev server แทน แล้ว proxy /api กับ /socket.io มาที่นี่)
function serveClientBuild(app) {
  if (!fs.existsSync(env.clientDistDir)) {
    logger.warn(`ยังไม่มีไฟล์ build ของ frontend ที่ ${env.clientDistDir} (รัน "npm run build" ก่อน deploy)`);
    return;
  }
  app.use(express.static(env.clientDistDir));
}

module.exports = createApp;

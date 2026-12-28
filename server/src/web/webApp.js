const fs = require('fs');
const path = require('path');
const express = require('express');
// helmet ประกาศชนิดแบบ ESM ทำให้ tsc มองว่า require() ได้ namespace ที่เรียกไม่ได้ — ตัดชนิดที่จุดเดียวเหมือน app.js
/** @type {any} */
const helmet = require('helmet');

// แอปผู้เล่นรุ่นเว็บ — ไฟล์ที่ `npm run export:web -w mobile` สร้าง (mobile/dist) ส่งจาก origin เดียวกับ API
// (ผู้ใช้สั่ง 2026-12-27 · เปลี่ยนจาก MA-10 ที่ให้ server ไม่เสิร์ฟหน้าเว็บของผู้เล่น)
//
//   · **ปิดเป็นค่าตั้งต้น** — เปิดด้วย WEB_APP_DIR · ไม่ตั้ง/ไม่มี index.html = server ทำงานเหมือนเดิมทุกอย่าง
//   · origin เดียวกัน จึงยังไม่มี CORS และยังไม่มี cookie (auth เป็น Bearer — MA-4)
//   · ไม่แตะ /api · /admin · /socket.io และ header ของเส้นเหล่านั้น — router นี้ทำงานเฉพาะคำขอที่เป็นของเว็บ
//   · CSP ของหน้าเว็บเอง: script มาจาก origin เดียวกันเท่านั้น (ด่านกัน XSS อ่าน token ใน localStorage)
//     style ต้องมี 'unsafe-inline' เพราะ react-native-web และ expo-font ใส่ <style> ตอนรัน
//   · WEB_GOOGLE_SIGNIN=true จึงผ่อนให้ accounts.google.com (ปุ่ม Google Identity Services) — ไม่เปิด = ไม่มีโดเมนภายนอกเลย

const GSI = 'https://accounts.google.com/gsi/';

function webCspDirectives({ googleSignIn }) {
  const google = (value) => (googleSignIn ? [value] : []);
  return {
    defaultSrc: ["'none'"],
    scriptSrc: ["'self'", ...google(`${GSI}client`)],
    styleSrc: ["'self'", "'unsafe-inline'", ...google(`${GSI}style`)],
    imgSrc: ["'self'", 'data:', 'blob:'], // blob: = รูปที่โหลดด้วย Bearer (mobile/src/components/AuthImage.web.tsx)
    fontSrc: ["'self'"],
    connectSrc: ["'self'", ...google(GSI)],
    frameSrc: googleSignIn ? [GSI] : ["'none'"],
    manifestSrc: ["'self'"],
    baseUri: ["'none'"],
    formAction: ["'none'"],
    frameAncestors: ["'none'"],
    objectSrc: ["'none'"],
  };
}

// เส้นของระบบที่หน้าเว็บห้ามบัง — เทียบแบบไม่สนตัวพิมพ์เหมือน router ของ express
const RESERVED = /^\/(api|admin|socket\.io|account|privacy)(\/|$)/i; // account · privacy = หน้าสาธารณะของ server (design.md WD-1)

function createWebAppRouter({ dir, googleSignIn = false }) {
  const router = express.Router();
  const indexFile = path.join(dir, 'index.html');
  if (!fs.existsSync(indexFile)) return null;

  router.use((req, res, next) => {
    if ((req.method !== 'GET' && req.method !== 'HEAD') || RESERVED.test(req.path)) return next('router');
    next();
  });

  // header ของหน้าเว็บ — ถ้าจบด้วย next() (ไม่มีไฟล์) helmet ชุดทั่วไปใน app.js ตั้งทับอีกครั้ง
  router.use(
    helmet({
      contentSecurityPolicy: { useDefaults: false, directives: webCspDirectives({ googleSignIn }) },
      // ปุ่ม Google ต้องคุยกับ popup ของมันได้และต้องเห็น origin ของหน้า
      ...(googleSignIn
        ? { crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' }, referrerPolicy: { policy: 'strict-origin-when-cross-origin' } }
        : {}),
    }),
  );

  router.get('/web-config.json', (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json({ googleSignIn });
  });

  // ชื่อไฟล์ใต้ /_expo/static/ มี hash ของเนื้อหา → cache ยาวได้ · ที่เหลือ (รวม index.html) ต้องถามใหม่ทุกครั้ง
  router.use(
    express.static(dir, {
      index: false,
      redirect: false,
      dotfiles: 'ignore',
      fallthrough: true,
      setHeaders(res, file) {
        const hashed = path.relative(dir, file).split(path.sep).join('/').startsWith('_expo/static/');
        res.setHeader('Cache-Control', hashed ? 'public, max-age=31536000, immutable' : 'no-cache');
      },
    }),
  );

  // SPA: path ของจอ (/lobby, /headsup …) ได้ index.html — รีเฟรชแล้วแอปกลับมาได้ · ขอไฟล์ที่ไม่มี (มีนามสกุล) = 404 ตามปกติ
  router.use((req, res, next) => {
    if (path.extname(req.path) || !req.accepts('html')) return next();
    res.set('Cache-Control', 'no-cache');
    res.sendFile('index.html', { root: dir }, (err) => (err ? next(err) : undefined));
  });

  return router;
}

module.exports = { createWebAppRouter, webCspDirectives };

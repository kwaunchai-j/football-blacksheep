const path = require('path');
const express = require('express');
// helmet ประกาศชนิดแบบ ESM ทำให้ tsc มองว่า require() ได้ namespace ที่เรียกไม่ได้ — ตัดชนิดที่จุดเดียวเหมือน app.js
/** @type {any} */
const helmet = require('helmet');
const { env } = require('../config/env');
const logger = require('../shared/logger');
const { isPublicPagesReady } = require('./privacyConfig');
const { DRAFT_LABEL, DELAY_NOTE, CHANGE_MIND_NOTE, reportTextNote, privacySections } = require('./privacyContent');
const { parseRetentionDays } = require('../db/reportRetention');

// หน้าเว็บสาธารณะ (design.md WD-1 · PP-1): GET /privacy · GET /account/delete — เปิดได้โดยไม่ต้องติดตั้งแอป ไม่ต้องมี token
// app.js เมานต์ก่อน router ของแอปรุ่นเว็บและ helmet ทั่วไป · header/CSP ตั้งเฉพาะ path ของหน้านี้ คำขออื่นผ่านไปโดยไม่ถูกแตะ
// CSP ผ่อนให้โดเมน Google/Apple **เฉพาะหน้าขอลบ** และเฉพาะวิธีที่ตั้งค่าไว้ · ไม่มี inline script/style
const STATIC_DIR = path.join(__dirname, '..', '..', 'pages'); // สคริปต์ฝั่งเบราว์เซอร์อยู่นอก src/ แบบเดียวกับ server/admin/
const GSI = 'https://accounts.google.com/gsi/';
const APPLE_ID = 'https://appleid.apple.com';
const APPLE_SCRIPT = 'https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/en_US/appleid.auth.js';

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const loginConfig = () => ({
  google: env.deletionWeb.googleWebClientId,
  apple: env.deletionWeb.appleServicesId,
});

function pageCsp({ google = false, apple = false } = {}) {
  return {
    defaultSrc: ["'none'"],
    scriptSrc: ["'self'", ...(google ? [`${GSI}client`] : []), ...(apple ? ['https://appleid.cdn-apple.com'] : [])],
    styleSrc: ["'self'", ...(google ? [`${GSI}style`] : [])],
    imgSrc: ["'self'"],
    connectSrc: ["'self'", ...(google ? [GSI] : []), ...(apple ? [APPLE_ID] : [])],
    frameSrc: google || apple ? [...(google ? [GSI] : []), ...(apple ? [APPLE_ID] : [])] : ["'none'"],
    baseUri: ["'none'"],
    formAction: ["'none'"],
    frameAncestors: ["'none'"],
    objectSrc: ["'none'"],
  };
}

// helmet สร้างต่อคำขอเพราะค่าตั้งของวิธีล็อกอินอ่านจาก env (เทสต์สลับได้) · ต้นทุนเล็กและหน้านี้ถูกเรียกน้อย
const secureHeaders = (pick) => (req, res, next) => {
  const login = pick();
  const popups = Boolean(login.google || login.apple);
  res.set('Cache-Control', 'no-store');
  helmet({
    contentSecurityPolicy: { useDefaults: false, directives: pageCsp(login) },
    // หน้าต่างล็อกอินของ Google/Apple ต้องคุยกับหน้านี้ได้และต้องเห็น origin
    ...(popups
      ? { crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' }, referrerPolicy: { policy: 'strict-origin-when-cross-origin' } }
      : {}),
  })(req, res, next);
};

function document(title, body, { bodyAttributes = '', scripts = [] } = {}) {
  return `<!DOCTYPE html>
<html lang="th">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<link rel="stylesheet" href="/account/pages.css">
${scripts.map((src) => `<script src="${escapeHtml(src)}" defer></script>`).join('\n')}
</head>
<body${bodyAttributes}>
<main>
${body}
</main>
</body>
</html>
`;
}

const draftBanner = `<p class="draft">${escapeHtml(DRAFT_LABEL)}</p>`;

// จำนวนวันที่ตัวกวาดใช้จริง (env เดียวกัน) · ค่าผิดรูป = ไม่ล้าง → null
function reportTextDays() {
  try {
    return parseRetentionDays(process.env.REPORT_CONTEXT_RETENTION_DAYS);
  } catch {
    return null;
  }
}

function privacyPage() {
  const sections = privacySections({ ...env.privacy, reportTextDays: reportTextDays() })
    .map((s) => `<h2>${escapeHtml(s.title)}</h2>\n<ul>\n${s.items.map((i) => `<li>${escapeHtml(i)}</li>`).join('\n')}\n</ul>`)
    .join('\n');
  return document('นโยบายความเป็นส่วนตัว · FUTDiva', `${draftBanner}\n<h1>นโยบายความเป็นส่วนตัว · FUTDiva</h1>\n${sections}\n<p><a href="/account/delete">ขอลบบัญชี</a></p>`);
}

function deletePage() {
  const login = loginConfig();
  const email = escapeHtml(env.privacy.contactEmail);
  // WD-2: ผูก Apple ถูกตัดตอนส่งคำขอ (DL-4) ไม่ใช่ตอนลบ — ต้องบอกก่อนกดส่ง
  const appleNotice = login.apple
    ? '<p><strong>ถ้ายืนยันด้วย Apple การผูกบัญชีกับ Apple จะถูกตัดทันทีที่ส่งคำขอ</strong> ก่อนที่บัญชีจะถูกลบ และยังถูกตัดแม้คำขอถูกปฏิเสธ (กรณีนั้นบัญชียังอยู่ เข้าด้วย Apple ในแอปใหม่ได้)</p>\n'
    : '';
  const signIn = login.google || login.apple
    ? `${appleNotice}<p><label><input type="checkbox" id="confirm"> ฉันต้องการลบบัญชี FUTDiva ของฉัน และเข้าใจว่ากู้คืนไม่ได้</label></p>
<div id="login" hidden>
<p>ยืนยันว่าเป็นเจ้าของบัญชีด้วยวิธีเดียวกับที่ใช้เข้าเกม</p>
${login.google ? '<div id="google-button"></div>' : ''}
${login.apple ? '<p><button type="button" id="apple-button" disabled>ดำเนินการต่อด้วย Apple</button></p>' : ''}
</div>
<p id="status" role="status"></p>
<noscript><p>หน้านี้ต้องเปิด JavaScript เพื่อยืนยันตัวตน</p></noscript>`
    : `<p>ตอนนี้ยังส่งคำขอผ่านหน้านี้ไม่ได้ ลบบัญชีได้จากในแอป หรือติดต่อ ${email}</p>`;
  const body = `${draftBanner}
<h1>ขอลบบัญชี FUTDiva</h1>
<p>สำหรับบัญชีที่เข้าด้วย Google หรือ Apple · เราลบภายใน 30 วันนับจากวันที่ได้รับคำขอ</p>
<ul>
<li>ลบ: บัญชี ชื่อ รูป อีเมล กรอบและของในเกม เหรียญ สถิติ และรายการบล็อก</li>
<li>เก็บ: รายงานผู้เล่นโดยตัดตัวตนออก · ${escapeHtml(reportTextNote(reportTextDays()))}</li>
</ul>
<p>${escapeHtml(DELAY_NOTE)}</p>
<p>${escapeHtml(CHANGE_MIND_NOTE)}</p>
<p>ถ้ายังมีแอปอยู่ ลบจากในแอปได้เลย</p>
<p><strong>บัญชี guest</strong> ส่งคำขอจากหน้านี้ไม่ได้ ต้องลบจากในแอป · ถ้าลบแอปไปแล้ว ข้อมูล guest ยังอยู่ในระบบและขอลบเองไม่ได้ ระบบไม่ลบ guest ให้อัตโนมัติ</p>
${signIn}
<p><a href="/privacy">นโยบายความเป็นส่วนตัว</a> · ติดต่อ ${email}</p>`;
  const scripts = [
    ...(login.google ? [`${GSI}client`] : []),
    ...(login.apple ? [APPLE_SCRIPT] : []),
    ...(login.google || login.apple ? ['/account/delete.js'] : []),
  ];
  const bodyAttributes = ` data-google-client-id="${escapeHtml(login.google)}" data-apple-services-id="${escapeHtml(login.apple)}" data-apple-redirect-uri="${escapeHtml(env.deletionWeb.appleRedirectUri)}"`;
  return document('ขอลบบัญชี · FUTDiva', body, { bodyAttributes, scripts });
}

let warnedNotReady = false; // เตือนครั้งเดียวต่อการบูต — หน้าสาธารณะใครยิงกี่ครั้งก็ได้ ไม่ให้ log ท่วม

const sendPage = (render) => (req, res) => {
  if (!isPublicPagesReady()) {
    if (!warnedNotReady) logger.warn(`${req.path}: ยังไม่ได้ตั้ง PRIVACY_DEVELOPER_NAME / PRIVACY_CONTACT_EMAIL — ตอบ 503`);
    warnedNotReady = true;
    return res.status(503).type('html').send(document('ยังไม่พร้อม · FUTDiva', '<h1>ยังไม่พร้อม</h1>\n<p>หน้านี้ยังไม่เปิดให้ใช้งาน</p>'));
  }
  return res.type('html').send(render());
};

const sendStatic = (file) => (req, res, next) => {
  res.sendFile(file, { root: STATIC_DIR }, (err) => (err ? next(err) : undefined));
};

function createPublicPagesRouter() {
  const router = express.Router();
  const noLogin = secureHeaders(() => ({}));
  const withLogin = secureHeaders(() => (isPublicPagesReady() ? loginConfig() : {}));
  router.get('/privacy', noLogin, sendPage(privacyPage));
  router.get('/account/delete', withLogin, sendPage(deletePage));
  router.get('/account/pages.css', noLogin, sendStatic('pages.css'));
  router.get('/account/delete.js', noLogin, sendStatic('delete-account.js'));
  return router;
}

module.exports = { createPublicPagesRouter, pageCsp };

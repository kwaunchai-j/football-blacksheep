// สร้างไฟล์เว็บของแอปลง mobile/dist (`npm run export:web -w mobile`) — server ส่งไฟล์ให้เมื่อตั้ง WEB_APP_DIR=mobile/dist
// ค่าตั้งของแอป (APP_ENV · client ID ของ Google) อ่านจาก eas.json profile `preview` ชุดเดียวกับที่ build แอป · ตั้ง env เองทับได้
// API_BASE_URL ที่ฝังไว้ไม่ถูกใช้บนเว็บ (src/config/apiBase.web.ts เรียกที่ origin ของหน้าเสมอ)
/* global __dirname */
const { spawnSync } = require('node:child_process');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const { env: profile } = require(path.join(root, 'eas.json')).build.preview;

const result = spawnSync('npx', ['expo', 'export', '--platform', 'web', '--output-dir', 'dist', '--clear', ...process.argv.slice(2)], {
  cwd: root,
  stdio: 'inherit',
  shell: process.platform === 'win32', // npx เป็น .cmd บน Windows
  env: { ...profile, ...process.env },
});
process.exit(result.status ?? 1);

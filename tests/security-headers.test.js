// T-1307 (design.md MA-10 · MA-1) — server เป็น API ให้แอปมือถือ ไม่เสิร์ฟหน้าเว็บของผู้เล่นอีก
//
// เดิมไฟล์นี้ตรึง COOP same-origin-allow-popups + CSP ที่เปิด accounts.google.com ไว้ให้ปุ่ม Google Sign-In บนเว็บ
// (บั๊กหน้าขาวที่ accounts.google.com/gsi/transform) — ทั้งหมดเป็นเหตุของเว็บ ถูกถอดพร้อมการเสิร์ฟ client/dist
// ไฟล์นี้จึงกลับด้านเป็นด่านกันถอยหลัง: ของเว็บต้องไม่กลับมา และ header ต้องเป็นค่า default ที่เข้มของ helmet
//   - ไม่เสิร์ฟไฟล์ static ใด ๆ (client/dist · CLIENT_DIST_DIR) — แม้โฟลเดอร์ client/dist จะยังอยู่ในดิสก์ (ไม่ลบ client/ จนกว่า T-2105)
//   - CSP/COOP ไม่ถูกผ่อนให้ Google Identity Services หรือ AdSense (ไม่มี accounts.google.com · googlesyndication · googleusercontent)
//   - ไม่มี CORS (แอป native ไม่ผ่าน CORS) · ไม่มี Set-Cookie (auth เป็น Bearer — MA-4)
//   - ไม่มี GET /api/auth/config (MA-11) · ไม่มีคีย์ config ของเว็บใน env
// ข้อยกเว้นเดียวของ MA-10 คือหน้า /admin (MA-15 · T-2401 ของเฟส 24) — เคสของมันอยู่ที่ tests/admin-page.test.js (TP-M23) ไม่ใช่ที่นี่
// ไฟล์นี้ยังยืนยันว่า /admin.html (หน้าเดิมใน client/public/) ไม่ถูกเสิร์ฟ และ CSP ของ /api ยังเป็น default ของ helmet
//
// ไม่ต้องใช้ DB — ยิง request จริงเข้า app ที่ createApp() คืนมา แล้วอ่านผลที่ตอบกลับ
process.env.RELEASE_MODE = process.env.RELEASE_MODE || 'full'; // ชุดนี้ทดสอบเส้นทางเต็ม (design.md RM-12) — ต้องตั้งก่อน require โค้ด server
// ตั้ง SHA ตัวอย่างก่อน require env.js — ไม่ตั้ง = health ส่ง commit: null เสมอ แล้วเช็ก "ตรงกับ env.gitCommit" ผ่านด้วย null === null (#113 ง)
process.env.RENDER_GIT_COMMIT = 'ABCDEF0123456789ABCDEF0123456789ABCDEF01';
const http = require('http');
const createApp = require('../server/src/app');
const { env, parseGitCommit } = require('../server/src/config/env');

let passed = 0;
let failed = 0;

function check(name, ok, extra = '') {
  if (ok) {
    passed += 1;
    console.log(`✓ ${name}`);
  } else {
    failed += 1;
    console.log(`✗ ${name}${extra ? `\n    ${extra}` : ''}`);
  }
}

function request(port, path, headers = {}) {
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path, headers }, (res) => {
      let body = '';
      res.on('data', (c) => { body += c; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
    }).on('error', reject);
  });
}

(async () => {
  const server = http.createServer(createApp());
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();

  console.log('[header] ค่า default ของ helmet ไม่ถูกผ่อนให้เว็บ');
  const health = await request(port, '/api/health', { origin: 'https://example.invalid' });
  const coop = health.headers['cross-origin-opener-policy'];
  check('COOP เป็น same-origin (ค่า default — ไม่ผ่อนเป็น allow-popups ให้ popup ของ Google อีก)', coop === 'same-origin', String(coop));
  const csp = health.headers['content-security-policy'] || '';
  check('มี CSP (ค่า default ของ helmet)', csp.includes("default-src 'self'"), csp);
  for (const bad of ['accounts.google.com', 'googlesyndication', 'doubleclick', 'googleusercontent', 'adtrafficquality', "'unsafe-eval'", ' * ']) {
    check(`CSP ไม่เปิด ${bad.trim()}`, !csp.includes(bad), csp);
  }
  check('ไม่มี CORS: ไม่ตอบ access-control-allow-origin แม้ส่ง Origin มา', health.headers['access-control-allow-origin'] === undefined, String(health.headers['access-control-allow-origin']));
  check('ไม่มี Set-Cookie (auth เป็น Bearer — MA-4)', health.headers['set-cookie'] === undefined, String(health.headers['set-cookie']));

  console.log('[health] บอก commit ที่รันอยู่ (deploy.md §14)');
  let healthBody = null;
  try { healthBody = JSON.parse(health.body); } catch { /* ตกที่ check ข้างล่าง */ }
  check('GET /api/health ตอบ status ok และมีฟิลด์ commit', healthBody?.status === 'ok' && Object.prototype.hasOwnProperty.call(healthBody, 'commit'), health.body);
  check('commit ในผล health ตรงกับ env.gitCommit', healthBody?.commit === env.gitCommit, `${healthBody?.commit} vs ${env.gitCommit}`);
  check('ตั้ง RENDER_GIT_COMMIT (SHA เต็ม ตัวใหญ่) → health ส่ง 7 ตัวแรก ตัวเล็ก "abcdef0" จริง (ไม่ใช่ null · ไม่ใช่ SHA เต็ม) — #113 ง', healthBody?.commit === 'abcdef0', String(healthBody?.commit));
  check('health ไม่ส่งข้อมูลอื่นนอกจาก status · uptime · commit', healthBody && Object.keys(healthBody).sort().join(',') === 'commit,status,uptime', health.body);
  check('parseGitCommit: SHA เต็ม 40 ตัว → 7 ตัวแรก ตัวเล็ก', parseGitCommit('1FD96AEF51CE69EEDFBBBB2369E185F5357870A5') === '1fd96ae');
  check('parseGitCommit: SHA สั้น 7 ตัว → คงเดิม', parseGitCommit('1fd96ae') === '1fd96ae');
  check('parseGitCommit: ไม่มีค่า / ว่าง → null', parseGitCommit(undefined) === null && parseGitCommit('') === null);
  check('parseGitCommit: ค่าที่ไม่ใช่ SHA ไม่ถูกสะท้อนออก → null', ['<script>', 'main', '1fd96a', 'g'.repeat(40), '1'.repeat(41)].every((v) => parseGitCommit(v) === null));

  console.log('[เว็บ] ไม่เสิร์ฟหน้าเว็บ/ไฟล์ static');
  for (const p of ['/', '/index.html', '/admin.html', '/assets/index.js']) {
    const r = await request(port, p);
    check(`GET ${p} → 404 (ไม่เสิร์ฟ client/dist)`, r.status === 404 && !/<html/i.test(r.body), `${r.status} ${r.body.slice(0, 80)}`);
  }
  const cfg = await request(port, '/api/auth/config');
  check('GET /api/auth/config → 404 (ถอดแล้ว — MA-11)', cfg.status === 404, String(cfg.status));

  console.log('[env] คีย์ของเว็บถูกถอด');
  for (const key of ['clientDistDir', 'corsOrigins', 'cookieSecure', 'googleClientId']) {
    check(`env.${key} ไม่มีแล้ว`, !(key in env), key);
  }
  check('env.publicUrl ยังอยู่ (ใช้ประกอบ URL callback ของ SSV/สโตร์ — MA-10)', 'publicUrl' in env);

  server.close();
  console.log(`\nผ่าน ${passed} · ไม่ผ่าน ${failed}`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((e) => {
  console.error('ล้มระหว่างเทสต์:', e);
  process.exit(1);
});

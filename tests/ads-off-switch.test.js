// เฟส 6 (plan.md T-605) — โฆษณาแลกเหรียญถูก "ปิดด้วยคอนฟิก" เป็นค่าตั้งต้น (design.md AD-1…AD-3, AD-7)
//
// สองข้อที่ design.md AD-7 บังคับ: ปิดแล้ว endpoint ตอบไม่พร้อมใช้ · ปิดแล้วปุ่มไม่โผล่ฝั่ง client
// ไฟล์นี้ไม่ต้องใช้ DB: ยิง /api/ads/config จริง และเรียกฟังก์ชันตัดสินใจฝั่ง client (rewardedAdsAvailable)
// ส่วน 503 ของ /rewarded/ticket และ /claim สำหรับผู้ใช้ที่ล็อกอินอยู่ต้องมี DB (requireAuth ค้นบัญชี)
// จึงอยู่ใน coins-regression.test.js ข้อ [6.5]
//
// จงใจ "ไม่ตั้ง" ADS_REWARDED_ENABLED — ทดสอบค่าตั้งต้นจริง ไม่ใช่ค่าที่เทสต์ยัดให้
// ตรึง full เสมอ แม้ตั้ง RELEASE_MODE=beta จากภายนอก: เส้นโฆษณาปิดใน beta โดยตั้งใจ (design.md §3.17) — ด่านของ beta ตรวจที่ release-mode.test.js
process.env.RELEASE_MODE = 'full'; // ต้องตั้งก่อน require โค้ด server (design.md RM-12 · TP-RM 1a)
delete process.env.ADS_REWARDED_ENABLED;
// ตั้ง provider (mock) ไว้เพื่อพิสูจน์ AD-3: มี provider แล้วก็ยังต้องปิดอยู่ถ้าสวิตช์ไม่เปิด (GAM ถูกถอดแล้ว — T-1502)
process.env.AD_MOCK_REWARDED = 'true';

const { tokenFor } = require('./lib/auth-stub'); // /api/ads/config ต้องมี Bearer แล้ว (MA-11 · T-1303) — ชุดนี้ไม่ใช้ DB จึงใช้ผู้ใช้ปลอม
const http = require('http');
const path = require('path');
const { pathToFileURL } = require('url');
const createApp = require('../server/src/app');
const { env } = require('../server/src/config/env');
const adRewardService = require('../server/src/ads/adRewardService');

let passed = 0;
let failed = 0;
function check(name, ok, extra = '') {
  if (ok) { passed += 1; console.log(`✓ ${name}`); }
  else { failed += 1; console.log(`✗ ${name}${extra ? `\n    ${extra}` : ''}`); }
}

function getJson(port, p) {
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path: p, headers: { authorization: `Bearer ${tokenFor(1)}` } }, (res) => {
      let body = '';
      res.on('data', (c) => { body += c; });
      res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(body || 'null') }));
    }).on('error', reject);
  });
}

(async () => {
  // ── ฝั่ง server: ค่าตั้งต้นและลำดับด่าน ────────────────────────────────
  console.log('[server] ค่าตั้งต้นของสวิตช์');
  check('ADS_REWARDED_ENABLED ไม่ตั้ง → env.ads.rewardedEnabled = false', env.ads.rewardedEnabled === false, String(env.ads.rewardedEnabled));
  check('มี provider mock ตั้งไว้ แต่ activeProvider() ยังเป็น null (AD-3: ad unit ไม่ใช่สวิตช์)', adRewardService.activeProvider() === null, String(adRewardService.activeProvider()));
  let thrown = null;
  try { adRewardService.requireProvider(); } catch (e) { thrown = e; }
  check('requireProvider() โยน 503', thrown && thrown.statusCode === 503, JSON.stringify({ status: thrown?.statusCode, message: thrown?.message }));

  const server = http.createServer(createApp());
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();

  const cfg = await getJson(port, '/api/ads/config');
  check('GET /api/ads/config ตอบ 200', cfg.status === 200, String(cfg.status));
  check('config.rewarded.enabled === false', cfg.body?.rewarded?.enabled === false, JSON.stringify(cfg.body));
  check('config.rewarded.provider === null', cfg.body?.rewarded?.provider === null, JSON.stringify(cfg.body));
  check('config.display มีเสมอแม้ค่าว่าง (DA-4)', cfg.body?.display && 'client' in cfg.body.display && 'slotLobby' in cfg.body.display && 'slotResult' in cfg.body.display, JSON.stringify(cfg.body?.display));

  // เปิดสวิตช์ตอนรันแล้วด่านถัดไปทำงานตามเดิม — พิสูจน์ว่าโค้ดไม่ได้ถูกลบ แค่ถูกกั้น (AD-4)
  env.ads.rewardedEnabled = true;
  check('เปิดสวิตช์ → activeProvider() = mock (โค้ดเดิมยังทำงาน)', adRewardService.activeProvider() === 'mock', String(adRewardService.activeProvider()));
  const cfgOn = await getJson(port, '/api/ads/config');
  check('เปิดสวิตช์ → config.rewarded.enabled === true', cfgOn.body?.rewarded?.enabled === true, JSON.stringify(cfgOn.body));
  env.ads.rewardedEnabled = false;

  server.close();

  // ── ฝั่ง client: ตัวตัดสินว่าจะวาดปุ่มไหม ──────────────────────────────
  // HomeScreen วาดปุ่มดูโฆษณาก็ต่อเมื่อ rewardedAdsAvailable(config) เป็น true — ปิดแล้ว "ไม่วาดเลย" (AD-2)
  // นี่คือชั้นที่เทสต์ใน node ได้โดยไม่ต้องมี DOM; การเห็นจริงบนเบราว์เซอร์ถูกบันทึกใน review.md
  console.log('[client] rewardedAdsAvailable()');
  const wallet = await import(pathToFileURL(path.join(__dirname, '..', 'client', 'src', 'wallet.js')).href);
  const avail = wallet.rewardedAdsAvailable;
  check('config.rewarded ที่ server ตอบตอนปิด → ไม่วาดปุ่ม', avail(cfg.body.rewarded) === false);
  check('enabled=false แม้มี provider → ไม่วาดปุ่ม', avail({ enabled: false, provider: 'mock' }) === false);
  check('enabled=true แต่ provider=null → ไม่วาดปุ่ม', avail({ enabled: true, provider: null }) === false);
  check('enabled=true + provider=mock → วาดปุ่ม', avail({ enabled: true, provider: 'mock' }) === true);
  check('config โหลดไม่ได้ (null) → ไม่วาดปุ่ม', avail(null) === false);
  check('config เก่าที่ไม่มี field enabled → ไม่วาดปุ่ม (ค่าที่ไม่รู้จักถือว่าปิด)', avail({ provider: 'mock' }) === false);

  console.log(`\nผ่าน ${passed} · ไม่ผ่าน ${failed}`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((e) => {
  console.error('ล้มระหว่างเทสต์:', e);
  process.exit(1);
});

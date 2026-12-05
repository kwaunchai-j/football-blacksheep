// เฟส 7 (plan.md T-701, T-702, T-704) — โฆษณาแบนเนอร์ AdSense (design.md §3.7 DA-3, DA-4, DA-6)
//
// [T-1307 · MA-10] ส่วน CSP ของ AdSense ถูกถอดแล้ว: server ไม่เสิร์ฟหน้าเว็บอีก จึงไม่มี CSP ของหน้าเว็บให้ตรวจ
// (ข้อยืนยันว่า CSP ไม่มีโดเมน Google/AdSense อยู่ใน security-headers.test.js) · เหลือส่วน config ของ GET /api/ads/config
// ซึ่งเป็นงานของ T-1701 (AdMob แทน AdSense) ที่จะแก้ต่อ
//
// ไม่ต้องใช้ DB: ยิง GET /api/ads/config ของ app จริง (ต้องมี Bearer — MA-11 · ใช้ผู้ใช้ปลอมจาก lib/auth-stub)
// รันสองรอบใน process เดียว: (ก) ไม่ตั้ง ADSENSE_CLIENT → display ว่างทั้งสาม key แต่ key ยังอยู่
//                            (ข) ตั้งครบสามตัว → config ส่งค่าออกมา
// env ถูก require ครั้งเดียว จึงสลับด้วยการเขียนทับ env.ads.* ตรง ๆ
// ตรึง full เสมอ แม้ตั้ง RELEASE_MODE=beta จากภายนอก: เส้นโฆษณาปิดใน beta โดยตั้งใจ (design.md §3.17) — ด่านของ beta ตรวจที่ release-mode.test.js
process.env.RELEASE_MODE = 'full'; // ต้องตั้งก่อน require โค้ด server (design.md RM-12 · TP-RM 1a)
const { tokenFor } = require('./lib/auth-stub');
delete process.env.ADSENSE_CLIENT;
delete process.env.ADSENSE_SLOT_LOBBY;
delete process.env.ADSENSE_SLOT_RESULT;

const http = require('http');
const createApp = require('../server/src/app');
const { env } = require('../server/src/config/env');

let passed = 0;
let failed = 0;
function check(name, ok, extra = '') {
  if (ok) { passed += 1; console.log(`✓ ${name}`); }
  else { failed += 1; console.log(`✗ ${name}${extra ? `\n    ${extra}` : ''}`); }
}

function get(port, p) {
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path: p, headers: { authorization: `Bearer ${tokenFor(1)}` } }, (res) => {
      let body = '';
      res.on('data', (c) => { body += c; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
    }).on('error', reject);
  });
}

async function withApp(fn) {
  const server = http.createServer(createApp());
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    await fn(server.address().port);
  } finally {
    server.close();
  }
}


(async () => {
  // ── (ก) ยังไม่มีบัญชี AdSense ─────────────────────────────────────────
  console.log('[ก] ไม่ตั้ง ADSENSE_CLIENT');
  await withApp(async (port) => {
    const cfg = await get(port, '/api/ads/config');
    const body = JSON.parse(cfg.body);
    check('รูปทรง { rewarded, display } มีทั้งสอง key (DA-4)', body && 'rewarded' in body && 'display' in body, cfg.body);
    check('display มีครบสาม key แม้ค่าว่าง', body.display && ['client', 'slotLobby', 'slotResult'].every((k) => k in body.display), JSON.stringify(body.display));
    check('display ทั้งสามค่าเป็นสตริงว่าง', body.display.client === '' && body.display.slotLobby === '' && body.display.slotResult === '', JSON.stringify(body.display));
  });

  // ── (ข) ตั้งค่า AdSense ครบ ───────────────────────────────────────────
  console.log('[ข] ตั้ง ADSENSE_CLIENT + 2 slot');
  env.ads.adsenseClient = 'ca-pub-0000000000000000';
  env.ads.adsenseSlotLobby = '1111111111';
  env.ads.adsenseSlotResult = '2222222222';
  await withApp(async (port) => {
    const body = JSON.parse((await get(port, '/api/ads/config')).body);
    check('display.client/slotLobby/slotResult ส่งค่าจาก env ออกมา (DA-3)',
      body.display.client === 'ca-pub-0000000000000000' && body.display.slotLobby === '1111111111' && body.display.slotResult === '2222222222',
      JSON.stringify(body.display));
    check('rewarded ยังอยู่และยังปิดอยู่ — แบนเนอร์ไม่แตะเศรษฐกิจเหรียญ (DA-1)', body.rewarded && body.rewarded.enabled === false, JSON.stringify(body.rewarded));

  });
  env.ads.adsenseClient = '';
  env.ads.adsenseSlotLobby = '';
  env.ads.adsenseSlotResult = '';

  console.log(`\nผ่าน ${passed} · ไม่ผ่าน ${failed}`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((e) => {
  console.error('ล้มระหว่างเทสต์:', e);
  process.exit(1);
});

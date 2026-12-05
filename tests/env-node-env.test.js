// T-1313 · TP-1313 (design.md MA-7 · UQ-25 · security.md #42 #23) — NODE_ENV ชั้นโค้ด: ต้องเป็น development / test / production ตรงตัว
//
// ไม่ต้องใช้ DB: ทุกเคสรันเป็น process ลูก (config/env ตัดสินตอนโหลด ซึ่ง require ซ้ำใน process เดียวไม่ได้)
// ความปลอดภัยของเทสต์เอง: process ลูกทุกตัวถูกบังคับ DATABASE_URL ไปที่พอร์ตที่ต่อไม่ได้ (127.0.0.1:1) — ถ้าด่านถดถอยจน
// สคริปต์ (season-rollover · db-seed · db-migrate) เริ่มทำงานจริง มันจะต่อฐานไม่ได้ ไม่แตะฐาน dev · และเทสต์ตรวจ "ข้อความของด่านนี้"
// ในผลลัพธ์ด้วย ไม่ใช่แค่ exit ≠ 0 (ไม่งั้นการล้มเพราะต่อฐานไม่ได้จะถูกนับเป็นผ่านผิด ๆ)
// ไม่รันสคริปต์ทางเข้าด้วยค่า NODE_ENV ที่ "ถูก" เด็ดขาด (จะทำงานจริง) — ใช้ `-e` โหลดแค่ config/env สำหรับเคสที่ถูก
process.env.RELEASE_MODE = process.env.RELEASE_MODE || 'full'; // ชุดนี้ทดสอบเส้นทางเต็ม (design.md RM-12) — ต้องตั้งก่อน require โค้ด server
const { spawnSync } = require('child_process');
const path = require('path');
const ROOT = path.join(__dirname, '..');

let pass = 0;
let fail = 0;
const check = (name, ok, extra = '') => {
  if (ok) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' :: ' + extra : '')); }
};
const section = (t) => console.log(`\n[${t}]`);

const DEAD_DB = 'postgresql://changeme@127.0.0.1:1/changeme';
const MESSAGE = /NODE_ENV ไม่ถูกต้อง/;

// nodeEnv = undefined → ไม่ตั้งตัวแปรเลย (ลบออกจาก env ของ process ลูก)
function run(args, nodeEnv, extraEnv = {}) {
  const env = { ...process.env, DATABASE_URL: DEAD_DB, ...extraEnv };
  if (nodeEnv === undefined) delete env.NODE_ENV; else env.NODE_ENV = nodeEnv;
  const r = spawnSync(process.execPath, args, { cwd: ROOT, env, encoding: 'utf8', timeout: 30000 });
  return { status: r.status, out: `${r.stdout || ''}${r.stderr || ''}` };
}
const loadEnvScript = "const { env } = require('./server/src/config/env'); console.log(JSON.stringify({ nodeEnv: env.nodeEnv, isProduction: env.isProduction }));";
const bootLineScript = "const { env, validateEnv } = require('./server/src/config/env'); const logger = require('./server/src/shared/logger'); validateEnv(logger); console.log('BOOTED ' + env.nodeEnv);";

// ── 1) TP-1313 ข้อ 1: ค่าที่ต้องไม่บูต ──
section('1. ค่า NODE_ENV ที่ต้องไม่บูต (exit ≠ 0 พร้อมข้อความบอกค่าที่รับได้)');
const BAD = [
  ['staging', 'staging'], ['Production (ตัวพิมพ์ใหญ่ต้น)', 'Production'], ['PRODUCTION', 'PRODUCTION'],
  ['"production " (ช่องว่างท้าย)', 'production '], ['" production" (ช่องว่างหน้า)', ' production'], ['prod', 'prod'], ['dev', 'dev'],
  ['Development', 'Development'], ['TEST', 'TEST'], ['สตริงว่าง ("")', ''], ['production\\n (ขึ้นบรรทัดใหม่)', 'production\n'],
];
for (const [why, value] of BAD) {
  const r = run(['-e', loadEnvScript], value);
  check(`ไม่บูต: ${why}`, r.status !== 0 && MESSAGE.test(r.out) && /development/.test(r.out) && /test/.test(r.out) && /production/.test(r.out), `${r.status} ${r.out.slice(0, 160)}`);
}

// ── 2) TP-1313 ข้อ 3: ค่าที่ถูก ──
section('2. ค่าที่ถูก → บูตได้ · ไม่ตั้ง = development');
const unset = run(['-e', loadEnvScript], undefined);
check('ไม่ตั้ง NODE_ENV → development (ไม่ใช่ production)', unset.status === 0 && JSON.parse(unset.out.trim()).nodeEnv === 'development' && JSON.parse(unset.out.trim()).isProduction === false, `${unset.status} ${unset.out.slice(0, 160)}`);
for (const v of ['development', 'test', 'production']) {
  const r = run(['-e', loadEnvScript], v);
  const parsed = r.status === 0 ? JSON.parse(r.out.trim()) : null;
  check(`ตั้ง ${v} ตรงตัว → โหลดได้ · nodeEnv=${v} · isProduction=${v === 'production'}`, parsed && parsed.nodeEnv === v && parsed.isProduction === (v === 'production'), `${r.status} ${r.out.slice(0, 160)}`);
}

// ── 3) TP-1313 ข้อ 2: ทุกทางเข้าปฏิเสธด้วยกลไกเดียวกัน ──
section('3. ทุกทางเข้า (server · db:migrate · db:init · db:seed · season:rollover) หยุดเมื่อค่าแปลก');
const ENTRIES = [
  ['server (node server/src/index.js)', ['server/src/index.js']],
  ['db:migrate (server/scripts/db-migrate.js)', ['server/scripts/db-migrate.js']],
  ['db:init (server/scripts/db-init.js)', ['server/scripts/db-init.js']],
  ['db:seed (server/scripts/db-seed.js)', ['server/scripts/db-seed.js']],
  ['season:rollover (server/scripts/season-rollover.js)', ['server/scripts/season-rollover.js']],
];
for (const [name, args] of ENTRIES) {
  for (const bad of ['staging', 'Production', 'production ', 'prod']) {
    const r = run(args, bad);
    check(`${name} ด้วย NODE_ENV=${JSON.stringify(bad)} → ไม่ทำงาน (exit ≠ 0 + ข้อความของด่านนี้)`, r.status !== 0 && MESSAGE.test(r.out), `${r.status} ${r.out.slice(0, 200)}`);
  }
}

// ── 4) TP-1313 ข้อ 4: log ตอนบูตบอกโหมด ──
section('4. บรรทัดโหมดตอนบูต (validateEnv)');
for (const v of ['development', 'test']) {
  const r = run(['-e', bootLineScript], v);
  check(`NODE_ENV=${v} → log มีบรรทัด NODE_ENV=${v} และบูตผ่าน`, r.status === 0 && new RegExp(`NODE_ENV=${v}(?!\\w)`).test(r.out) && /BOOTED/.test(r.out), `${r.status} ${r.out.slice(0, 200)}`);
}
const rUnset = run(['-e', bootLineScript], undefined);
check('ไม่ตั้ง NODE_ENV → log บอก NODE_ENV=development พร้อมระบุว่าไม่ได้ตั้ง', rUnset.status === 0 && /NODE_ENV=development/.test(rUnset.out) && /ไม่ได้ตั้ง/.test(rUnset.out), `${rUnset.status} ${rUnset.out.slice(0, 200)}`);

// ── 5) TP-1313 ข้อ 6: ผลข้างเคียง — ด่าน FATAL_IN_PRODUCTION ทั้งชุดไม่ถูกหลบด้วยการสะกดใกล้เคียง ──
section('5. production ตรงตัว เปิดด่านทั้งชุด · สะกดใกล้เคียงไม่หลบด่านได้');
// ตั้งความลับให้สั้นจนไม่ผ่านด่านแน่ ๆ (ค่าเทสต์ ไม่ใช่ความลับจริง) — production ตรงตัวต้องหยุดที่ validateEnv และบอกชื่อค่าที่ขาด
const weak = { JWT_SECRET: 'short', ADMIN_KEY: 'short', APPLE_NONCE_SECRET: 'short', APPLE_BUNDLE_ID: 'com.example.changeme', GOOGLE_CLIENT_IDS: '' };
const prodExact = run(['-e', bootLineScript], 'production', weak);
check('NODE_ENV=production ตรงตัว + ค่าไม่ครบ → ไม่บูต (exit 1) และรายการที่ขาดมี JWT_SECRET · ADMIN_KEY · APPLE_BUNDLE_ID · APPLE_NONCE_SECRET · GOOGLE_CLIENT_IDS',
  prodExact.status === 1 && ['JWT_SECRET', 'ADMIN_KEY', 'APPLE_BUNDLE_ID', 'APPLE_NONCE_SECRET', 'GOOGLE_CLIENT_IDS'].every((k) => prodExact.out.includes(k)) && !/BOOTED/.test(prodExact.out), `${prodExact.status} ${prodExact.out.slice(0, 300)}`);
for (const near of ['Production', 'production ', 'prod', 'staging']) {
  const r = run(['-e', bootLineScript], near, weak);
  check(`ค่าไม่ครบ + NODE_ENV=${JSON.stringify(near)} → ไม่ใช่ทางลอดเข้า "dev": ไม่บูต (ไม่เห็น BOOTED) และด่านขึ้นข้อความ NODE_ENV`, r.status !== 0 && !/BOOTED/.test(r.out) && MESSAGE.test(r.out), `${r.status} ${r.out.slice(0, 200)}`);
}
const devWeak = run(['-e', bootLineScript], 'development', weak);
check('development + ค่าไม่ครบ → แค่เตือน บูตได้ (ด่านเข้มเฉพาะ production — พฤติกรรมเดิมไม่เปลี่ยน)', devWeak.status === 0 && /BOOTED development/.test(devWeak.out), `${devWeak.status} ${devWeak.out.slice(0, 200)}`);

// ── 6) ชุดเทสต์เอง: ตัวรัน/สคริปต์ไม่ตั้ง NODE_ENV เป็นค่าแปลก ──
section('6. ตัวรันเทสต์และสคริปต์ใน package.json ไม่ตั้ง NODE_ENV เป็นค่านอก 3 ค่า');
const fs = require('fs');
const allowed = ['development', 'test', 'production'];
const offenders = [];
for (const rel of ['package.json', 'server/package.json', 'tests/run.js']) {
  const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  for (const m of src.matchAll(/NODE_ENV\s*[=:]\s*['"]?([^\s'",;)&]*)/g)) {
    if (m[1] && !allowed.includes(m[1])) offenders.push(`${rel}: ${m[0]}`);
  }
}
check('ไม่มีที่ไหนใน package.json / tests/run.js ตั้ง NODE_ENV เป็นค่าแปลก', offenders.length === 0, offenders.join(' | '));

// ── 7) T-2701 · TP-RM ข้อ 1: RELEASE_MODE ──
section('7. RELEASE_MODE — beta / full ตรงตัว · ไม่ตั้ง = beta · ค่าอื่นไม่บูตทุกทางเข้า');
const modeScript = "const { env } = require('./server/src/config/env'); const { features } = require('./server/src/config/features'); console.log(JSON.stringify({ mode: env.releaseMode, economy: features.economy }));";
const runMode = (args, mode) => {
  const childEnv = { ...process.env, DATABASE_URL: DEAD_DB };
  if (mode === undefined) delete childEnv.RELEASE_MODE; else childEnv.RELEASE_MODE = mode;
  const r = spawnSync(process.execPath, args, { cwd: ROOT, env: childEnv, encoding: 'utf8', timeout: 30000 });
  return { status: r.status, out: `${r.stdout || ''}${r.stderr || ''}` };
};
for (const [value, expected] of [[undefined, 'beta'], ['beta', 'beta'], ['full', 'full']]) {
  const r = runMode(['-e', modeScript], value);
  const lines = r.out.trim().split(/\r?\n/);
  const parsed = r.status === 0 ? JSON.parse(lines[lines.length - 1]) : null;
  check(`RELEASE_MODE ${value === undefined ? 'ไม่ตั้ง' : value} → ${expected} (economy=${expected === 'full'})`, parsed && parsed.mode === expected && parsed.economy === (expected === 'full'), `${r.status} ${r.out.slice(0, 160)}`);
}
for (const bad of ['Beta', 'FULL', 'beta ', ' full', 'prod', '']) {
  const r = runMode(['-e', modeScript], bad);
  check(`RELEASE_MODE=${JSON.stringify(bad)} → ไม่บูต พร้อมข้อความ`, r.status !== 0 && /RELEASE_MODE ไม่ถูกต้อง/.test(r.out), `${r.status} ${r.out.slice(0, 160)}`);
}
for (const [name, args] of ENTRIES) {
  const r = runMode(args, 'prod');
  check(`${name} ด้วย RELEASE_MODE=prod → ไม่ทำงาน`, r.status !== 0 && /RELEASE_MODE ไม่ถูกต้อง/.test(r.out), `${r.status} ${r.out.slice(0, 160)}`);
}
const bootBeta = run(['-e', bootLineScript], 'development', { RELEASE_MODE: 'beta' });
check('ตอนบูตพิมพ์ RELEASE_MODE=beta คู่กับ NODE_ENV', bootBeta.status === 0 && /RELEASE_MODE=beta/.test(bootBeta.out) && /NODE_ENV=development/.test(bootBeta.out), bootBeta.out.slice(0, 200));

// ── 8) T-2706 · RM-9: FATAL_IN_PRODUCTION ของ beta ──
section('8. production + beta: ไม่บังคับคีย์ของความสามารถที่ปิด แต่ยังบังคับของล็อกอินทั้งชุด');
const crypto = require('crypto');
const rnd = () => crypto.randomBytes(36).toString('base64url');
const prodSet = {
  RELEASE_MODE: 'beta', JWT_SECRET: rnd(), ADMIN_KEY: rnd().slice(0, 24), APPLE_NONCE_SECRET: crypto.randomBytes(32).toString('hex'),
  APPLE_BUNDLE_ID: 'com.test.release', GOOGLE_CLIENT_IDS: 'test.apps.googleusercontent.example', AD_MOCK_REWARDED: 'false',
  ADMOB_REWARDED_AD_UNIT_IDS: ' ', OMISE_SECRET_KEY: ' ', OMISE_PUBLIC_KEY: ' ', ADS_REWARDED_ENABLED: 'true',
};
const prodBeta = run(['-e', bootLineScript], 'production', prodSet);
check('production beta ที่มีเฉพาะชุดบังคับ (ไม่มีคีย์ AdMob/IAP/Omise) → บูตได้', prodBeta.status === 0 && /BOOTED production/.test(prodBeta.out), `${prodBeta.status} ${prodBeta.out.slice(0, 300)}`);
const broken = { APPLE_BUNDLE_ID: 'com.example.changeme', APPLE_NONCE_SECRET: 'short', JWT_SECRET: 'short', GOOGLE_CLIENT_IDS: ',', ADMIN_KEY: 'short', AD_MOCK_REWARDED: 'true' };
for (const [key, value] of Object.entries(broken)) {
  const r = run(['-e', bootLineScript], 'production', { ...prodSet, [key]: value });
  check(`production beta ที่ ${key} ใช้ไม่ได้ → ยังไม่บูต`, r.status === 1 && r.out.includes(key), `${r.status} ${r.out.slice(0, 200)}`);
}

console.log(`\nรวม: ${pass} ผ่าน / ${fail} ไม่ผ่าน`);
process.exit(fail === 0 ? 0 : 1);

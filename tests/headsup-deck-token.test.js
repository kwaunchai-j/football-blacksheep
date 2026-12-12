// deckToken ของ Heads Up — ตัวออก/ตัวตรวจ/minSec/validator (T-2721 · design.md §3.17 RM-19 ข้อ 3 · U-46)
//
// ไม่ต้องใช้ DB · กุญแจทดสอบสร้างสุ่มตอนรัน (ไม่ฝังค่าลับในไฟล์) · endpoint จริง (/deck · /finish) ทดสอบใน headsup-finish.test.js
process.env.JWT_SECRET = require('crypto').randomBytes(36).toString('base64url');
delete process.env.RELEASE_MODE;

const crypto = require('crypto');
const ROOT = require('path').join(__dirname, '..');
const { env } = require(ROOT + '/server/src/config/env');
const token = require(ROOT + '/server/src/game/headsupDeckToken');
const { parseDeckBody } = require(ROOT + '/server/src/api/validators/headsupValidator');

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => {
  if (ok) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' :: ' + extra : '')); }
};
const section = (t) => console.log('\n' + t);

const T0 = 1_800_000_000;
const U = 4242;
const good = token.issue({ userId: U, seconds: 60, minSec: 60, issuedAt: T0 });
const okAt = (t, now, uid = U) => token.verify(t, uid, now).ok === true;

section('1. รูปและกุญแจ');
check('รูป hd1.<userId>.<issuedAt>.<seconds>.<minSec>.<mac>', /^hd1\.4242\.1800000000\.60\.60\.[A-Za-z0-9_-]{43}$/.test(good), good);
const body = good.slice(0, good.lastIndexOf('.'));
const derived = Buffer.from(crypto.hkdfSync('sha256', Buffer.from(env.jwtSecret, 'utf8'), Buffer.alloc(0), 'futdiva/headsup-deck/v1', 32));
check('mac = HMAC-SHA256(HKDF-SHA256(ความลับ, info futdiva/headsup-deck/v1)) ของ 5 ช่องแรก (base64url)', good.endsWith('.' + crypto.createHmac('sha256', derived).update(body).digest('base64url')));
check('ไม่ใช้ความลับดิบเป็นกุญแจ HMAC ตรง ๆ', !good.endsWith('.' + crypto.createHmac('sha256', env.jwtSecret).update(body).digest('base64url')));
check('ออกซ้ำด้วยค่าเดียวกัน → token เดิม (ไม่มีสถานะ)', token.issue({ userId: U, seconds: 60, minSec: 60, issuedAt: T0 }) === good);
check('ค่าลับของ server เปลี่ยน → token เก่าใช้ไม่ได้ (กุญแจตามความลับ)', (() => {
  const keep = env.jwtSecret;
  env.jwtSecret = crypto.randomBytes(36).toString('base64url');
  const r = okAt(good, T0 + 60);
  env.jwtSecret = keep;
  return r === false && okAt(good, T0 + 60) === true;
})());
check('ไม่มีความลับ → ออก token ไม่ได้ และตรวจแล้วไม่ผ่าน (ไม่ crash)', (() => {
  const keep = env.jwtSecret;
  env.jwtSecret = '';
  let threw = false;
  try { token.issue({ userId: U, seconds: 30, minSec: 30, issuedAt: T0 }); } catch { threw = true; }
  const r = token.verify(good, U, T0 + 60);
  env.jwtSecret = keep;
  return threw && r.ok === false;
})());

section('2. หน้าต่างเวลา (≥ issuedAt + minSec − 3 · ≤ issuedAt + seconds + 3600 · T-2724)');
check('ตรงเวลา minSec → ผ่าน', okAt(good, T0 + 60));
check('เร็วสุดที่ยอม: minSec − 3 วินาที → ผ่าน', okAt(good, T0 + 57));
check('เร็วกว่านั้น 1 วินาที (minSec − 4) → ไม่ผ่าน', !okAt(good, T0 + 56));
check('ทันทีหลังออก → ไม่ผ่าน', !okAt(good, T0) && !okAt(good, T0 - 5));
check('ช้าสุดที่ยอม: seconds + 3600 → ผ่าน', okAt(good, T0 + 3660));
check('เดิมเกิน 10 นาทีไม่ผ่าน ตอนนี้ผ่าน (seconds + 601 · ขอบเก่า 600 ไม่ใช่ขอบแล้ว)', okAt(good, T0 + 661));
check('เกินไป 1 วินาที (seconds + 3601) → ไม่ผ่าน', !okAt(good, T0 + 3661));
const short = token.issue({ userId: U, seconds: 90, minSec: 5, issuedAt: T0 });
check('ชุดที่ minSec สั้น (การ์ดหมดเองเพราะหมวดมีรายชื่อน้อย): ผ่านตั้งแต่ 2 วินาที ไม่ผ่านที่ 1 · ปลายหน้าต่างยังอิง seconds เต็ม', okAt(short, T0 + 2) && !okAt(short, T0 + 1) && okAt(short, T0 + 3690) && !okAt(short, T0 + 3691));
check('ผลคืน issuedAt/seconds/minSec ตามที่เซ็น', JSON.stringify(token.verify(good, U, T0 + 60)) === JSON.stringify({ ok: true, issuedAt: T0, seconds: 60, minSec: 60 }));

section('3. ปลอม · ดัดแปลง · ของคนอื่น → ไม่ผ่านหมด (ผลเหมือนกัน ไม่บอกสาเหตุ)');
const parts = good.split('.');
const mutate = (i, v) => { const p = parts.slice(); p[i] = v; return p.join('.'); };
const flipLast = parts.slice(0, 5).concat([parts[5].slice(0, -1) + (parts[5].endsWith('A') ? 'B' : 'A')]).join('.');
const bad = {
  'mac ผิด 1 ตัว': flipLast,
  'ลบ mac': parts.slice(0, 5).join('.'),
  'ต่อช่องเกิน': good + '.x',
  'เปลี่ยน userId': mutate(1, '4243'),
  'ย้อน issuedAt': mutate(2, String(T0 - 1000)),
  'เปลี่ยน seconds เป็น 30': mutate(3, '30'),
  'ลด minSec เป็น 5 (ผูกกับ mac)': mutate(4, '5'),
  'prefix อื่น': mutate(0, 'hd2'),
  'ว่าง': '',
  'ขยะ': 'not-a-token',
  'ยาวเกิน': good + 'A'.repeat(500),
};
for (const [name, t] of Object.entries(bad)) check(`${name} → ไม่ผ่าน`, !okAt(t, T0 + 100), t.slice(0, 60));
check('ไม่ใช่สตริง (null · undefined · ตัวเลข · อ็อบเจ็กต์ · อาร์เรย์) → ไม่ผ่าน ไม่ crash', [null, undefined, 123, {}, [good]].every((t) => !okAt(t, T0 + 100)));
check('token ของบัญชีอื่น (userId ไม่ตรงผู้เรียก) → ไม่ผ่าน · ผู้เรียกเป็นสตริง/ตัวเลขก็ตรงเท่ากัน', !okAt(good, T0 + 100, 4243) && okAt(good, T0 + 100, String(U)) && okAt(good, T0 + 100, U));
check('seconds นอก 30/60/90 ที่เซ็นถูกต้อง (ออกผิดจาก server เอง) → ไม่ผ่าน', !okAt(token.issue({ userId: U, seconds: 45, minSec: 45, issuedAt: T0 }), T0 + 100));
check('minSec > seconds ที่เซ็นถูกต้อง → ไม่ผ่าน', !okAt(token.issue({ userId: U, seconds: 30, minSec: 31, issuedAt: T0 }), T0 + 100));
check('minSec = 0 ที่เซ็นถูกต้อง → ไม่ผ่าน', !okAt(token.issue({ userId: U, seconds: 30, minSec: 0, issuedAt: T0 }), T0 + 100));

section('4. minSec — server คำนวณเอง (U-46)');
const m = (seconds, requested, dealt) => token.minSecFor({ seconds, requested, dealt });
check('ขอ count: 1 ได้ 1 ใบ (ผู้เรียกขอน้อยเอง) → minSec = seconds เต็ม — ปิดช่อง "ขอใบเดียวแล้วจบเร็ว"', m(30, 1, 1) === 30 && m(90, 1, 1) === 90);
check('ได้ครบตามที่ขอ → minSec = seconds', m(60, 40, 40) === 60);
check('หมวดมีรายชื่อไม่พอ (n < count): max(min(seconds, n), 5)', m(60, 40, 12) === 12 && m(30, 40, 20) === 20 && m(90, 40, 39) === 39);
check('n น้อยมาก → พื้น 5 วินาที · n มากกว่า seconds → ไม่เกิน seconds', m(60, 40, 2) === 5 && m(30, 40, 0) === 5 && m(30, 80, 70) === 30);

section('5. ตรวจ seconds ที่ validator (บังคับ · เฉพาะ 30/60/90)');
const parse = (extra) => { try { return parseDeckBody({ categories: ['free'], count: 40, ...extra }); } catch (e) { return e; } };
check('30 / 60 / 90 ผ่านและคืน seconds', [30, 60, 90].every((s) => parse({ seconds: s }).seconds === s));
check('ไม่ส่ง · 45 · 0 · 120 · "30" · null · 30.5 · true · อาร์เรย์ → 400', [undefined, 45, 0, 120, '30', null, 30.5, true, [30]].every((s) => parse({ seconds: s }).statusCode === 400));
check('กติกาเดิมยังอยู่: categories ว่าง → 400 · count เกิน → 400 · ชื่อฟิลด์คือ categories', parse({ seconds: 30, categories: [] }).statusCode === 400 && parse({ seconds: 30, count: 9999 }).statusCode === 400 && parse({ seconds: 30 }).codes[0] === 'free');

console.log(`\nผล: ผ่าน ${pass} · ไม่ผ่าน ${fail}`);
process.exit(fail ? 1 : 0);

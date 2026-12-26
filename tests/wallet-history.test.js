// T-404 · T-405 — ประวัติเหรียญ GET /api/wallet/history และข้อความไทยของ reason ฝั่ง server
// design.md §3.10 CH-1…CH-5 · IAP-13 · test-plan.md TP-404 (รวมครึ่งหลังของข้อ 1: token ของ guest) · TP-405
//
// ส่วนที่ coin-faucet.test.js ยังไม่ครอบ: guest ที่สร้างผ่าน POST /api/auth/guest จริงเรียกได้และเห็นเฉพาะของตัวเอง ·
// สองโหมด (beta = เส้นไม่มี 404 · full = ใช้งานได้) · limit/cursor ขอบ · ทุกค่าใน CHECK มีคำแปลไทย ไม่มีรหัสอังกฤษหลุด
//
// ใช้ **ฐานชั่วคราว** fbs_whtest_* ที่สร้าง/migrate/seed/ลบเอง — ไม่แตะฐาน dev เลย (role ต้องมี CREATEDB:
// ตั้ง MIGTEST_ADMIN_URL ให้ชี้ localhost · ไม่ตั้ง = ใช้ DATABASE_URL) · รันได้ทั้ง RELEASE_MODE=full (ค่าตั้งต้น) และ beta
process.env.RELEASE_MODE = process.env.RELEASE_MODE || 'full';
const crypto = require('crypto');
process.env.TRUST_PROXY = '1';
process.env.JWT_SECRET = crypto.randomBytes(36).toString('base64url');

const path = require('path');
const http = require('http');
const { spawnSync } = require('child_process');
const { Client } = require('pg');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const ROOT = path.join(__dirname, '..');
const rid = Math.random().toString(36).slice(2, 8);
const DB_NAME = `fbs_whtest_${rid}`;
const adminUrl = new URL(process.env.MIGTEST_ADMIN_URL || process.env.DATABASE_URL);
adminUrl.pathname = '/postgres';
const tempUrl = new URL(adminUrl);
tempUrl.pathname = '/' + DB_NAME;
process.env.DATABASE_URL = tempUrl.toString(); // ต้องตั้งก่อน require โค้ด server

let pass = 0;
let fail = 0;
const check = (name, ok, extra = '') => {
  if (ok) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' :: ' + extra : '')); }
};
const section = (t) => console.log(`\n[${t}]`);

async function admin(sql) {
  const c = new Client({ connectionString: adminUrl.toString() });
  await c.connect();
  try { return await c.query(sql); } finally { await c.end(); }
}
function script(name) {
  const r = spawnSync(process.execPath, [path.join(ROOT, 'server', 'scripts', name)], { env: process.env, encoding: 'utf8', cwd: ROOT, timeout: 120000 });
  return { status: r.status, out: `${r.stdout || ''}${r.stderr || ''}` };
}

(async () => {
  if (!['localhost', '127.0.0.1', '::1'].includes(adminUrl.hostname)) throw new Error('MIGTEST_ADMIN_URL / DATABASE_URL ต้องชี้ localhost');
  try {
    await admin(`CREATE DATABASE ${DB_NAME}`);
  } catch (err) {
    check('สร้างฐานชั่วคราวได้ (role ต้องมี CREATEDB — ตั้ง MIGTEST_ADMIN_URL)', false, err.message);
    console.log(`\nรวม: ${pass} ผ่าน / ${fail} ไม่ผ่าน`);
    process.exit(1);
  }

  let server;
  let closePool;
  try {
    const mig = script('db-migrate.js');
    const seed = script('db-seed.js');
    check('ฐานชั่วคราว: migrate ครบ + seed', mig.status === 0 && seed.status === 0, (mig.out + seed.out).slice(-300));

    const createApp = require(ROOT + '/server/src/app');
    const pool = require(ROOT + '/server/src/db/pool');
    closePool = pool.closePool;
    const { query } = pool;
    const { features, releaseMode } = require(ROOT + '/server/src/config/features');
    const beta = releaseMode === 'beta';
    console.log(`  โหมดที่ทดสอบ: ${releaseMode}`);
    const walletRepository = require(ROOT + '/server/src/db/repositories/walletRepository');
    const { COIN_REASON_LABELS } = require(ROOT + '/server/src/shared/coinReasons');
    const { signAuthToken } = require(ROOT + '/server/src/auth/tokens');
    const authService = require(ROOT + '/server/src/auth/authService');

    server = http.createServer(createApp());
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const port = server.address().port;
    const call = async (method, p, { token, headers = {}, body } = {}) => {
      const res = await fetch(`http://127.0.0.1:${port}${p}`, {
        method,
        headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const text = await res.text();
      let json = null;
      try { json = JSON.parse(text); } catch { /* ไม่ใช่ JSON */ }
      return { status: res.status, body: json, text };
    };
    const newGuest = async (ip) => {
      const r = await call('POST', '/api/auth/guest', { body: { deviceSecret: crypto.randomBytes(32).toString('hex') }, headers: { 'x-forwarded-for': ip } });
      if (r.status !== 200) throw new Error(`สร้าง guest ไม่สำเร็จ: ${r.status} ${r.text}`);
      return { token: r.body.token, id: r.body.user.id };
    };
    const newMember = async (tag) => {
      const u = await authService.loginWithGoogle({ googleId: `qa-wh-${tag}-${rid}`, email: `qa-wh-${tag}-${rid}@example.test`, displayName: `QA wh ${tag}` });
      return { id: u.id, token: signAuthToken({ id: u.id, token_version: 0 }) };
    };

    const g1 = await newGuest('10.7.0.1');
    const g2 = await newGuest('10.7.0.2');
    const member = await newMember('m');

    // ── 1) เปิด/ปิดตามโหมด (design.md RM · เส้น /wallet เมานต์เฉพาะ features.economy) ──
    section('1. สองโหมด — beta ไม่มีเส้น · full ใช้งานได้');
    check(`features.economy ตรงกับโหมด (${releaseMode})`, features.economy === !beta);
    if (beta) {
      for (const p of ['/api/wallet/history', '/api/wallet']) {
        const withToken = await call('GET', p, { token: g1.token });
        check(`beta: GET ${p} พร้อม token ของ guest → 404 (เส้นไม่มี ไม่ใช่ 401/403)`, withToken.status === 404, String(withToken.status));
        const anon = await call('GET', p);
        check(`beta: GET ${p} ไม่มี token → 404 เหมือนกัน (ไม่บอกว่ามีเส้นอยู่)`, anon.status === 404, String(anon.status));
      }
    } else {
      // ── 2) full: 401 / guest / สมาชิก ──
      section('2. CH-1 — ต้องล็อกอิน · คืนเฉพาะของตัวเอง (รวม token ของ guest — TP-404 ข้อ 1 ครึ่งหลัง)');
      check('ไม่มี token → 401', (await call('GET', '/api/wallet/history')).status === 401);
      check('token ปลอม → 401', (await call('GET', '/api/wallet/history', { token: 'x.y.z' })).status === 401);
      const guestOnly = await call('GET', '/api/wallet/history', { token: g1.token });
      check('guest (สร้างผ่าน POST /api/auth/guest จริง) → 200 · ยังไม่มีรายการ · balance 0 · nextCursor null',
        guestOnly.status === 200 && guestOnly.body.items.length === 0 && guestOnly.body.balance === 0 && guestOnly.body.nextCursor === null, guestOnly.text.slice(0, 200));

      await walletRepository.credit(g1.id, 7, 'admin_adjust', `qa-wh-g1-a-${rid}`);
      await walletRepository.credit(g1.id, 1, 'ad_reward', `ticket:qa-wh-secret-${rid}`);
      await walletRepository.credit(g2.id, 50, 'admin_adjust', `qa-wh-g2-a-${rid}`);
      await walletRepository.credit(member.id, 30, 'topup', `qa-wh-m-a-${rid}`);
      const h1 = await call('GET', '/api/wallet/history', { token: g1.token });
      check('guest เห็นเฉพาะ 2 รายการของตัวเอง (ไม่ปนของ guest อีกคน/สมาชิก)', h1.status === 200 && h1.body.items.length === 2 && h1.body.items.every((t) => [7, 1].includes(t.amount)), h1.text.slice(0, 300));
      check('balance ของ guest = users.coin_balance (CH-5)', h1.body.balance === (await query('select coin_balance from users where id = $1', [g1.id])).rows[0].coin_balance && h1.body.balance === 8);
      check('payload ของ guest ไม่มี reference/ticket: (CH-2)', !/reference|ticket:/i.test(h1.text), h1.text.slice(0, 200));
      check('earnedFreeToday นับ ad_reward ของตัวเองเท่านั้น (1) · dailyFreeCap เป็นตัวเลข', h1.body.earnedFreeToday === 1 && Number.isInteger(h1.body.dailyFreeCap) && h1.body.dailyFreeCap > 0, JSON.stringify([h1.body.earnedFreeToday, h1.body.dailyFreeCap]));
      const h2 = await call('GET', '/api/wallet/history', { token: g2.token });
      check('guest อีกคนเห็นแต่ 1 รายการของตัวเอง', h2.status === 200 && h2.body.items.length === 1 && h2.body.items[0].amount === 50);
      const hm = await call('GET', '/api/wallet/history', { token: member.token });
      check('สมาชิกเห็นโบนัสสมัคร + เติมเงินของตัวเองเท่านั้น', hm.status === 200 && hm.body.items.every((t) => ['signup_bonus', 'topup'].includes(t.reason)) && hm.body.items.some((t) => t.reason === 'topup'), hm.text.slice(0, 300));
      check('ไม่มีพารามิเตอร์ userId ให้ใช้ดูของคนอื่น — ?userId=<อีกคน> ถูกเมิน ยังได้ของตัวเอง',
        (await call('GET', `/api/wallet/history?userId=${g2.id}&user_id=${g2.id}`, { token: g1.token })).body.items.length === 2);
      check('POST/PUT/DELETE ไม่มีเส้นเขียนประวัติ (404)', (await Promise.all(['POST', 'PUT', 'DELETE'].map((m) => call(m, '/api/wallet/history', { token: g1.token, body: {} })))).every((r) => r.status === 404));

      // ── 3) limit / cursor ขอบ ──
      section('3. CH-4 — limit · cursor ขอบ');
      await query(
        `INSERT INTO coin_transactions (user_id, amount, balance_after, reason, reference, created_at)
         SELECT $1, 1, 100 + g, 'admin_adjust', 'qa-wh-bulk-' || $2 || '-' || g, now() - (g || ' seconds')::interval FROM generate_series(1, 130) g`,
        [member.id, rid]
      );
      const lim = async (q) => call('GET', `/api/wallet/history${q}`, { token: member.token });
      check('ไม่ส่ง limit → 20 รายการ + nextCursor', (await lim('')).body.items.length === 20 && typeof (await lim('')).body.nextCursor === 'string');
      check('limit=1000 → ถูกจำกัดที่ 100', (await lim('?limit=1000')).body.items.length === 100);
      check('limit=0 → ไม่พัง ได้ 1 รายการ (ขั้นต่ำ)', (await lim('?limit=0')).status === 200);
      check('limit=-5 → 200 ไม่ใช่ 500', (await lim('?limit=-5')).status === 200);
      check('limit=abc → 200 ใช้ค่าตั้งต้น 20', (await lim('?limit=abc')).body.items.length === 20);
      check('limit=ซ้อนเป็น array (?limit=1&limit=2) → ไม่ 500', (await lim('?limit=1&limit=2')).status < 500);
      // #109 / #65: ค่าที่ไม่ใช่จำนวนเต็มล้วนต้องไม่ทำให้ฐานโยน error (เคยเป็น 500: ทศนิยมส่งเข้า LIMIT ของ SQL · object/array ถูกแปลงเป็นสตริงแปลก ๆ)
      for (const q of ['?limit=1.5', '?limit[toString]=1', '?limit[]=5&limit[]=6', '?limit=1e3', '?limit=%20', '?limit=Infinity', '?limit=NaN', '?limit=9999999999999999999999']) {
        const rq = await lim(q);
        check(`GET /api/wallet/history${q} → 200 (ไม่ใช่ 500) มี items เป็นอาร์เรย์ ไม่เกิน 100`, rq.status === 200 && Array.isArray(rq.body?.items) && rq.body.items.length <= 100, `${rq.status} ${JSON.stringify(rq.body).slice(0, 80)}`);
      }
      check('limit=1.5 → ตัดเป็น 1 แถว (ไม่ปัดขึ้น 2 · ไม่ใช่ค่าตั้งต้น)', (await lim('?limit=1.5')).body.items.length === 1);
      // เดินทั้งสมุดบัญชีด้วย limit=40 ต้องได้ครบ ไม่ซ้ำ จบด้วย nextCursor = null
      const walked = [];
      let cursor = null;
      let guard = 0;
      do {
        const r = await lim(`?limit=40${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
        walked.push(...r.body.items);
        cursor = r.body.nextCursor;
        guard++;
      } while (cursor && guard < 20);
      const total = (await query('select count(*)::int c from coin_transactions where user_id = $1', [member.id])).rows[0].c;
      check(`เดินด้วย limit=40 ครบ ${total} แถว ไม่ซ้ำ ไม่ตกหล่น · หน้าสุดท้าย nextCursor = null`, walked.length === total && new Set(walked.map((t) => `${t.balanceAfter}|${t.createdAt}|${t.reason}`)).size === total && cursor === null, `${walked.length}/${total}`);
      // แถวพอดีขอบหน้า: จำนวนแถว = limit พอดี → ไม่มีหน้าว่างต่อท้าย
      const exact = await call('GET', `/api/wallet/history?limit=${total > 100 ? 100 : total}`, { token: member.token });
      if (total <= 100) check('แถวพอดี limit → nextCursor เป็น null (ไม่มีหน้าว่างต่อท้าย)', exact.body.nextCursor === null);
      // created_at ใน Postgres ละเอียดระดับไมโครวินาที แต่ JS Date เก็บแค่มิลลิวินาที — cursor ต้องไม่ปัดเศษทิ้ง
      // ไม่งั้นแถวที่อยู่ในมิลลิวินาทีเดียวกับแถวสุดท้ายของหน้าจะตกหล่น (ต่างทรานแซกชัน เวลาไม่ซ้ำกันเป๊ะ)
      const microOwner = await newMember('micro');
      await query(
        `INSERT INTO coin_transactions (user_id, amount, balance_after, reason, reference, created_at)
         SELECT $1, 1, 500 + n, 'admin_adjust', 'qa-wh-micro-' || $2 || '-' || n,
                date_trunc('milliseconds', now()) - interval '2 days' + (n * 100 || ' microseconds')::interval
           FROM generate_series(1, 4) n`,
        [microOwner.id, rid]
      );
      const microWalked = [];
      let microCursor = null;
      let microGuard = 0;
      do {
        const r = await call('GET', `/api/wallet/history?limit=1${microCursor ? `&cursor=${encodeURIComponent(microCursor)}` : ''}`, { token: microOwner.token });
        microWalked.push(...r.body.items);
        microCursor = r.body.nextCursor;
        microGuard++;
      } while (microCursor && microGuard < 20);
      const microSeen = microWalked.filter((t) => t.balanceAfter >= 501 && t.balanceAfter <= 504).map((t) => t.balanceAfter);
      check('cursor ไม่ปัดเศษไมโครวินาที: 4 แถวที่ต่างกันไม่ถึง 1 มิลลิวินาทีเดินด้วย limit=1 ครบ ไม่ตกหล่น ไม่ซ้ำ',
        JSON.stringify(microSeen) === JSON.stringify([504, 503, 502, 501]) && microWalked.length === 5, JSON.stringify(microWalked.map((t) => t.balanceAfter)));
      const cursorOf = (iso, id) => Buffer.from(`${iso}|${id}`, 'utf8').toString('base64url');
      for (const [label, raw] of [
        ['ไม่ใช่ base64 ที่มีโครงสร้าง', 'abc'],
        ['id ไม่ใช่เลข', cursorOf(new Date().toISOString(), 'abc')],
        ['วันที่เสีย', cursorOf('not-a-date', '5')],
        ['id ใหญ่เกิน bigint', cursorOf(new Date().toISOString(), '99999999999999999999999')],
        ['id 19 หลักแต่เกินค่าสูงสุดของ bigint', cursorOf(new Date().toISOString(), '9223372036854775808')],
        ['วันที่ที่ Date.parse รับแต่ Postgres ไม่รับ', cursorOf('Mon Jan 1 2024 10:00:00 GMT+0700', '5')],
        ['วันที่ปีไกลเกิน', cursorOf('+275760-09-13T00:00:00.000Z', '5')],
        ['วันที่ที่ไม่มีจริง (30 ก.พ.)', cursorOf('2026-02-30T00:00:00.000000Z', '5')],
        ['มีส่วนเกินหลัง id', cursorOf(new Date().toISOString(), '5|7')],
        ['id ติดลบ', cursorOf(new Date().toISOString(), '-5')],
      ]) {
        const r = await lim(`?cursor=${encodeURIComponent(raw)}`);
        check(`cursor เสีย (${label}) → 400 ไม่ใช่ 500`, r.status === 400, `${r.status} ${r.text.slice(0, 120)}`);
      }
      check('cursor ซ้ำสองตัว (?cursor=a&cursor=b) → 400 ไม่ใช่ 500', (await lim('?cursor=a&cursor=b')).status === 400);
      check('cursor เสียไม่ทำให้ข้อความ error หลุดรายละเอียดภายใน (ไม่มี stack/SQL)', !/select|stack|invalid input syntax|timestamp/i.test((await lim('?cursor=' + cursorOf(new Date().toISOString(), '99999999999999999999999'))).text));
      check('cursor ของคนอื่นใช้กับบัญชีเราไม่ทำให้เห็นแถวคนอื่น (cursor ไม่ผูกตัวตน แต่คิวรีผูก user_id เสมอ)',
        (await call('GET', `/api/wallet/history?limit=100&cursor=${encodeURIComponent(cursorOf(new Date(Date.now() + 86400000).toISOString(), '999999999'))}`, { token: g2.token })).body.items.every((t) => t.amount === 50));
    }

    // ── 4) T-405: ข้อความไทยของ reason ──
    section('4. CH-3 · IAP-13 — ทุกค่าใน CHECK มีข้อความไทย ไม่มีรหัสอังกฤษหลุด');
    const def = (await query("select pg_get_constraintdef(oid) d from pg_constraint where conname='coin_transactions_reason_check'")).rows[0].d;
    const dbReasons = [...def.matchAll(/'([a-z_]+)'::text/g)].map((m) => m[1]);
    const thai = /[฀-๿]/;
    check(`อ่านค่าจาก CHECK ได้ (${dbReasons.length} ค่า) และรวมทุกค่าที่เอกสารระบุ`,
      ['iap_purchase', 'iap_refund', 'merge_in', 'merge_out', 'match_entry', 'ad_reward', 'item_purchase'].every((r) => dbReasons.includes(r)), dbReasons.join(','));
    const missing = dbReasons.filter((r) => !COIN_REASON_LABELS[r]);
    check('ทุกค่าใน CHECK มี label', missing.length === 0, missing.join(','));
    const notThai = dbReasons.filter((r) => !thai.test(COIN_REASON_LABELS[r] || ''));
    check('ทุก label มีตัวอักษรไทย (ไม่ใช่รหัสอังกฤษ/ว่าง)', notThai.length === 0, notThai.join(','));
    const same = dbReasons.filter((r) => COIN_REASON_LABELS[r] === r);
    check('ไม่มี label ที่เท่ากับรหัสดิบ', same.length === 0, same.join(','));
    const unusedLabels = Object.keys(COIN_REASON_LABELS).filter((k) => !dbReasons.includes(k));
    check('ไม่มี label ค้างของค่าที่ CHECK ไม่รับแล้ว', unusedLabels.length === 0, unusedLabels.join(','));
    const labels = Object.values(COIN_REASON_LABELS);
    check('ไม่มีสอง reason ใช้ข้อความเดียวกัน (ผู้ใช้แยกรายการไม่ออก)', new Set(labels).size === labels.length);

    if (!beta) {
      // เขียนแถวจริงทุก reason แล้วอ่านผ่านเส้น history — reasonLabel ต้องเป็นไทยทุกแถว
      const holder = await newMember('labels');
      let n = 0;
      for (const r of dbReasons) {
        // amount ลบกับ debit-only reason ใช้ INSERT ตรง ๆ เพื่อไม่ติดกติกาของ debit (เทสต์นี้ตรวจแค่การแปล)
        await query(
          `INSERT INTO coin_transactions (user_id, amount, balance_after, reason, reference, created_at)
           VALUES ($1, 1, 1000 + $2, $3, $4, now() - ($2 || ' seconds')::interval)
           ON CONFLICT DO NOTHING`,
          [holder.id, n, r, `qa-wh-label-${r}-${rid}`]
        );
        n++;
      }
      const res = await call('GET', '/api/wallet/history?limit=100', { token: holder.token });
      const items = res.body.items;
      check(`ผ่านเส้น history: ทุก reason (${dbReasons.length}) ได้ reasonLabel เป็นไทย ไม่มีรหัสดิบ`,
        res.status === 200 && items.length >= dbReasons.length && items.every((t) => thai.test(t.reasonLabel) && t.reasonLabel !== t.reason), res.text.slice(0, 200));
      check('reasonLabel ที่ส่งออกตรงกับตารางใน coinReasons.js ทุกแถว', items.every((t) => t.reasonLabel === COIN_REASON_LABELS[t.reason]));
    }
  } finally {
    if (server) server.close();
    await new Promise((r) => setTimeout(r, 300));
    if (closePool) await closePool();
    await admin(`DROP DATABASE IF EXISTS ${DB_NAME} WITH (FORCE)`);
    console.log('\n[cleanup]');
    check('ลบฐานชั่วคราวแล้ว', (await admin(`SELECT count(*)::int c FROM pg_database WHERE datname = '${DB_NAME}'`)).rows[0].c === 0);
  }
  console.log(`\nรวม: ${pass} ผ่าน / ${fail} ไม่ผ่าน`);
  process.exit(fail === 0 ? 0 : 1);
})().catch(async (e) => {
  console.error('ล้มระหว่างเทสต์:', e);
  try { await admin(`DROP DATABASE IF EXISTS ${DB_NAME} WITH (FORCE)`); } catch { /* ไม่มีอะไรทำต่อ */ }
  process.exit(1);
});

// T-1403 🔒 · T-1404 🔒 · T-1405 (design.md GA-5 · GA-6 · GA-7 · MA-16 · AD-11 · RM-5 · test-plan.md TP-1405 ข้อ 4–10)
// guest → สมาชิกใหม่ (อัปเกรดแถวเดิม) · guest → สมาชิกที่มีอยู่ (รวมเหรียญ + ของ) · guestToken ที่ใช้ไม่ได้ → login ปกติ ·
// ทรานแซกชันเดียว (ล้มกลางทาง = ไม่มีสถานะครึ่งเดียว · ไม่ตัด socket) · ล็อกลำดับ id ไม่ deadlock · ยอดตรงทั้งสองฝั่ง ไม่มีโบนัสซ้ำ
//
// ใช้ **ฐานชั่วคราว** fbs_gutest_* ที่สร้าง/migrate/seed/ลบเอง — ไม่แตะฐาน dev เลย (role ต้องมี CREATEDB:
// ตั้ง MIGTEST_ADMIN_URL ให้ชี้ localhost · ไม่ตั้ง = ใช้ DATABASE_URL) · guest ทุกคนสร้างผ่าน POST /api/auth/guest จริง · ไม่ต่อเน็ต
// รันสองโหมด: full = ทุกเคส · beta = guestToken ถูกเมิน (RM-5 · login ปกติ แถว guest เดิมอยู่ต่อบนเครื่อง)
// รอบ 2 (GA-6 ฉบับ 2026-12-22 · GA-12): ย้ายกรอบตอนรวม · สมาชิกที่ถูกปิด login → 403 ACCOUNT_DISABLED ก่อนแตะ guest · guestMerge ในผล login
// รอบ 2 (#113): login สองเครื่อง identity ใหม่เดียวกันด้วย guest คนละตัว (ชน 23505) · รวมเข้าสมาชิกยุค beta ที่ไม่มี signup_bonus ต้องไม่ให้โบนัส · ลำดับล็อกเทียบเลขไม่ใช่สตริง
process.env.RELEASE_MODE = process.env.RELEASE_MODE || 'full';
const crypto = require('crypto');
process.env.GUEST_CREATE_LIMIT_PER_HOUR = '500';
process.env.TRUST_PROXY = '1'; // ให้แต่ละกลุ่มเทสต์สมมติ IP คนละตัวผ่าน X-Forwarded-For (เพดาน login ต่อ IP ไม่ชนกัน)
process.env.JWT_SECRET = crypto.randomBytes(36).toString('base64url');

const path = require('path');
const http = require('http');
const { spawnSync } = require('child_process');
const { Client } = require('pg');
const jwt = require('jsonwebtoken');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const ROOT = path.join(__dirname, '..');
const rid = Math.random().toString(36).slice(2, 8);
const DB_NAME = `fbs_gutest_${rid}`;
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
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sha256hex = (s) => crypto.createHash('sha256').update(s, 'utf8').digest('hex');
const now = () => Math.floor(Date.now() / 1000);
const newSecret = () => crypto.randomBytes(32).toString('hex');

async function admin(sql) {
  const c = new Client({ connectionString: adminUrl.toString() });
  await c.connect();
  try { return await c.query(sql); } finally { await c.end(); }
}
function script(name) {
  const r = spawnSync(process.execPath, [path.join(ROOT, 'server', 'scripts', name)], { env: process.env, encoding: 'utf8', cwd: ROOT, timeout: 120000 });
  return { status: r.status, out: `${r.stdout || ''}${r.stderr || ''}` };
}

function newKey(kid) {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  return { kid, privateKey, publicKey, jwk: { ...publicKey.export({ format: 'jwk' }), kid, alg: 'RS256', use: 'sig' } };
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
  const socks = [];
  try {
    const mig = script('db-migrate.js');
    const seed = script('db-seed.js');
    check('ฐานชั่วคราว: migrate ครบ + seed', mig.status === 0 && seed.status === 0, (mig.out + seed.out).slice(-300));

    const createApp = require(ROOT + '/server/src/app');
    const createRealtimeServer = require(ROOT + '/server/src/realtime');
    const pool = require(ROOT + '/server/src/db/pool');
    closePool = pool.closePool;
    const { query } = pool;
    const { env } = require(ROOT + '/server/src/config/env');
    const { features, releaseMode } = require(ROOT + '/server/src/config/features');
    const full = features.guestUpgrade;
    console.log(`  โหมดที่ทดสอบ: ${releaseMode} (guestUpgrade=${features.guestUpgrade})`);
    const walletRepository = require(ROOT + '/server/src/db/repositories/walletRepository');
    const sessionRevocation = require(ROOT + '/server/src/auth/sessionRevocation');
    const guestUpgrade = require(ROOT + '/server/src/auth/guestUpgrade');
    const authService = require(ROOT + '/server/src/auth/authService');
    const { signAuthToken, verifyAuthToken } = require(ROOT + '/server/src/auth/tokens');
    const { googleClient } = require(ROOT + '/server/src/auth/googleVerify');
    const appleVerify = require(ROOT + '/server/src/auth/appleVerify');
    const { io: ioClient } = require('socket.io-client');

    // ตัวตรวจ Google/Apple ด้วยคีย์ของเทสต์ (เหมือน auth-bearer.test.js) — ไม่ต่อเน็ต
    const APPLE_KEY = newKey('apple-test-kid');
    const GOOGLE_KEY = newKey('google-test-kid');
    const BUNDLE = 'com.example.changeme';
    const CLIENT = `android-${rid}.apps.example.test`;
    googleClient.getFederatedSignonCertsAsync = async () => ({ certs: { [GOOGLE_KEY.kid]: GOOGLE_KEY.publicKey.export({ type: 'spki', format: 'pem' }) }, format: 'PEM' });
    env.googleClientIds = [CLIENT];
    appleVerify.jwksSource.fetch = async () => [APPLE_KEY.jwk];
    env.apple.bundleId = BUNDLE;
    const googleToken = (sub, extra = {}) => jwt.sign(
      { iss: 'https://accounts.google.com', aud: CLIENT, sub, email: `${sub}@example.test`, name: `ชื่อจริง ${sub}`, iat: now(), exp: now() + 600, ...extra },
      GOOGLE_KEY.privateKey, { algorithm: 'RS256', keyid: GOOGLE_KEY.kid });
    const appleToken = (sub, rawNonce, extra = {}) => jwt.sign(
      { iss: 'https://appleid.apple.com', aud: BUNDLE, sub, nonce: sha256hex(rawNonce), iat: now(), exp: now() + 600, ...extra },
      APPLE_KEY.privateKey, { algorithm: 'RS256', keyid: APPLE_KEY.kid });

    server = http.createServer(createApp());
    createRealtimeServer(server);
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const port = server.address().port;

    let ipSeq = 0;
    const nextIp = () => `10.20.${Math.floor(++ipSeq / 200)}.${(ipSeq % 200) + 1}`;
    const call = async (method, p, { token, headers = {}, body } = {}) => {
      const res = await fetch(`http://127.0.0.1:${port}${p}`, {
        method,
        headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      return { status: res.status, body: await res.json().catch(() => null), headers: res.headers };
    };
    // login ผ่านเส้นจริง · แต่ละกลุ่มใช้ IP ของตัวเอง
    const googleLogin = (sub, guestToken, ip = nextIp(), extra = {}) =>
      call('POST', '/api/auth/google', { body: { idToken: googleToken(sub, extra), ...(guestToken !== undefined ? { guestToken } : {}) }, headers: { 'x-forwarded-for': ip } });
    const appleLogin = async (sub, guestToken, ip = nextIp(), fullName) => {
      const nonce = (await call('POST', '/api/auth/apple/nonce', { headers: { 'x-forwarded-for': ip } })).body.nonce;
      return call('POST', '/api/auth/apple', { body: { identityToken: appleToken(sub, nonce), rawNonce: nonce, ...(fullName ? { fullName } : {}), ...(guestToken !== undefined ? { guestToken } : {}) }, headers: { 'x-forwarded-for': ip } });
    };
    const newGuest = async () => {
      const secret = newSecret();
      const r = await call('POST', '/api/auth/guest', { body: { deviceSecret: secret }, headers: { 'x-forwarded-for': nextIp() } });
      if (r.status !== 200) throw new Error(`สร้าง guest ไม่สำเร็จ: ${r.status} ${JSON.stringify(r.body)}`);
      return { secret, token: r.body.token, id: r.body.user.id };
    };
    const rowOf = async (id) => (await query('SELECT * FROM users WHERE id = $1', [id])).rows[0];
    const ledger = async (id) => (await query('SELECT amount, balance_after, reason, reference FROM coin_transactions WHERE user_id = $1 ORDER BY id', [id])).rows;
    const itemsOf = async (id) => (await query('SELECT item_code, qty FROM user_items WHERE user_id = $1 ORDER BY item_code', [id])).rows;
    const me = (token) => call('GET', '/api/auth/me', { token });
    const sumLedger = async (id) => Number((await query('SELECT COALESCE(sum(amount), 0) AS s FROM coin_transactions WHERE user_id = $1', [id])).rows[0].s);
    // invariant: ยอดคงเหลือ = ผลรวมสมุดบัญชี (§3.4)
    const balanceMatchesLedger = async (...ids) => {
      for (const id of ids) if ((await rowOf(id)).coin_balance !== (await sumLedger(id))) return false;
      return true;
    };
    const connect = (token) => new Promise((resolve, reject) => {
      const s = ioClient(`http://127.0.0.1:${port}`, { transports: ['websocket'], reconnection: false, auth: { token } });
      s.__reason = null;
      s.on('disconnect', (reason) => { s.__reason = reason; });
      s.on('connect', () => { socks.push(s); resolve(s); });
      s.on('connect_error', reject);
    });
    const waitDisconnected = async (s, ms = 2500) => {
      for (let t = 0; t < ms && s.__reason === null; t += 50) await sleep(50);
      return s.__reason !== null;
    };
    const fund = (id, amount) => walletRepository.credit(id, amount, 'admin_adjust', `gu-fund-${id}-${rid}`);
    const itemCodes = (await query('SELECT code FROM item_catalog ORDER BY code LIMIT 3')).rows.map((r) => r.code);
    const giveItem = (id, code, qty = 1) => query('INSERT INTO user_items (user_id, item_code, qty) VALUES ($1, $2, $3)', [id, code, qty]);
    check('seed มีสินค้าในแคตตาล็อกอย่างน้อย 3 แถวไว้ทดสอบการย้ายของ', itemCodes.length === 3, JSON.stringify(itemCodes));
    const PUBLIC_KEYS = ['avatar', 'coins', 'email', 'id', 'kind', 'needsName', 'provider', 'publicName'];

    // ───────────────────────────────────────────────────────────────────────────────────────────
    if (!full) {
      section('beta (RM-5): guestToken ถูกเมิน — login ปกติ แถว guest เดิมอยู่ต่อบนเครื่อง');
      const g = await newGuest();
      const sock = await connect(g.token);
      const r = await googleLogin(`gu-b-${rid}`, g.token);
      check('beta: Google login พร้อม guestToken → 200 สมาชิกใหม่ (ไม่ใช่แถวของ guest)', r.status === 200 && r.body.user.kind === 'member' && r.body.user.id !== g.id, JSON.stringify(r.body));
      check("beta: guestMerge = 'none' (เมิน guestToken)", r.body.guestMerge === 'none', JSON.stringify(r.body.guestMerge));
      const gRow = await rowOf(g.id);
      check('beta: แถว guest ไม่ถูกแตะ — ยังเป็น guest · ใช้งานอยู่ · hash เดิม · token_version เดิม · ไม่ถูกรวม',
        gRow.account_kind === 'guest' && gRow.is_active && gRow.guest_device_hash === sha256hex(g.secret) && gRow.token_version === 0 && gRow.merged_into_user_id === null && gRow.google_id === null, JSON.stringify(gRow));
      check('beta: token guest ยังใช้ได้ · socket ไม่หลุด', (await me(g.token)).status === 200 && !(await waitDisconnected(sock, 400)));
      const ra = await appleLogin(`gu-ba-${rid}`, g.token);
      check('beta: Apple login พร้อม guestToken → สมาชิกใหม่ แถว guest ไม่ถูกแตะ', ra.status === 200 && ra.body.user.id !== g.id && (await rowOf(g.id)).account_kind === 'guest');
      // มีสมาชิกอยู่แล้ว + guestToken → ไม่รวม
      const again = await googleLogin(`gu-b-${rid}`, g.token);
      check('beta: สมาชิกที่มีอยู่ + guestToken → ไม่รวม (guest ยังอยู่ ไม่ถูกปิด)', again.status === 200 && again.body.user.id === r.body.user.id && (await rowOf(g.id)).is_active && (await rowOf(g.id)).merged_into_user_id === null);
      check('beta: ไม่มีแถวสมุดบัญชีเกิดขึ้นเลย (ไม่มีโบนัส · ไม่มี merge_*)', Number((await query('SELECT count(*) AS c FROM coin_transactions')).rows[0].c) === 0);
    } else {
      // ─────────────────────────────────────────────────────────────────────────────────────────
      section('1. GA-5 · T-1403 — guest → สมาชิกใหม่ (Google): แปลงแถวเดิม · โบนัส 10 ครั้งเดียว · ทรานแซกชันเดียว');
      const g = await newGuest();
      await fund(g.id, 30);
      await giveItem(g.id, itemCodes[0]);
      const sockOld = await connect(g.token);
      const before = await rowOf(g.id);
      const sub = `gu-g1-${rid}`;
      const r = await googleLogin(sub, g.token);
      check("Google login + guestToken ของ guest ใหม่ → 200 { token, user, guestMerge:'upgraded' } (GA-12)", r.status === 200 && Object.keys(r.body).sort().join() === 'guestMerge,token,user' && r.body.guestMerge === 'upgraded', JSON.stringify(r.body).slice(0, 200));
      const u = r.body.user;
      check('user = แถวเดิมของ guest (id เดิม) · kind=member · provider=google · needsName=true (PN-7) · ไม่มีฟิลด์ภายใน',
        u.id === g.id && u.kind === 'member' && u.provider === 'google' && u.needsName === true && Object.keys(u).sort().join() === PUBLIC_KEYS.join(), JSON.stringify(u));
      check('เหรียญ = 30 เดิม + โบนัส 10 = 40 (เหรียญ/ประวัติอยู่แถวเดิม ไม่ถูกย้าย)', u.coins === 40 && (await rowOf(g.id)).coin_balance === 40, JSON.stringify(u));
      const row = await rowOf(g.id);
      check('แถวในฐาน: account_kind=member · google_id ใส่ · email ใส่ · display_name ใส่ · guest_device_hash=NULL · is_active · ไม่ถูกรวม',
        row.account_kind === 'member' && row.google_id === sub && row.email === `${sub}@example.test` && row.display_name === `ชื่อจริง ${sub}` && row.guest_device_hash === null && row.is_active && row.merged_into_user_id === null, JSON.stringify(row));
      check('token_version +1 พอดี (ผ่าน withRevocation) · ชื่อยังเป็น guest<เลข> · public_name_set_at ยัง NULL (ต้องตั้งเอง)',
        row.token_version === before.token_version + 1 && row.public_name === before.public_name && /^guest\d+$/.test(row.public_name) && row.public_name_set_at === null, JSON.stringify(row));
      const led = await ledger(g.id);
      check('สมุดบัญชี: ของเดิม admin_adjust +30 อยู่ครบ · signup_bonus +10 หนึ่งแถว reference user:<id> · balance_after ถูก',
        led.length === 2 && led[0].reason === 'admin_adjust' && led[0].amount === 30 && led[1].reason === 'signup_bonus' && led[1].amount === 10 && led[1].reference === `user:${g.id}` && led[1].balance_after === 40, JSON.stringify(led));
      check('ของใน user_items อยู่แถวเดิมครบ ไม่ถูกย้ายไปไหน', JSON.stringify(await itemsOf(g.id)) === JSON.stringify([{ item_code: itemCodes[0], qty: 1 }]));
      const claims = verifyAuthToken(r.body.token);
      check('token ใหม่: sub = id เดิม · tv = token_version ใหม่ · kind=member · ใช้ /me ได้และเป็น member', claims.sub === String(g.id) && claims.tv === row.token_version && claims.kind === 'member' && (await me(r.body.token)).body.user.kind === 'member');
      check('token guest เก่าใช้ไม่ได้ทันที (401) — ตัดสินจากแถวในฐาน ไม่ใช่ claim kind', (await me(g.token)).status === 401);
      check('socket เดิมของ guest หลุดหลัง COMMIT (MA-16 · TP-MA16 ข้อ 5)', await waitDisconnected(sockOld), String(sockOld.__reason));
      let reconnectErr = null;
      await connect(g.token).catch((e) => { reconnectErr = e.message; });
      check('เชื่อม socket ใหม่ด้วย token guest เก่า → ถูกปฏิเสธ · ด้วย token ใหม่ → ผ่าน', reconnectErr !== null && Boolean(await connect(r.body.token)));
      check('device secret เดิมไม่ผูกกับแถวนี้อีก — POST /auth/guest ด้วย secret เดิมได้ guest ใหม่คนละ id (ไม่ใช่สมาชิกคนนี้)',
        await (async () => { const x = await call('POST', '/api/auth/guest', { body: { deviceSecret: g.secret }, headers: { 'x-forwarded-for': nextIp() } }); return x.status === 200 && x.body.user.id !== g.id && x.body.user.kind === 'guest'; })());

      // login ซ้ำ — ไม่มีโบนัสซ้ำ · ไม่เกิดบัญชีที่สอง
      const r2 = await googleLogin(sub);
      check("login ปกติของสมาชิกที่มีอยู่ → guestMerge = 'none'", r2.body.guestMerge === 'none', JSON.stringify(r2.body.guestMerge));
      const r3 = await googleLogin(sub, g.token); // guestToken เก่า (token_version ขยับแล้ว) → login ปกติ
      check('login ซ้ำ (ไม่แนบ / แนบ guestToken เก่า) → บัญชีเดิม · 40 เหรียญ · ไม่มีโบนัสที่สอง',
        r2.status === 200 && r3.status === 200 && r2.body.user.id === g.id && r3.body.user.id === g.id && r3.body.user.coins === 40
        && (await ledger(g.id)).filter((x) => x.reason === 'signup_bonus').length === 1);
      check('สมาชิกด้วย google_id นี้มีแถวเดียว', Number((await query('SELECT count(*) AS c FROM users WHERE google_id = $1', [sub])).rows[0].c) === 1);
      check('invariant: ยอด = ผลรวมสมุดบัญชี', await balanceMatchesLedger(g.id));

      // ─────────────────────────────────────────────────────────────────────────────────────────
      section('2. GA-5 — guest → สมาชิกใหม่ผ่าน Apple (email/ชื่อ จาก Apple ครั้งแรก)');
      const ga = await newGuest();
      const subA = `gu-a1-${rid}`;
      const ra = await appleLogin(subA, ga.token, nextIp(), { givenName: 'สมชาย', familyName: 'ทดสอบ' });
      const rowA = await rowOf(ga.id);
      check('Apple login + guestToken → แถวเดิม · provider=apple · member · โบนัส 10', ra.status === 200 && ra.body.user.id === ga.id && ra.body.user.kind === 'member' && ra.body.user.provider === 'apple' && ra.body.user.coins === 10, JSON.stringify(ra.body));
      check('แถว: apple_id ใส่ · google_id NULL · guest_device_hash NULL · display_name จาก fullName · token_version +1',
        rowA.apple_id === subA && rowA.google_id === null && rowA.guest_device_hash === null && rowA.display_name === 'สมชาย ทดสอบ' && rowA.token_version === 1, JSON.stringify(rowA));
      check('token guest เก่า 401', (await me(ga.token)).status === 401);
      check("Apple อัปเกรด → guestMerge = 'upgraded'", ra.body.guestMerge === 'upgraded', JSON.stringify(ra.body.guestMerge));

      // ─────────────────────────────────────────────────────────────────────────────────────────
      section('3. GA-6 · T-1404 — guest → สมาชิกที่มีอยู่แล้ว: เหรียญ merge_out/merge_in · ของย้าย/ทิ้ง · ไม่มีโบนัส');
      const subM = `gu-m1-${rid}`;
      const m = (await googleLogin(subM)).body; // สมาชิกที่มีอยู่ (ได้โบนัส 10)
      await fund(m.user.id, 25); // 35
      await giveItem(m.user.id, itemCodes[1], 1); // สมาชิกมี item1 อยู่แล้ว
      const gm = await newGuest();
      await fund(gm.id, 50);
      await giveItem(gm.id, itemCodes[0], 1); // ย้ายตาม
      await giveItem(gm.id, itemCodes[1], 1); // สมาชิกมีแล้ว → ทิ้ง
      const sockG = await connect(gm.token);
      const sockM = await connect(m.token);
      const memberBefore = await rowOf(m.user.id);
      const gBefore = await rowOf(gm.id);
      const rm = await googleLogin(subM, gm.token);
      check('Google login (สมาชิกเดิม) + guestToken → 200 บัญชีของสมาชิกเดิม · เหรียญ 35 + 50 = 85 · ไม่มี needsName ใหม่เกิดจากการรวม',
        rm.status === 200 && rm.body.user.id === m.user.id && rm.body.user.kind === 'member' && rm.body.user.coins === 85, JSON.stringify(rm.body));
      check("รวมเข้าสมาชิกที่มีอยู่ → guestMerge = 'merged' (GA-12)", rm.body.guestMerge === 'merged', JSON.stringify(rm.body.guestMerge));
      const gAfter = await rowOf(gm.id);
      const mAfter = await rowOf(m.user.id);
      check('แถว guest: is_active=false · merged_into_user_id=สมาชิก · guest_device_hash=NULL · coin_balance=0 · token_version +1 · ยังเป็น guest · แถวไม่ถูกลบ (GA-10)',
        gAfter.is_active === false && String(gAfter.merged_into_user_id) === String(m.user.id) && gAfter.guest_device_hash === null && gAfter.coin_balance === 0
        && gAfter.token_version === gBefore.token_version + 1 && gAfter.account_kind === 'guest' && gAfter.google_id === null, JSON.stringify(gAfter));
      const lg = await ledger(gm.id);
      const lm = await ledger(m.user.id);
      const out = lg.find((x) => x.reason === 'merge_out');
      const into = lm.find((x) => x.reason === 'merge_in');
      check('merge_out −50 ที่ guest (balance_after 0) · merge_in +50 ที่สมาชิก (balance_after 85) · reference = merge:<guest_id> ทั้งสองบรรทัด · ยอดตรงกัน',
        out && into && out.amount === -50 && out.balance_after === 0 && into.amount === 50 && into.balance_after === 85
        && out.reference === `merge:${gm.id}` && into.reference === `merge:${gm.id}` && out.amount + into.amount === 0, JSON.stringify([lg, lm]));
      check('ไม่มีโบนัสใหม่ (สมาชิกมี signup_bonus เดิมหนึ่งแถว) · guest ไม่ได้โบนัส · แถวเดิมของสมาชิกไม่ถูกแก้',
        lm.filter((x) => x.reason === 'signup_bonus').length === 1 && lg.filter((x) => x.reason === 'signup_bonus').length === 0 && lm.length === 3);
      check('user_items: ชิ้นที่สมาชิกไม่มี → ย้ายตาม · ชิ้นที่มีแล้ว → ทิ้งไม่คืนเหรียญ · แถวของ guest ถูกลบหมด',
        JSON.stringify(await itemsOf(m.user.id)) === JSON.stringify([{ item_code: itemCodes[0], qty: 1 }, { item_code: itemCodes[1], qty: 1 }].sort((a, b) => (a.item_code < b.item_code ? -1 : 1)))
        && (await itemsOf(gm.id)).length === 0, JSON.stringify([await itemsOf(m.user.id), await itemsOf(gm.id)]));
      check('ไม่มีรายการคืนเหรียญสำหรับชิ้นที่ทิ้ง (ไม่มี refund / item_purchase ใหม่)', ![...lg, ...lm].some((x) => ['refund', 'item_purchase'].includes(x.reason)));
      check('invariant: ยอด = ผลรวมสมุดบัญชี ทั้งสองบัญชี', await balanceMatchesLedger(m.user.id, gm.id));
      check('แถวสมาชิกไม่ถูกเพิ่ม token_version (token เดิมของสมาชิกยังใช้ได้ · ไม่ถูกเตะ)', mAfter.token_version === memberBefore.token_version && (await me(m.token)).status === 200);
      check('socket ของ guest หลุด (ทั้งแถว guest — MA-16) · socket ของสมาชิกไม่หลุด', (await waitDisconnected(sockG)) && !(await waitDisconnected(sockM, 400)), `${sockG.__reason} / ${sockM.__reason}`);
      check('token guest ใช้ไม่ได้ (401) · POST /auth/guest ด้วย secret เดิมได้บัญชี guest ใหม่ ไม่ฟื้นแถวที่ถูกรวม',
        (await me(gm.token)).status === 401
        && await (async () => { const x = await call('POST', '/api/auth/guest', { body: { deviceSecret: gm.secret }, headers: { 'x-forwarded-for': nextIp() } }); return x.status === 200 && x.body.user.id !== gm.id; })());
      // ใช้ guestToken เดิมซ้ำ → login ปกติ ไม่รวมซ้ำ ไม่มีรายการเหรียญเพิ่ม
      const rm2 = await googleLogin(subM, gm.token);
      check('guestToken ของ guest ที่ถูกรวมแล้ว → login ปกติ (ไม่ล้ม) · ยอดยัง 85 · สมุดบัญชีไม่เพิ่ม', rm2.status === 200 && rm2.body.user.coins === 85 && (await ledger(m.user.id)).length === 3 && (await ledger(gm.id)).length === 2);

      // guest ยอด 0 ไม่มีบรรทัดเหรียญ
      const g0 = await newGuest();
      const subZ = `gu-z-${rid}`;
      await googleLogin(subZ);
      const rz = await googleLogin(subZ, g0.token);
      check('guest ยอด 0 → รวมได้ แต่ไม่มีบรรทัด merge_out/merge_in เลย · guest ถูกปิด · สมาชิกยอดเดิม 10',
        rz.status === 200 && rz.body.user.coins === 10 && (await ledger(g0.id)).length === 0 && (await ledger(rz.body.user.id)).every((x) => !x.reason.startsWith('merge')) && (await rowOf(g0.id)).is_active === false);

      // รวมผ่าน Apple
      const subAm = `gu-am-${rid}`;
      const am = (await appleLogin(subAm)).body;
      const gap = await newGuest();
      await fund(gap.id, 7);
      const ramg = await appleLogin(subAm, gap.token);
      check('Apple: สมาชิกเดิม + guestToken → รวม 10 + 7 = 17 · merge_in/out reference merge:<guest>', ramg.status === 200 && ramg.body.user.id === am.user.id && ramg.body.user.coins === 17
        && (await ledger(gap.id)).some((x) => x.reason === 'merge_out' && x.amount === -7) && (await ledger(am.user.id)).some((x) => x.reason === 'merge_in' && x.reference === `merge:${gap.id}`));

      // กรอบ (GA-6 ฉบับ 2026-12-22): ย้ายแถว user_frames · คงที่มา/ฤดูกาล/เวลาที่ได้ · ซ้ำ = ทิ้งของ guest · ไม่ย้ายการใส่ · ไม่ผ่านด่าน betaFrame
      const subF = `gu-fr-${rid}`;
      const fm = (await googleLogin(subF)).body;
      const fg = await newGuest();
      const T0 = '2020-01-02T03:04:05.000Z';
      const T1 = '2024-05-06T07:08:09.000Z';
      await query(`INSERT INTO user_frames (user_id, frame_code, source, season_id, acquired_at) VALUES
        ($1, 'aura_storm', 'purchase', NULL, $3), ($1, 'trophy_golden_ball', 'purchase', NULL, $3), ($1, 'beta_tester', 'event', NULL, $3), ($1, 'rank_1_s', 'rank', 1, $3),
        ($2, 'aura_storm', 'purchase', NULL, $4), ($2, 'trophy_silver_cup', 'purchase', NULL, $4)`, [fg.id, fm.user.id, T0, T1]);
      await query("UPDATE users SET equipped_frame_code = 'aura_storm' WHERE id = $1", [fg.id]);
      await query("UPDATE users SET equipped_frame_code = 'trophy_silver_cup' WHERE id = $1", [fm.user.id]);
      const framesOf = async (id) => (await query("SELECT frame_code, source, season_id, to_char(acquired_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS') AS at FROM user_frames WHERE user_id = $1 ORDER BY frame_code", [id])).rows;
      const rf = await googleLogin(subF, fg.token);
      check('กรอบ: รวมสำเร็จ (merged)', rf.status === 200 && rf.body.guestMerge === 'merged' && rf.body.user.id === fm.user.id, JSON.stringify(rf.body));
      const mFrames = await framesOf(fm.user.id);
      check('กรอบ: สมาชิกมี 5 กรอบ — ของ guest ที่ไม่ซ้ำย้ายมาครบ (trophy_golden_ball · beta_tester event · rank_1_s season 1) พร้อม source/season/เวลาเดิม',
        JSON.stringify(mFrames.filter((x) => x.frame_code !== 'aura_storm' && x.frame_code !== 'trophy_silver_cup')) === JSON.stringify([
          { frame_code: 'beta_tester', source: 'event', season_id: null, at: '2020-01-02T03:04:05' },
          { frame_code: 'rank_1_s', source: 'rank', season_id: 1, at: '2020-01-02T03:04:05' },
          { frame_code: 'trophy_golden_ball', source: 'purchase', season_id: null, at: '2020-01-02T03:04:05' }]) && mFrames.length === 5, JSON.stringify(mFrames));
      check('กรอบ: aura_storm ที่สมาชิกมีอยู่แล้ว → แถวเดิมของสมาชิกไม่ถูกแก้ (เวลา T1 ไม่ใช่ T0) · ของ guest ถูกทิ้ง ไม่ซ้ำ',
        mFrames.filter((x) => x.frame_code === 'aura_storm').length === 1 && mFrames.find((x) => x.frame_code === 'aura_storm').at === '2024-05-06T07:08:09');
      check('กรอบ: guest ไม่เหลือแถว user_frames เลย', (await framesOf(fg.id)).length === 0);
      check('กรอบ: ไม่ย้ายการใส่ — สมาชิกยังใส่ trophy_silver_cup (ไม่ใช่ aura_storm ของ guest)', (await rowOf(fm.user.id)).equipped_frame_code === 'trophy_silver_cup', String((await rowOf(fm.user.id)).equipped_frame_code));
      check('กรอบ: ไม่ติดด่าน betaFrame — full ปิด betaFrame เสมอ แต่ beta_tester (event) ของ guest ยังย้ายมาได้', features.betaFrame === false && mFrames.some((x) => x.frame_code === 'beta_tester'), String(features.betaFrame));
      const fz = await newGuest(); // guest ไม่มีกรอบ → รวมได้ ไม่มีอะไรเกิด
      check('กรอบ: guest ไม่มีกรอบ → รวมได้ปกติ กรอบสมาชิกเท่าเดิม', (await googleLogin(subF, fz.token)).body.guestMerge === 'merged' && (await framesOf(fm.user.id)).length === 5);
      // กรอบถูกย้ายในทรานแซกชันเดียวกับเหรียญ: ล้มกลางทาง (เหมือนหัวข้อ 5) = กรอบของ guest ยังอยู่ — ครอบด้วยหัวข้อ 5 ที่ ROLLBACK ทั้งก้อน (ตรวจเพิ่มด้านล่าง)

      // ─────────────────────────────────────────────────────────────────────────────────────────
      section('4. GA-7 — guestToken ที่ใช้ไม่ได้ → login ปกติ ไม่ล้ม · ไม่รวม · ไม่อัปเกรด');
      // (ก) token ของสมาชิก — สมาชิก → สมาชิก ห้าม
      const memA = (await googleLogin(`gu-ma-${rid}`)).body;
      await fund(memA.user.id, 20);
      const subB = `gu-mb-${rid}`;
      const rB = await googleLogin(subB, memA.token);
      check('(ก) guestToken = token ของสมาชิก → login ปกติเป็นสมาชิกใหม่ B · A ไม่ถูกแตะ (ยอด 30 · ใช้งาน · token ใช้ได้) · B ได้แค่โบนัส 10',
        rB.status === 200 && rB.body.user.id !== memA.user.id && rB.body.user.coins === 10 && (await rowOf(memA.user.id)).coin_balance === 30 && (await rowOf(memA.user.id)).is_active && (await me(memA.token)).status === 200);
      // สมาชิก → สมาชิกที่มีอยู่
      const rBA = await googleLogin(subB, memA.token);
      check('(ก2) สมาชิก B ที่มีอยู่ + guestToken = token ของสมาชิก A → ไม่รวม (ไม่มีเหรียญย้าย)', rBA.status === 200 && rBA.body.user.id === rB.body.user.id && rBA.body.user.coins === 10 && (await rowOf(memA.user.id)).coin_balance === 30);
      // (ข) token ที่อ้าง kind=guest แต่แถวเป็นสมาชิก (claim ไม่ใช่ที่มาของสิทธิ์ — MA-4)
      const forged = signAuthToken({ id: memA.user.id, token_version: (await rowOf(memA.user.id)).token_version, account_kind: 'guest' });
      check('(ข) token เซ็นถูกต้องแต่ claim kind=guest ทั้งที่แถวเป็นสมาชิก → ไม่ถูกมองเป็น guest (ตัดสินจากแถวในฐาน)', verifyAuthToken(forged).kind === 'guest'
        && (await googleLogin(`gu-mc-${rid}`, forged)).body.user.id !== memA.user.id && (await rowOf(memA.user.id)).coin_balance === 30);
      // (ค) guest ที่ is_active=false (ปิดโดยแอดมิน) ทั้งที่ token_version ตรง
      const gOff = await newGuest();
      await fund(gOff.id, 12);
      await query('UPDATE users SET is_active = false WHERE id = $1', [gOff.id]); // fixture: ปิดโดยไม่เพิ่ม token_version
      const subOff = `gu-off-${rid}`;
      const rOff = await googleLogin(subOff, gOff.token);
      check('(ค) guest ที่ is_active=false → login ปกติสมาชิกใหม่ · guest ไม่ถูกอัปเกรด/รวม · เหรียญ 12 ยังที่เดิม',
        rOff.status === 200 && rOff.body.user.id !== gOff.id && rOff.body.user.coins === 10 && (await rowOf(gOff.id)).account_kind === 'guest' && (await rowOf(gOff.id)).coin_balance === 12 && (await rowOf(gOff.id)).merged_into_user_id === null);
      // (ง) token_version เก่า (guest ออกจากระบบ/ถูกเพิ่มเวอร์ชัน)
      const gOld = await newGuest();
      await sessionRevocation.revokeUserSessions(gOld.id);
      const rOld = await googleLogin(`gu-old-${rid}`, gOld.token);
      check('(ง) guestToken ที่ token_version เก่า → login ปกติสมาชิกใหม่ · แถว guest ไม่ถูกแปลง', rOld.status === 200 && rOld.body.user.id !== gOld.id && (await rowOf(gOld.id)).account_kind === 'guest');
      // (จ) รูปแบบผิด/ปลอม/หมดอายุ/ไม่มีบัญชี — ทุกอย่างไม่ทำให้ login ล้ม
      const gOk = await newGuest();
      const bogus = [
        ['สตริงมั่ว', 'not-a-jwt'],
        ['ลายเซ็นผิด (secret อื่น)', jwt.sign({ sub: String(gOk.id), tv: 0, kind: 'guest' }, 'x'.repeat(40), { issuer: 'football-blacksheep' })],
        ['หมดอายุ', jwt.sign({ sub: String(gOk.id), tv: 0, kind: 'guest' }, env.jwtSecret, { issuer: 'football-blacksheep', expiresIn: -10 })],
        ['sub ไม่มีบัญชี', jwt.sign({ sub: '999999999', tv: 0, kind: 'guest' }, env.jwtSecret, { issuer: 'football-blacksheep' })],
        ['ไม่ใช่สตริง (ตัวเลข)', 12345],
        ['ไม่ใช่สตริง (object)', { $ne: null }],
        ['ไม่ใช่สตริง (array)', [g.token]],
        ['สตริงว่าง/ช่องว่าง', '   '],
        ['ยาวเกินกำหนด', 'a'.repeat(9000)],
        ['null', null],
      ];
      let allOk = true;
      for (const [label, value] of bogus) {
        const rr = await googleLogin(`gu-bg-${label.length}-${rid}`, value);
        if (rr.status !== 200 || rr.body.user.kind !== 'member') { allOk = false; console.log(`    ✗ ${label}: ${rr.status} ${JSON.stringify(rr.body)}`); }
      }
      check('(จ) guestToken ผิดรูป/ปลอม/หมดอายุ/ไม่มีบัญชี/ไม่ใช่สตริง/ยาวเกิน/null ทุกแบบ → login ปกติ 200 (ไม่ล้ม)', allOk);
      check('(จ) หลังทั้งหมดนั้น guest ตัวอย่างไม่ถูกแตะ', (await rowOf(gOk.id)).account_kind === 'guest' && (await rowOf(gOk.id)).is_active && (await me(gOk.token)).status === 200);
      // (ฉ) ปลายทางเป็นสมาชิกที่ถูกปิด → ไม่รวม
      const subDead = `gu-dead-${rid}`;
      const dead = (await googleLogin(subDead)).body;
      await query('UPDATE users SET is_active = false WHERE id = $1', [dead.user.id]);
      const gToDead = await newGuest();
      await fund(gToDead.id, 9);
      await googleLogin(subDead, gToDead.token);
      check('(ฉ) สมาชิกปลายทางถูกปิด → ไม่รวม (เหรียญไม่ติดในบัญชีที่เข้าไม่ได้) · guest ยังอยู่ครบ', (await rowOf(gToDead.id)).is_active && (await rowOf(gToDead.id)).coin_balance === 9 && (await rowOf(gToDead.id)).merged_into_user_id === null);
      // (ช) token ของ Google/Apple ไม่ผ่าน → 401 และ guest ไม่ถูกแตะ (ไม่อ่านฐานก่อนยืนยัน provider)
      const gBad = await newGuest();
      const bad = await call('POST', '/api/auth/google', { body: { idToken: 'junk', guestToken: gBad.token }, headers: { 'x-forwarded-for': nextIp() } });
      check('(ช) idToken ของ Google ผิด + guestToken ถูก → 401 · guest ไม่ถูกแตะ · token ยังใช้ได้', bad.status === 401 && (await rowOf(gBad.id)).account_kind === 'guest' && (await me(gBad.token)).status === 200);
      // (ซ) ไม่มีเส้นให้เลือกปลายทางเอง (AD-11) — body ที่ยัดฟิลด์แปลก ๆ ไม่เปลี่ยนปลายทาง
      const gSteal = await newGuest();
      await fund(gSteal.id, 40);
      const victim = (await googleLogin(`gu-victim-${rid}`)).body;
      const rs = await call('POST', '/api/auth/google', { body: { idToken: googleToken(`gu-self-${rid}`), guestToken: gSteal.token, mergeInto: victim.user.id, targetUserId: victim.user.id, userId: victim.user.id }, headers: { 'x-forwarded-for': nextIp() } });
      check('(ซ) AD-11: ฟิลด์ mergeInto/targetUserId/userId ใน body ไม่มีผล — guest ถูกอัปเกรดเป็นบัญชีตัวเอง ไม่ใช่โอนให้คนอื่น · เหรียญเหยื่อไม่เปลี่ยน',
        rs.status === 200 && rs.body.user.id === gSteal.id && rs.body.user.coins === 50 && (await rowOf(victim.user.id)).coin_balance === 10);

      // ─────────────────────────────────────────────────────────────────────────────────────────
      section('5. ทรานแซกชันเดียว — ล้มกลางทาง = ไม่มีสถานะครึ่งเดียว · ไม่ตัด socket (ROLLBACK)');
      const realApply = walletRepository.applyDelta;
      const failOn = (n) => { let c = 0; walletRepository.applyDelta = async (...a) => { c += 1; if (c === n) throw new Error('จำลองล้มกลางทาง'); return realApply(...a); }; };
      try {
        // รวม: ล้มตอน merge_in (บรรทัดที่สอง) — merge_out ที่เขียนไปแล้วต้องถูกยกเลิก
        const subRb = `gu-rb-${rid}`;
        const mb = (await googleLogin(subRb)).body;
        const gr = await newGuest();
        await fund(gr.id, 33);
        await giveItem(gr.id, itemCodes[2]);
        const sockR = await connect(gr.token);
        const snapG = JSON.stringify(await rowOf(gr.id));
        const snapM = JSON.stringify(await rowOf(mb.user.id));
        const ledG = JSON.stringify(await ledger(gr.id));
        const ledM = JSON.stringify(await ledger(mb.user.id));
        failOn(2);
        const rr = await googleLogin(subRb, gr.token);
        walletRepository.applyDelta = realApply;
        check('รวมล้มที่ merge_in → login ตอบ 5xx (ไม่ใช่ login สำเร็จครึ่งเดียว)', rr.status >= 500, `${rr.status}`);
        check('ROLLBACK: แถว guest/สมาชิก · สมุดบัญชีทั้งสองฝั่ง · user_items ไม่เปลี่ยนเลย',
          JSON.stringify(await rowOf(gr.id)) === snapG && JSON.stringify(await rowOf(mb.user.id)) === snapM && JSON.stringify(await ledger(gr.id)) === ledG && JSON.stringify(await ledger(mb.user.id)) === ledM
          && JSON.stringify(await itemsOf(gr.id)) === JSON.stringify([{ item_code: itemCodes[2], qty: 1 }]) && (await itemsOf(mb.user.id)).length === 0);
        check('ROLLBACK ไม่ตัด socket · token guest ยังใช้ได้', !(await waitDisconnected(sockR, 500)) && (await me(gr.token)).status === 200);
        const retry = await googleLogin(subRb, gr.token);
        check('ลองใหม่หลังล้ม → รวมสำเร็จตามปกติ (33 + 10 = 43)', retry.status === 200 && retry.body.user.coins === 43 && (await rowOf(gr.id)).is_active === false);

        // อัปเกรด: ล้มตอนให้โบนัส — การแปลงแถว + token_version ที่ทำไปแล้วต้องถูกยกเลิก
        const gu = await newGuest();
        await fund(gu.id, 5);
        const sockU = await connect(gu.token);
        const snapU = JSON.stringify(await rowOf(gu.id));
        const ledU = JSON.stringify(await ledger(gu.id));
        failOn(1);
        const ru = await googleLogin(`gu-rbu-${rid}`, gu.token);
        walletRepository.applyDelta = realApply;
        check('อัปเกรดล้มตอนให้โบนัส → 5xx · แถวยังเป็น guest เดิมทุกคอลัมน์ (identity/token_version/hash) · สมุดบัญชีเดิม · ไม่มีสมาชิกเกิดใหม่',
          ru.status >= 500 && JSON.stringify(await rowOf(gu.id)) === snapU && JSON.stringify(await ledger(gu.id)) === ledU
          && Number((await query('SELECT count(*) AS c FROM users WHERE google_id = $1', [`gu-rbu-${rid}`])).rows[0].c) === 0, `${ru.status}`);
        check('อัปเกรดล้ม: socket ไม่หลุด · token guest ใช้ได้', !(await waitDisconnected(sockU, 500)) && (await me(gu.token)).status === 200);
        const retryU = await googleLogin(`gu-rbu-${rid}`, gu.token);
        check('ลองใหม่หลังล้ม → อัปเกรดสำเร็จ (5 + 10 = 15)', retryU.status === 200 && retryU.body.user.id === gu.id && retryU.body.user.coins === 15);
      } finally {
        walletRepository.applyDelta = realApply;
      }

      // ─────────────────────────────────────────────────────────────────────────────────────────
      section('6. ขนานกัน — ไม่ deadlock (ล็อก id น้อยไปมาก) · ไม่รวมซ้ำ · ไม่มีโบนัสซ้ำ · ยอดรวมคงที่');
      // (ก) หลายรวมพร้อมกัน ทั้ง guest id < สมาชิก และ guest id > สมาชิก (ลำดับล็อกสลับกัน) เข้าสมาชิกคนเดียวกัน
      const subP = `gu-par-${rid}`;
      const pm = (await googleLogin(subP)).body; // สมาชิก id ต่ำ
      const guestsHi = [];
      for (let i = 0; i < 4; i += 1) { const x = await newGuest(); await fund(x.id, 10 * (i + 1)); guestsHi.push(x); }
      const lowMember2 = (await googleLogin(`gu-par2-${rid}`)).body;
      // สมาชิก id สูงกว่า guest บางตัว: สร้าง guest ก่อน สมาชิกทีหลัง
      const guestsLo = [];
      for (let i = 0; i < 3; i += 1) { const x = await newGuest(); await fund(x.id, 100 + i); guestsLo.push(x); }
      const hiMember = (await googleLogin(`gu-par3-${rid}`)).body;
      const jobs = [
        ...guestsHi.map((x) => googleLogin(subP, x.token)),
        ...guestsLo.map((x) => googleLogin(`gu-par3-${rid}`, x.token)),
        ...guestsHi.slice(0, 1).map((x) => googleLogin(`gu-par2-${rid}`, x.token)), // guest เดียวกันถูกใช้พร้อมกันสองปลายทาง
      ];
      const results = await Promise.all(jobs);
      check('ทุกคำขอตอบ 200 (ไม่มี deadlock 40P01 / ไม่มี 5xx)', results.every((x) => x.status === 200), JSON.stringify(results.map((x) => x.status)));
      const sumGuestsHi = guestsHi.reduce((a, _, i) => a + 10 * (i + 1), 0);
      const pmRow = await rowOf(pm.user.id);
      const p2Row = await rowOf(lowMember2.user.id);
      // guestsHi[0] ถูกส่งไปสองปลายทาง — ชนะได้แค่ที่เดียว · ยอดรวมของทั้งสองสมาชิกต้องเท่าเดิมรวมเหรียญ guest ทุกตัวหนึ่งครั้ง
      check('เหรียญรวมคงที่: สมาชิก P + P2 = โบนัสเดิม 10+10 + เหรียญ guest ทั้งสี่ (ทุกตัวรวมเข้าที่ใดที่หนึ่งครั้งเดียว)', pmRow.coin_balance + p2Row.coin_balance === 20 + sumGuestsHi, `${pmRow.coin_balance}+${p2Row.coin_balance}`);
      check('hi-member: 10 + (100+101+102) = 313', (await rowOf(hiMember.user.id)).coin_balance === 313, String((await rowOf(hiMember.user.id)).coin_balance));
      const allGuests = [...guestsHi, ...guestsLo];
      check('guest ทุกตัวถูกรวมครั้งเดียว: is_active=false · merged_into ตั้ง · เหรียญ 0 · มี merge_out หนึ่งแถว/ตัว',
        (await Promise.all(allGuests.map(async (x) => { const rw = await rowOf(x.id); return !rw.is_active && rw.merged_into_user_id !== null && rw.coin_balance === 0 && (await ledger(x.id)).filter((l) => l.reason === 'merge_out').length === 1; }))).every(Boolean));
      check('invariant: ยอด = ผลรวมสมุดบัญชี ทุกบัญชีในกลุ่ม', await balanceMatchesLedger(pm.user.id, lowMember2.user.id, hiMember.user.id, ...allGuests.map((x) => x.id)));
      check('ไม่มีโบนัสเพิ่ม: signup_bonus ของสมาชิกทั้งสามบัญชีมีแถวเดียวต่อบัญชี',
        (await Promise.all([pm, lowMember2, hiMember].map(async (x) => (await ledger(x.user.id)).filter((l) => l.reason === 'signup_bonus').length === 1))).every(Boolean));

      // (ข) การรวมสวนทางกัน: A→B และ B'→A' ที่ id ของ guest/สมาชิกสลับสูง-ต่ำ (ตรวจผ่านฟังก์ชันตรง ไม่ผ่าน HTTP เพื่อให้ชนกันจริง)
      const g1 = await newGuest(); await fund(g1.id, 11);
      const mB = (await authService.loginWithGoogle({ googleId: `gu-x-b-${rid}` }));
      const mA2 = (await authService.loginWithGoogle({ googleId: `gu-x-a-${rid}` }));
      const g2 = await newGuest(); await fund(g2.id, 22);
      const rows = [g1, g2].map((x) => ({ ...x }));
      const gRows = await Promise.all(rows.map(async (x) => authService.resolveUserFromClaims(verifyAuthToken(x.token))));
      check('เตรียมให้ลำดับ id สลับกัน: guest1 < สมาชิกB และ สมาชิกA < guest2', BigInt(g1.id) < BigInt(mB.id) && BigInt(mA2.id) < BigInt(g2.id), JSON.stringify([g1.id, mB.id, mA2.id, g2.id]));
      const swapped = await Promise.allSettled([
        guestUpgrade.mergeGuestIntoMember(gRows[0], mB),
        guestUpgrade.mergeGuestIntoMember(gRows[1], mA2),
        guestUpgrade.mergeGuestIntoMember(gRows[0], mA2), // guest1 ไปอีกปลายทางพร้อมกัน — ล็อกชุดแถวทับกับสองงานแรก
        guestUpgrade.mergeGuestIntoMember(gRows[1], mB),
      ]);
      check('สี่การรวมสวนทางกันพร้อมกัน → ไม่มี rejected (ไม่ deadlock)', swapped.every((x) => x.status === 'fulfilled'), JSON.stringify(swapped.filter((x) => x.status === 'rejected').map((x) => x.reason.message)));
      const wins = swapped.filter((x) => x.value).length;
      check('guest แต่ละตัวชนะได้ปลายทางเดียว (ผลสำเร็จ 2 จาก 4) · อีกสองคืน null', wins === 2, String(wins));
      check('เหรียญรวมคงที่: B + A = (10 + 10) + 11 + 22 · invariant ตรงสมุดบัญชี',
        (await rowOf(mB.id)).coin_balance + (await rowOf(mA2.id)).coin_balance === 20 + 33 && await balanceMatchesLedger(mB.id, mA2.id, g1.id, g2.id));

      // (ข2) ตัวล็อกอื่นที่ล็อกแถวตาม id น้อยไปมาก (เช่น ทรานแซกชันเริ่มเกมของคิวจับคู่ — MM-5) ชนกับการรวมที่ guest id > สมาชิก id:
      // ถ้ารวมล็อก guest ก่อนสมาชิกเสมอ จะเกิดวงจรรอ (รวมถือ guest รอสมาชิก · ตัวล็อกอื่นถือสมาชิกรอ guest) → Postgres ฆ่าหนึ่งตัวด้วย 40P01
      let ordered = 0;
      for (let i = 0; i < 3; i += 1) {
        const lowMem = await authService.loginWithGoogle({ googleId: `gu-ord-${i}-${rid}` }); // สร้างก่อน → id ต่ำ
        const gHigh = await newGuest(); // สร้างทีหลัง → id สูง
        await fund(gHigh.id, 5 + i);
        const gHighRow = await authService.resolveUserFromClaims(verifyAuthToken(gHigh.token));
        const other = pool.withTransaction(async (c) => {
          await c.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [lowMem.id]); // ตัวล็อกอื่นล็อกแถวต่ำก่อน (id น้อยไปมาก)
          await sleep(350);
          await c.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [gHigh.id]);
          return 'ok';
        }).catch((e) => `error:${e.code || e.message}`);
        await sleep(80); // ให้ตัวล็อกอื่นได้แถวต่ำก่อน แล้วค่อยปล่อยการรวมเข้าไป
        const merged = await guestUpgrade.mergeGuestIntoMember(gHighRow, lowMem).then((x) => (x ? 'merged' : 'null'), (e) => `error:${e.code || e.message}`);
        const otherRes = await other;
        if (BigInt(gHigh.id) > BigInt(lowMem.id) && merged === 'merged' && otherRes === 'ok') ordered += 1;
        else console.log(`    รอบ ${i}: merge=${merged} other=${otherRes}`);
      }
      check('การรวมที่ guest id > สมาชิก id ชนตัวล็อกอื่นที่ไล่ตาม id → สำเร็จทั้งคู่ ไม่ deadlock (ล็อก id น้อยไปมาก · 3 รอบ)', ordered === 3, `${ordered}/3`);

      // (ข3) #113: สองเครื่อง login พร้อมกันด้วย identity ใหม่ตัวเดียวกัน แต่ guest คนละตัว → ตัวที่แพ้ชน UNIQUE (23505) แล้วต้องรวมเข้าตัวที่ชนะ
      // ไม่ใช่ 500 · ข้อสังเกต: เทสต์ "กดซ้ำ" ข้างล่างใช้ guest ตัวเดียว ไม่ผ่านเส้น 23505 นี้ (ถอด catch แล้วยังเขียว)
      let raceOk = 0;
      const raceNotes = [];
      for (let i = 0; i < 6; i += 1) {
        const ga1 = await newGuest(); await fund(ga1.id, 13);
        const gb1 = await newGuest(); await fund(gb1.id, 29);
        const subRace = `gu-race-${i}-${rid}`;
        const both = await Promise.all([googleLogin(subRace, ga1.token), googleLogin(subRace, gb1.token)]);
        const winnerId = both[0].body?.user?.id;
        const rows2 = (await query('SELECT id FROM users WHERE google_id = $1', [subRace])).rows;
        const loser = String(winnerId) === String(ga1.id) ? gb1 : ga1;
        const kinds = both.map((x) => x.body?.guestMerge).sort().join();
        const okRound = both.every((x) => x.status === 200) && both[0].body.user.id === both[1].body.user.id && rows2.length === 1
          && [String(ga1.id), String(gb1.id)].includes(String(rows2[0].id)) && kinds === 'merged,upgraded'
          && String((await rowOf(loser.id)).merged_into_user_id) === String(rows2[0].id) && (await rowOf(rows2[0].id)).coin_balance === 13 + 29 + 10
          && (await ledger(rows2[0].id)).filter((x) => x.reason === 'signup_bonus').length === 1 && await balanceMatchesLedger(ga1.id, gb1.id);
        if (okRound) raceOk += 1; else raceNotes.push(JSON.stringify(both.map((x) => [x.status, x.body?.guestMerge, x.body?.user?.id, x.body?.error])));
      }
      check('(ข3) 6 รอบ: สองเครื่อง identity ใหม่เดียวกัน guest คนละตัว → 200 ทั้งคู่ · บัญชีเดียว (id ของ guest ตัวชนะ) · guestMerge = upgraded + merged · guest ตัวแพ้ถูกรวมเข้า · เหรียญ 13+29+โบนัส 10 · โบนัสครั้งเดียว',
        raceOk === 6, `${raceOk}/6 ${raceNotes.join(' | ')}`);

      // (ข4) #113: สมาชิกจากยุค beta ที่ยังไม่มี signup_bonus (economy ปิดตอนนั้น) — การรวมต้องไม่ให้โบนัสให้ (โบนัสเป็นของการสมัครใหม่เท่านั้น)
      const betaEra = await query("INSERT INTO users (account_kind, google_id, email, public_name) VALUES ('member', $1, $2, $3) RETURNING id", [`gu-era-${rid}`, `gu-era-${rid}@example.test`, `era${rid}`]);
      const eraId = betaEra.rows[0].id;
      const gEra = await newGuest(); await fund(gEra.id, 21);
      const rEra = await googleLogin(`gu-era-${rid}`, gEra.token);
      check('(ข4) รวมเข้าสมาชิกที่ไม่มี signup_bonus (ยุค beta) → merged · เหรียญ = 21 เท่านั้น ไม่มีโบนัส 10 · ledger ของสมาชิกมีแค่ merge_in',
        rEra.status === 200 && rEra.body.guestMerge === 'merged' && rEra.body.user.coins === 21 && JSON.stringify((await ledger(eraId)).map((x) => x.reason)) === JSON.stringify(['merge_in']), JSON.stringify([rEra.body, await ledger(eraId)]));
      check('(ข4) login ปกติของสมาชิกคนเดิมครั้งต่อไป ก็ไม่ย้อนให้โบนัส (ไม่มี signup_bonus เกิดทีหลัง)', (await googleLogin(`gu-era-${rid}`)).body.user.coins === 21 && (await ledger(eraId)).every((x) => x.reason !== 'signup_bonus'));

      // (ข5) #113: ลำดับล็อกต้องเทียบเป็นเลข ไม่ใช่สตริง — id 999999 (6 หลัก) กับ 1000000 (7 หลัก): สตริง "1000000" < "999999" แต่เลข 999999 < 1000000
      // ตัวล็อกอื่นที่ล็อกตามเลขน้อยไปมาก (สมาชิกก่อน guest) ชนการรวม → ถ้ารวมล็อกตามสตริงจะเป็น guest ก่อนสมาชิก = วงจรรอ (40P01)
      await query("SELECT setval(pg_get_serial_sequence('users', 'id'), 999998, true)");
      const lowM = await authService.loginWithGoogle({ googleId: `gu-str-m-${rid}` });
      const hiG = await newGuest(); await fund(hiG.id, 4);
      const hiGRow = await authService.resolveUserFromClaims(verifyAuthToken(hiG.token));
      check('(ข5) เตรียม id ข้ามหลัก: สมาชิก = 999999 (6 หลัก) · guest เป็นเลข 7 หลัก (เลขมากกว่าแต่สตริงน้อยกว่า)', String(lowM.id) === '999999' && String(hiG.id).length === 7 && BigInt(hiG.id) > BigInt(lowM.id) && String(hiG.id) < String(lowM.id), JSON.stringify([lowM.id, hiG.id]));
      const otherLocker = pool.withTransaction(async (c) => {
        await c.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [lowM.id]);
        await sleep(350);
        await c.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [hiG.id]);
        return 'ok';
      }).catch((e) => `error:${e.code || e.message}`);
      await sleep(80);
      const strMerge = await guestUpgrade.mergeGuestIntoMember(hiGRow, lowM).then((x) => (x ? 'merged' : 'null'), (e) => `error:${e.code || e.message}`);
      const strOther = await otherLocker;
      check('(ข5) รวม guest id 1000000 เข้าสมาชิก id 999999 ชนตัวล็อกที่ไล่เลขน้อยไปมาก → สำเร็จทั้งคู่ ไม่ deadlock (จับการเทียบสตริง)', strMerge === 'merged' && strOther === 'ok', `merge=${strMerge} other=${strOther}`);

      // (ค) อัปเกรดพร้อมกัน identity เดียวกัน (เช่น แอปกดซ้ำ) → บัญชีเดียว โบนัสเดียว
      const gd = await newGuest();
      await fund(gd.id, 8);
      const subD = `gu-dup-${rid}`;
      const dups = await Promise.all([googleLogin(subD, gd.token), googleLogin(subD, gd.token), googleLogin(subD, gd.token)]);
      check('login พร้อมกัน 3 ครั้ง (guestToken ใบเดียว identity เดียว) → 200 ทั้งหมด · id เดียวกัน = แถว guest เดิม', dups.every((x) => x.status === 200 && x.body.user.id === gd.id), JSON.stringify(dups.map((x) => [x.status, x.body?.user?.id])));
      check('สมาชิกด้วย google_id นี้แถวเดียว · signup_bonus แถวเดียว · ยอด 18',
        Number((await query('SELECT count(*) AS c FROM users WHERE google_id = $1', [subD])).rows[0].c) === 1 && (await ledger(gd.id)).filter((x) => x.reason === 'signup_bonus').length === 1 && (await rowOf(gd.id)).coin_balance === 18);
      // (ง) guestToken ใบเดียว สองผู้ให้บริการพร้อมกัน → guest เป็นของตัวใดตัวหนึ่ง อีกตัว login ปกติเป็นบัญชีใหม่
      const gdual = await newGuest();
      await fund(gdual.id, 6);
      const subG = `gu-dual-g-${rid}`;
      const subAp = `gu-dual-a-${rid}`;
      const dual = await Promise.all([googleLogin(subG, gdual.token), appleLogin(subAp, gdual.token)]);
      const dRow = await rowOf(gdual.id);
      check('Google กับ Apple พร้อมกันด้วย guestToken ใบเดียว → 200 ทั้งคู่ · แถว guest ถูกอัปเกรดครั้งเดียว (identity ได้แค่ตัวเดียว) · โบนัสเดียว',
        dual.every((x) => x.status === 200) && dRow.account_kind === 'member' && [dRow.google_id, dRow.apple_id].filter(Boolean).length === 1 && (await ledger(gdual.id)).filter((x) => x.reason === 'signup_bonus').length === 1
        && dual.filter((x) => x.body.user.id === gdual.id).length === 1, JSON.stringify(dual.map((x) => [x.status, x.body?.user?.id, x.body?.user?.coins])));

      // ─────────────────────────────────────────────────────────────────────────────────────────
      section('7. ฟังก์ชันตรง — จุดเกาะ MA-16 และการแตะคอลัมน์');
      const gtx = await newGuest();
      const gTxRow = await authService.resolveUserFromClaims(verifyAuthToken(gtx.token));
      check('ฟังก์ชัน upgrade/merge ไม่รับแถวที่ไม่ใช่ guest: ส่งแถวสมาชิกเข้าไปตรง ๆ → null (ด่านซ้ำในทรานแซกชัน)',
        (await guestUpgrade.upgradeGuestToMember(await authService.resolveUserFromClaims({ sub: String(pm.user.id), tv: (await rowOf(pm.user.id)).token_version }), { googleId: `gu-direct-${rid}` })) === null
        && (await guestUpgrade.mergeGuestIntoMember({ id: pm.user.id, token_version: (await rowOf(pm.user.id)).token_version }, hiMember.user && { id: hiMember.user.id })) === null);
      // snapshot ของ guest ที่ตรวจ token ไว้แล้วแต่ token_version ขยับก่อนล็อกแถว (เช่น logout คั่นกลาง) → ต้องไม่อัปเกรด/รวมด้วยสิทธิ์ที่หมดอายุไปแล้ว
      const gStale = await newGuest();
      await fund(gStale.id, 14);
      const staleSnap = await authService.resolveUserFromClaims(verifyAuthToken(gStale.token));
      await sessionRevocation.revokeUserSessions(gStale.id);
      const staleBefore = JSON.stringify(await rowOf(gStale.id));
      const staleUp = await guestUpgrade.upgradeGuestToMember(staleSnap, { googleId: `gu-stale-${rid}` });
      const staleMg = await guestUpgrade.mergeGuestIntoMember(staleSnap, { id: hiMember.user.id });
      check('snapshot guest ที่ token_version เก่ากว่าแถวจริง → upgrade/merge ได้ null · แถวไม่เปลี่ยนแม้แต่คอลัมน์เดียว · ไม่มีสมาชิกใหม่',
        staleUp === null && staleMg === null && JSON.stringify(await rowOf(gStale.id)) === staleBefore
        && Number((await query('SELECT count(*) AS c FROM users WHERE google_id = $1', [`gu-stale-${rid}`])).rows[0].c) === 0);
      check('guest ที่ยังไม่ถูกแตะหลังเคสตรงข้างบน', (await rowOf(gtx.id)).account_kind === 'guest' && gTxRow.id === String(gtx.id));

      // สรุป invariant ทั้งฐาน
      const broken = await query(`SELECT u.id FROM users u WHERE u.coin_balance <> COALESCE((SELECT sum(amount) FROM coin_transactions c WHERE c.user_id = u.id), 0)`);
      check('invariant ทั้งฐานชั่วคราว: ไม่มีบัญชีใดที่ยอดไม่เท่าผลรวมสมุดบัญชี', broken.rows.length === 0, JSON.stringify(broken.rows));
      const orphan = await query(`SELECT id FROM users WHERE account_kind = 'guest' AND merged_into_user_id IS NOT NULL AND (is_active OR guest_device_hash IS NOT NULL)`);
      check('invariant: guest ที่ถูกรวมทุกแถว is_active=false และ guest_device_hash=NULL', orphan.rows.length === 0, JSON.stringify(orphan.rows));
      const dupBonus = await query(`SELECT user_id FROM coin_transactions WHERE reason = 'signup_bonus' GROUP BY user_id HAVING count(*) > 1`);
      check('invariant: ไม่มี user ที่ได้ signup_bonus เกินหนึ่งแถว', dupBonus.rows.length === 0);
    }

    // ─────────────────────────────────────────────────────────────────────────────────────────
    section(`8. GA-12 — สมาชิกที่ถูกปิด login ไม่ได้ (ทั้ง full และ beta) · ไม่แตะแถว guest · ไม่ออก token · ไม่มีแถว/โบนัสใหม่ (${releaseMode})`);
    const DISABLED_BODY = { error: 'บัญชีนี้ถูกปิดการใช้งาน', code: 'ACCOUNT_DISABLED' };
    const subOffM = `gu-offm-${rid}`;
    const offM = (await googleLogin(subOffM)).body;
    const subOffA = `gu-offa-${rid}`;
    const offA = (await appleLogin(subOffA)).body;
    await query('UPDATE users SET is_active = false WHERE id = ANY($1::bigint[])', [[offM.user.id, offA.user.id]]); // fixture: ปิดโดยแอดมิน
    const gKeep = await newGuest();
    if (features.economy) await fund(gKeep.id, 12); // beta: เศรษฐกิจปิด ให้เครดิตไม่ได้
    const keepBefore = JSON.stringify(await rowOf(gKeep.id));
    const usersBefore = Number((await query('SELECT count(*) AS c FROM users')).rows[0].c);
    const ledgerBefore = Number((await query('SELECT count(*) AS c FROM coin_transactions')).rows[0].c);
    const sockKeep = await connect(gKeep.token);
    const d1 = await googleLogin(subOffM, gKeep.token);
    const d2 = await googleLogin(subOffM);
    const d3 = await appleLogin(subOffA, gKeep.token);
    const d4 = await appleLogin(subOffA);
    // ตัวตอบมี deletionToken เพิ่มจากข้อความเดิม (design.md DL-13) — ใช้ขอลบบัญชีได้อย่างเดียว ไม่ใช่สิทธิ์เข้าใช้งาน (ตรวจใน account-deletion)
    const isDisabledReply = (x) => {
      const { deletionToken, ...rest } = x.body || {};
      return x.status === 403 && typeof deletionToken === 'string' && JSON.stringify(rest) === JSON.stringify(DISABLED_BODY);
    };
    check('Google/Apple × มี/ไม่มี guestToken → 403 { error: "บัญชีนี้ถูกปิดการใช้งาน", code: "ACCOUNT_DISABLED", deletionToken } ทั้งสี่',
      [d1, d2, d3, d4].every(isDisabledReply), JSON.stringify([d1, d2, d3, d4].map((x) => [x.status, x.body])));
    check('ผลไม่มี token/user/guestMerge (ไม่ออกสิทธิ์ใด ๆ)', [d1, d2, d3, d4].every((x) => !('token' in x.body) && !('user' in x.body) && !('guestMerge' in x.body)));
    check('แถว guest ไม่ถูกแตะแม้แต่คอลัมน์เดียว (ไม่ล็อก · token_version เท่าเดิม · ไม่ถูกรวม) · token เดิมยังใช้ได้ · socket ไม่หลุด',
      JSON.stringify(await rowOf(gKeep.id)) === keepBefore && (await me(gKeep.token)).status === 200 && !(await waitDisconnected(sockKeep, 400)));
    check('ไม่มีแถวใหม่ใน users · ไม่มีรายการเหรียญใหม่ (ไม่มี merge_* · ไม่มีโบนัส)',
      Number((await query('SELECT count(*) AS c FROM users')).rows[0].c) === usersBefore && Number((await query('SELECT count(*) AS c FROM coin_transactions')).rows[0].c) === ledgerBefore);
    check('negative control: เปิดบัญชีกลับ → login ผ่านตามปกติ 200 (ปัญหาคือ is_active ไม่ใช่เส้นทางอื่น)',
      await (async () => { await query('UPDATE users SET is_active = true WHERE id = $1', [offM.user.id]); const x = await googleLogin(subOffM); return x.status === 200 && x.body.user.id === offM.user.id && x.body.guestMerge === 'none'; })());
    // guest ที่ถูกปิด → POST /api/auth/guest 403 พร้อม code เดียวกัน (MD-10) · ผลของ guest ไม่มี guestMerge
    const gOffDev = await newGuest();
    await query('UPDATE users SET is_active = false WHERE id = $1', [gOffDev.id]);
    const offGuest = await call('POST', '/api/auth/guest', { body: { deviceSecret: gOffDev.secret }, headers: { 'x-forwarded-for': nextIp() } });
    check('POST /api/auth/guest ของ guest ที่ถูกปิด → 403 + code ACCOUNT_DISABLED (ข้อความเดียวกัน)', isDisabledReply(offGuest), JSON.stringify(offGuest));
    const okGuest = await call('POST', '/api/auth/guest', { body: { deviceSecret: newSecret() }, headers: { 'x-forwarded-for': nextIp() } });
    check('POST /api/auth/guest ปกติ → 200 { token, user } ไม่มีฟิลด์ guestMerge', okGuest.status === 200 && Object.keys(okGuest.body).sort().join() === 'token,user', JSON.stringify(Object.keys(okGuest.body || {})));
    // เส้นที่ชนแล้วค้นใหม่ (23505): สมาชิกที่ถูกปิดต้องถูกปฏิเสธเหมือนกัน — จำลองด้วยการสลับฟังก์ชันค้น/สร้าง/อัปเกรดของ repository ชั่วคราว (คืนค่าเดิมเสมอ)
    const userRepoMod = require(ROOT + '/server/src/db/repositories/userRepository');
    const origFind = userRepoMod.findByGoogleId;
    const origCreate = userRepoMod.createWithGoogle;
    const origUpgrade = guestUpgrade.upgradeGuestToMember;
    const dis = { id: '77', is_active: false, account_kind: 'member', public_name: 'x' };
    const dup23505 = () => Object.assign(new Error('duplicate'), { code: '23505' });
    const expectDisabled = async (fn) => fn().then(() => 'no-error', (e) => (e.statusCode === 403 && e.code === 'ACCOUNT_DISABLED' ? 'disabled' : `other:${e.statusCode}:${e.code}:${e.message}`));
    try {
      let n = 0;
      userRepoMod.findByGoogleId = async () => (n++ === 0 ? null : dis);
      userRepoMod.createWithGoogle = async () => { throw dup23505(); };
      const viaCreate = await expectDisabled(() => authService.signInWithGoogle({ googleId: 'stub-1' }));
      n = 0;
      guestUpgrade.upgradeGuestToMember = async () => { throw dup23505(); };
      const viaUpgrade = await expectDisabled(() => authService.signInWithGoogle({ googleId: 'stub-2' }, { id: '5', token_version: 0 }));
      n = 0;
      guestUpgrade.upgradeGuestToMember = async () => null; // upgrade ไม่เข้าเงื่อนไข แล้วค้นใหม่เจอสมาชิกที่ถูกปิด
      const viaNull = await expectDisabled(() => authService.signInWithGoogle({ googleId: 'stub-3' }, { id: '5', token_version: 0 }));
      check('ชนแล้วค้นใหม่เจอสมาชิกที่ถูกปิด: ทางสร้าง (23505) · ทางอัปเกรด (23505) · ทางอัปเกรดได้ null → ปฏิเสธ 403 ACCOUNT_DISABLED ทุกทาง',
        viaCreate === 'disabled' && viaUpgrade === 'disabled' && viaNull === 'disabled', JSON.stringify([viaCreate, viaUpgrade, viaNull]));
    } finally {
      userRepoMod.findByGoogleId = origFind; userRepoMod.createWithGoogle = origCreate; guestUpgrade.upgradeGuestToMember = origUpgrade;
    }
  } finally {
    for (const s of socks) s.close();
    if (server) server.close();
    await sleep(300);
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

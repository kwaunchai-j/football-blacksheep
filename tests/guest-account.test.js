// T-1408 🔒 · T-1401 · T-1503 · หลักฐานอัตโนมัติของ T-1406 (design.md GA-1…GA-4 · IT-8 · RK-12 · LB-5 · R-16 · security.md #24)
// test-plan.md TP-1408 · TP-1406 ข้อ 1–3 — guest ทุกคนในชุดนี้ **สร้างผ่าน POST /api/auth/guest จริง** ไม่ใช่ fixture
//
// ใช้ **ฐานชั่วคราว** fbs_gatest_* ที่สร้าง/migrate/seed/ลบเอง — ไม่แตะฐาน dev เลย (role ต้องมี CREATEDB:
// ตั้ง MIGTEST_ADMIN_URL ให้ชี้ localhost · ไม่ตั้ง = ใช้ DATABASE_URL) · รันได้ทั้ง RELEASE_MODE=full (ค่าตั้งต้น) และ beta
process.env.RELEASE_MODE = process.env.RELEASE_MODE || 'full';
const crypto = require('crypto');
const CREATE_LIMIT = 12;
process.env.GUEST_CREATE_LIMIT_PER_HOUR = String(CREATE_LIMIT);
process.env.TRUST_PROXY = '1'; // ให้เทสต์สมมติ IP คนละตัวผ่าน X-Forwarded-For ได้
process.env.MATCH_CLUE_ROUNDS = '1';
process.env.ADS_REWARDED_ENABLED = 'true';
process.env.AD_MOCK_REWARDED = 'true';
process.env.JWT_SECRET = crypto.randomBytes(36).toString('base64url');

const path = require('path');
const http = require('http');
const { spawnSync } = require('child_process');
const { Client } = require('pg');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const ROOT = path.join(__dirname, '..');
const rid = Math.random().toString(36).slice(2, 8);
const DB_NAME = `fbs_gatest_${rid}`;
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
const rejects = async (fn) => { try { await fn(); return null; } catch (e) { return e; } };
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
const newSecret = (encoding = 'hex') => crypto.randomBytes(32).toString(encoding);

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
    const { features, releaseMode } = require(ROOT + '/server/src/config/features');
    const beta = releaseMode === 'beta';
    console.log(`  โหมดที่ทดสอบ: ${releaseMode}`);
    const authService = require(ROOT + '/server/src/auth/authService');
    const { signAuthToken } = require(ROOT + '/server/src/auth/tokens');
    const sessionRevocation = require(ROOT + '/server/src/auth/sessionRevocation');
    const userRepository = require(ROOT + '/server/src/db/repositories/userRepository');
    const walletRepository = require(ROOT + '/server/src/db/repositories/walletRepository');
    const itemRepository = require(ROOT + '/server/src/db/repositories/itemRepository');
    const playerRepository = require(ROOT + '/server/src/db/repositories/playerRepository');
    const seasonRepository = require(ROOT + '/server/src/db/repositories/seasonRepository');
    const hardMode = require(ROOT + '/server/src/game/hardMode');
    const { io: ioClient } = require('socket.io-client');

    server = http.createServer(createApp());
    const realtime = createRealtimeServer(server);
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const port = server.address().port;

    const call = async (method, p, { token, headers = {}, body, raw } = {}) => {
      const res = await fetch(`http://127.0.0.1:${port}${p}`, {
        method,
        headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
        body: raw !== undefined ? raw : body === undefined ? undefined : JSON.stringify(body),
      });
      return { status: res.status, body: await res.json().catch(() => null), headers: res.headers };
    };
    const guestPost = (body, ip = '10.1.0.1') => call('POST', '/api/auth/guest', { body, headers: { 'x-forwarded-for': ip } });
    // guest ที่สร้างผ่านเส้นจริง — แต่ละกลุ่มใช้ IP ของตัวเองเพื่อไม่กินโควตาข้ามหัวข้อ
    const newGuest = async (ip) => {
      const secret = newSecret();
      const r = await guestPost({ deviceSecret: secret }, ip);
      if (r.status !== 200) throw new Error(`สร้าง guest ไม่สำเร็จ: ${r.status} ${JSON.stringify(r.body)}`);
      return { secret, token: r.body.token, id: r.body.user.id, name: r.body.user.publicName, ip };
    };
    const usersCount = async () => (await query('SELECT count(*)::int c FROM users')).rows[0].c;
    const rowOf = async (id) => (await query('SELECT * FROM users WHERE id = $1', [id])).rows[0];

    const connect = (token) => new Promise((resolve, reject) => {
      const s = ioClient(`http://127.0.0.1:${port}`, { transports: ['websocket'], reconnection: false, auth: { token } });
      s.on('connect', () => { socks.push(s); resolve(s); });
      s.on('connect_error', reject);
    });
    const race = (sock, events, ms = 6000) => new Promise((resolve) => {
      const hs = [];
      const off = () => hs.forEach(([e, h]) => sock.off(e, h));
      const t = setTimeout(() => { off(); resolve({ event: '__timeout' }); }, ms);
      for (const e of events) { const h = (payload) => { clearTimeout(t); off(); resolve({ event: e, payload }); }; hs.push([e, h]); sock.on(e, h); }
    });

    // ── 1) T-1503: แคตตาล็อกบนฐานใหม่ ──
    section('1. IT-8 บนฐานใหม่ (migrate → seed): guest_allowed ของแต่ละแถว (T-1503)');
    const catalog = (await query('SELECT code, guest_allowed FROM item_catalog')).rows;
    const cats = catalog.filter((r) => r.code.startsWith('headsup_cat_'));
    check(`หมวด headsup_cat_* จาก seed ทุกแถว (${cats.length}) guest_allowed = true`, cats.length > 0 && cats.every((r) => r.guest_allowed), JSON.stringify(cats));
    const allowed = (code) => catalog.find((r) => r.code === code)?.guest_allowed;
    check('hard_mode_pass = true · hard_mode_unlock = false · rename_card = false', allowed('hard_mode_pass') === true && allowed('hard_mode_unlock') === false && allowed('rename_card') !== true, JSON.stringify(catalog));

    // ── 2) สร้าง guest (TP-1408 ข้อ 1) ──
    section('2. POST /api/auth/guest — บัญชีใหม่ (GA-1 · GA-2 · MA-4)');
    const secretA = newSecret();
    const a = await guestPost({ deviceSecret: secretA });
    check('ไม่มี Bearer → 200 { token, user } · ไม่มี Set-Cookie', a.status === 200 && JSON.stringify(Object.keys(a.body).sort()) === '["token","user"]' && !a.headers.get('set-cookie'), `${a.status} ${JSON.stringify(a.body)}`);
    const u = a.body.user;
    check('user: kind=guest · publicName=guest<เลข> · needsName=false · email/provider null · coins 0', u.kind === 'guest' && /^guest\d+$/.test(u.publicName) && u.needsName === false && u.email === null && u.provider === null && u.coins === 0, JSON.stringify(u));
    check('รูป user เท่ากับ toPublicUser ของแถวในฐาน', JSON.stringify(u) === JSON.stringify(authService.toPublicUser(await userRepository.findById(u.id))));
    const claims = JSON.parse(Buffer.from(a.body.token.split('.')[1], 'base64url').toString());
    check('claim kind=guest · sub ตรงกับ id', claims.kind === 'guest' && claims.sub === String(u.id), JSON.stringify(claims));
    const rowA = await rowOf(u.id);
    check('แถว: account_kind=guest · guest_device_hash = sha256(secret) · ไม่มี google/apple/email/ชื่อจริง/public_name_set_at',
      rowA.account_kind === 'guest' && rowA.guest_device_hash === sha256(secretA) && rowA.google_id === null && rowA.apple_id === null
      && rowA.email === null && rowA.display_name === null && rowA.public_name_set_at === null && rowA.is_active === true);
    const tables = (await query("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'")).rows.map((r) => r.table_name);
    const leaks = [];
    for (const t of tables) {
      if ((await query(`SELECT count(*)::int c FROM "${t}" x WHERE position($1 in x::text) > 0`, [secretA])).rows[0].c > 0) leaks.push(t);
    }
    check(`ไม่มีค่าดิบของ secret ในตารางใดเลย (${tables.length} ตาราง)`, tables.length > 10 && leaks.length === 0, leaks.join(','));
    check('คำตอบไม่มี secret และไม่มี hash', !JSON.stringify(a.body).includes(secretA) && !JSON.stringify(a.body).includes(sha256(secretA)));
    check('ไม่มีโบนัสสมัคร/บรรทัดสมุดบัญชี (GA-4)', (await query('SELECT count(*)::int c FROM coin_transactions WHERE user_id = $1', [u.id])).rows[0].c === 0);
    check('token ใช้เรียก /api/auth/me และ /api/app/config ได้', (await call('GET', '/api/auth/me', { token: a.body.token })).body?.user?.id === u.id && (await call('GET', '/api/app/config', { token: a.body.token })).status === 200);

    // ── 3) กลับเข้าเครื่องเดิม ──
    section('3. กลับเข้าเครื่องเดิมได้แถวเดิม · เครื่องอื่นได้แถวใหม่');
    const before = await usersCount();
    const back = await guestPost({ deviceSecret: secretA });
    check('secret เดิม → id และชื่อเดิม ไม่มีแถวใหม่', back.status === 200 && back.body.user.id === u.id && back.body.user.publicName === u.publicName && (await usersCount()) === before, JSON.stringify(back.body.user));
    const other = await guestPost({ deviceSecret: newSecret('base64url') });
    const third = await guestPost({ deviceSecret: newSecret('base64') });
    check('secret รูป base64url / base64 (256 บิต) รับได้ · ได้ id และชื่อไม่ซ้ำ', other.status === 200 && third.status === 200 && new Set([u.id, other.body.user.id, third.body.user.id]).size === 3 && new Set([u.publicName, other.body.user.publicName, third.body.user.publicName]).size === 3, `${other.status}/${third.status}`);
    check('logout → token เดิมตาย', (await call('POST', '/api/auth/logout', { token: back.body.token })).status === 204 && (await call('GET', '/api/auth/me', { token: back.body.token })).status === 401);
    const again = await guestPost({ deviceSecret: secretA });
    check('เข้าใหม่ด้วย secret เดิม → แถวเดิม token ใหม่ใช้ได้', again.body.user.id === u.id && (await call('GET', '/api/auth/me', { token: again.body.token })).status === 200);

    // ── 4) พร้อมกัน ──
    section('4. คำขอพร้อมกันของเครื่องเดียวกัน → แถวเดียว');
    const secretR = newSecret();
    const raced = await Promise.all([1, 2, 3, 4, 5].map(() => guestPost({ deviceSecret: secretR }, '10.2.0.1')));
    check('ทั้ง 5 คำขอ 200 ได้ id เดียวกัน', raced.every((r) => r.status === 200) && new Set(raced.map((r) => r.body.user.id)).size === 1, JSON.stringify(raced.map((r) => [r.status, r.body.user?.id])));
    check('ในฐานมีแถวเดียวของ hash นั้น', (await query('SELECT count(*)::int c FROM users WHERE guest_device_hash = $1', [sha256(secretR)])).rows[0].c === 1);

    // ── 5) คำขอผิดรูป ──
    section('5. คำขอผิดรูป → 400 ไม่สร้างแถว ไม่สะท้อนค่ากลับ');
    const countBefore = await usersCount();
    const marker = 'zz-not-a-secret';
    const badBodies = [undefined, {}, { deviceSecret: null }, { deviceSecret: 12345 }, { deviceSecret: [newSecret()] }, { deviceSecret: '' }, { deviceSecret: marker },
      { deviceSecret: 'a'.repeat(42) }, { deviceSecret: 'a'.repeat(131) }, { deviceSecret: ` ${newSecret()}` }, { deviceSecret: `${newSecret()} x` }, { guestToken: newSecret() }];
    const badResults = [];
    for (const body of badBodies) badResults.push(await guestPost(body, '10.3.0.1'));
    check(`${badBodies.length} รูปแบบผิด → 400 ทุกอัน`, badResults.every((r) => r.status === 400), JSON.stringify(badResults.map((r) => r.status)));
    check('ข้อความ error ไม่สะท้อนค่าที่ส่งมา · ไม่มีแถวเพิ่ม', badResults.every((r) => !JSON.stringify(r.body).includes(marker)) && (await usersCount()) === countBefore);

    // ── 6) บัญชีถูกปิด ──
    section('6. guest ที่ถูกปิด (MD-10) → 403 ไม่ได้ token และไม่ได้แถวใหม่');
    const banned = await newGuest('10.4.0.1');
    await sessionRevocation.setAccountActive(banned.id, false);
    const nBefore = await usersCount();
    const blocked = await guestPost({ deviceSecret: banned.secret }, '10.4.0.1');
    check('secret ของบัญชีที่ปิด → 403 ไม่มี token', blocked.status === 403 && !blocked.body.token && (await usersCount()) === nBefore, `${blocked.status} ${JSON.stringify(blocked.body)}`);
    check('token เก่าของบัญชีนั้นใช้ไม่ได้แล้ว', (await call('GET', '/api/auth/me', { token: banned.token })).status === 401);

    // ── 7) เพดานต่อ IP (TP-1408 ข้อ 2) ──
    section(`7. GA-3: เพดานสร้างบัญชีต่อ IP = GUEST_CREATE_LIMIT_PER_HOUR (${CREATE_LIMIT} ในเทสต์นี้)`);
    const first = await newGuest('10.5.0.1');
    for (let i = 1; i < CREATE_LIMIT; i++) await newGuest('10.5.0.1');
    const nFull = await usersCount();
    const over = await guestPost({ deviceSecret: newSecret() }, '10.5.0.1');
    check(`สร้างครบ ${CREATE_LIMIT} แล้วครั้งถัดไป → 429 ไม่มีแถวเพิ่ม`, over.status === 429 && (await usersCount()) === nFull, `${over.status} ${JSON.stringify(over.body)}`);
    check('คนเดิมกลับเข้าบัญชีจาก IP ที่เต็มแล้วยังได้ (ไม่นับเพดาน)', (await guestPost({ deviceSecret: first.secret }, '10.5.0.1')).body?.user?.id === first.id);
    check('IP อื่นสร้างได้ตามปกติ', (await guestPost({ deviceSecret: newSecret() }, '10.5.0.2')).status === 200);
    for (let i = 0; i < CREATE_LIMIT + 3; i++) await guestPost({ deviceSecret: secretA }, '10.5.0.3');
    for (let i = 0; i < CREATE_LIMIT + 3; i++) await guestPost({ deviceSecret: 'bad' }, '10.5.0.3');
    check('การกลับเข้าซ้ำและคำขอผิดรูปไม่กินโควตาการสร้าง', (await guestPost({ deviceSecret: newSecret() }, '10.5.0.3')).status === 200);
    const limitOf = (value) => {
      const env = { ...process.env };
      if (value === undefined) delete env.GUEST_CREATE_LIMIT_PER_HOUR; else env.GUEST_CREATE_LIMIT_PER_HOUR = value;
      return spawnSync(process.execPath, ['-e', "console.log('LIMIT '+require('./server/src/config/env').env.guest.createLimitPerHour)"], { env, encoding: 'utf8', cwd: ROOT });
    };
    check('ไม่ตั้ง = 100 · ค่า 0 → ไม่บูต', /LIMIT 100\b/.test(limitOf(undefined).stdout) && limitOf('0').status !== 0);

    // ── 8) ด่านที่ GA-4 ห้าม (TP-1408 ข้อ 3–4 · TP-1406 ข้อ 2–3) ──
    section('8. guest จากเส้นจริงถูกปฏิเสธทุกด่านที่ GA-4 ห้าม');
    const g = await newGuest('10.6.0.1');
    if (!beta) await walletRepository.credit(g.id, 200, 'admin_adjust', `qa-ga-${rid}`);
    const state = async () => JSON.stringify([
      await query('SELECT coin_balance, public_name, avatar_kind, avatar_ref, equipped_frame_code FROM users WHERE id = $1', [g.id]).then((r) => r.rows[0]),
      await query('SELECT (SELECT count(*) FROM user_frames WHERE user_id = $1)::int f, (SELECT count(*) FROM user_items WHERE user_id = $1)::int i', [g.id]).then((r) => r.rows[0]),
    ]);
    const s0 = await state();
    const coinFrame = (await query("SELECT code FROM frames WHERE source = 'coin' AND is_active LIMIT 1")).rows[0].code;
    const expect = async (label, method, p, status, body, headers) => {
      const r = await call(method, p, { token: g.token, body, headers });
      check(`${label} → ${status}`, r.status === status, `${r.status} ${JSON.stringify(r.body)}`);
    };
    if (!beta) await expect('ตั้งชื่อ (ร้านเปิด)', 'PUT', '/api/profile/name', 403, { name: `ga_${rid}` }); // ร้านปิด = เปลี่ยนได้ฟรี — ตรวจใน release-mode.test.js
    await expect('เปลี่ยนรูป', 'PUT', '/api/profile/avatar', 403, { kind: 'letter' });
    await expect('ใส่กรอบ', 'PUT', '/api/profile/frame', 403, { code: coinFrame });
    await expect('ซื้อกรอบ', 'POST', `/api/profile/frames/${coinFrame}/purchase`, beta ? 404 : 403, {});
    for (const code of ['hard_mode_unlock', 'rename_card']) {
      if (!beta && !(await query('SELECT 1 FROM item_catalog WHERE code = $1 AND is_active', [code])).rows.length) continue;
      await expect(`ซื้อ ${code}`, 'POST', `/api/items/${code}/purchase`, beta ? 404 : 403, {}, { 'Idempotency-Key': `ga-${code}-${rid}` });
    }
    await expect('IAP (ยังไม่มีเส้นในระบบ)', 'POST', '/api/iap/verify', 404, {});
    check('เหรียญ · ชื่อ · รูป · กรอบ · ของ ไม่ขยับ', (await state()) === s0, `${s0} -> ${await state()}`);

    // ── 9) สิ่งที่ guest ทำได้ + ห้อง/คิว ──
    section('9. สิ่งที่ guest ทำได้: ร้านเฉพาะ guest_allowed · Hard จ่ายต่อครั้ง · สร้าง/เข้าห้อง · รายงาน');
    if (beta) {
      await expect('beta: ซื้อ headsup_cat_* (ร้านปิด)', 'POST', `/api/items/${cats[0].code}/purchase`, 404, {}, { 'Idempotency-Key': `ga-cat-${rid}` });
      const hs = await connect(g.token);
      hs.emit('createRoom', { pid: `qa-ga-hard-${rid}`, mode: 'blacksheep', difficulty: 'hard' });
      const hr = await race(hs, ['roomCreated', 'gameError']);
      check('beta: ห้อง Hard ปิด', hr.event === 'gameError', JSON.stringify(hr));
      hs.emit('joinQueue', { pid: `qa-ga-hard-${rid}`, queue: 'hard' });
      const hq = await race(hs, ['queueUpdate', 'gameError']);
      check('beta: คิว hard → gameError ไม่เข้าคิว', hq.event === 'gameError', JSON.stringify(hq));
      await expect('beta: rewarded ปิด', 'POST', '/api/ads/rewarded/ticket', 404, {});
    } else {
      await expect('ซื้อ headsup_cat_* จาก seed (guest_allowed)', 'POST', `/api/items/${cats[0].code}/purchase`, 200, {}, { 'Idempotency-Key': `ga-cat-${rid}` });
      const price = await itemRepository.priceOf(itemRepository.ITEM.HARD_MODE_PASS);
      const charged = await hardMode.chargeHost({ difficulty: 'hard', mode: 'blacksheep', code: `GA${rid}`, playerCount: () => 3 }, await userRepository.findById(g.id));
      check('จ่าย hard_mode_pass ต่อครั้งได้ ตามราคาแคตตาล็อก', charged.charged === true && charged.price === price, JSON.stringify(charged));
      const ticket = await call('POST', '/api/ads/rewarded/ticket', { token: g.token, body: {} });
      check('rewarded: ขอตั๋วไม่ถูกปฏิเสธด้วยสิทธิ์ (ไม่ใช่ 401/403/404)', ![401, 403, 404].includes(ticket.status), `${ticket.status} ${JSON.stringify(ticket.body)}`);
    }

    // เกมจริงจนจบ: players[0] สร้างห้อง/หรือทุกคนเข้าคิว → คำใบ้ → โหวต → ประกาศผล
    const playToEnd = async (code, socketsByPid) => {
      const room = realtime.ctx.rooms.getRoom(code);
      for (let i = 0; i < 12 && room.status === 'clue'; i++) {
        const turn = room.turnOrder[room.currentTurnIndex % room.turnOrder.length];
        const n = room.clues.length;
        socketsByPid.get(turn).emit('submitClue', `ใบ้${i}`);
        for (let w = 0; w < 60 && room.clues.length === n && room.status === 'clue'; w++) await sleep(50);
      }
      const pids = [...socketsByPid.keys()];
      const done = race(socketsByPid.get(pids[0]), ['roundResult'], 8000);
      for (const pid of pids) {
        socketsByPid.get(pid).emit('submitVote', pid === room.blacksheepId ? pids.find((p) => p !== pid) : room.blacksheepId);
        await sleep(80);
      }
      const result = await done;
      await sleep(500); // รอการบันทึกผล/แจกกรอบหลังประกาศ
      return result.event === 'roundResult';
    };

    const g1 = await newGuest('10.7.0.1');
    const g2 = await newGuest('10.7.0.1');
    const member = await authService.loginWithGoogle({ googleId: `qa-ga-m-${rid}`, email: `qa-ga-m-${rid}@example.test`, displayName: 'QA ga' });
    await seasonRepository.rollover(); // ฐานใหม่ยังไม่มีฤดูกาลเปิด = เปิดให้ (beta ก็เปิดได้ แค่ไม่ปิด)
    const roomSocks = new Map();
    const roomPids = [`qa-ga-r0-${rid}`, `qa-ga-r1-${rid}`, `qa-ga-r2-${rid}`];
    for (const [i, token] of [g1.token, g2.token, signAuthToken(member)].entries()) roomSocks.set(roomPids[i], await connect(token));
    const [r0, r1, r2] = roomPids.map((p) => roomSocks.get(p));
    r0.emit('createRoom', { pid: roomPids[0], mode: 'blacksheep', clueRounds: 1 });
    const created = await race(r0, ['roomCreated', 'gameError']);
    check('guest สร้างห้องได้ · ชื่อในห้อง = publicName', created.event === 'roomCreated' && created.payload.nickname === g1.name, JSON.stringify(created.payload));
    const code = created.payload.code;
    r1.emit('joinRoom', { code, pid: roomPids[1] });
    const joined = await race(r1, ['roomJoined', 'gameError']);
    check('guest เข้าห้องได้', joined.event === 'roomJoined' && joined.payload.nickname === g2.name, JSON.stringify(joined.payload));
    r2.emit('joinRoom', { code, pid: roomPids[2] });
    await race(r2, ['roomJoined', 'gameError']);
    r0.emit('reportPlayer', { reportedId: roomPids[1] });
    const reported = await race(r0, ['playerReported', 'gameError']);
    check('guest รายงานผู้เล่นได้', reported.event === 'playerReported', JSON.stringify(reported));
    const started = race(r0, ['gameStarted', 'gameError']);
    r0.emit('startRound');
    check('guest หัวห้องเริ่มเกมได้', (await started).event === 'gameStarted');
    check('เกมในห้อง (2 guest + 1 สมาชิก) เล่นจนจบ', await playToEnd(code, roomSocks));

    section('9b. คิว standard (MM-2): guest 3 คนจับคู่แล้วเล่นจนจบ');
    const queued = [await newGuest('10.8.0.1'), await newGuest('10.8.0.1'), await newGuest('10.8.0.1')];
    if (!beta) for (const q of queued) await walletRepository.credit(q.id, 10, 'admin_adjust', `qa-ga-q-${q.id}`);
    const qSocks = new Map();
    const qPids = queued.map((_, i) => `qa-ga-q${i}-${rid}`);
    for (const [i, q] of queued.entries()) qSocks.set(qPids[i], await connect(q.token));
    const found = qPids.map((p) => race(qSocks.get(p), ['matchFound', 'matchFailed', 'gameError'], 8000));
    const startedQ = qPids.map((p) => race(qSocks.get(p), ['gameStarted'], 8000));
    for (const p of qPids) { qSocks.get(p).emit('joinQueue', { pid: p }); await sleep(150); }
    const matched = await Promise.all(found);
    check('จับคู่ได้ครบทั้ง 3 guest', matched.every((m) => m.event === 'matchFound'), JSON.stringify(matched));
    await Promise.all(startedQ);
    check('เกมจากคิวเล่นจนจบ', matched[0].event === 'matchFound' && await playToEnd(matched[0].payload.code, qSocks));

    // ── 10) หลังเล่นจบ (TP-1406 ข้อ 1 · TP-1408 ข้อ 3) ──
    section('10. RK-12 / LB-5: guest ที่เล่นจบแล้วไม่มีสถิติ ไม่ขึ้นตาราง ไม่ได้กรอบอันดับ');
    const guestIds = [g1.id, g2.id, ...queued.map((q) => q.id)];
    const statRows = (await query('SELECT (SELECT count(*) FROM season_game_results WHERE user_id = ANY($1::bigint[]))::int log, (SELECT count(*) FROM player_season_stats WHERE user_id = ANY($1::bigint[]))::int stat', [guestIds])).rows[0];
    check('guest ไม่มีแถว season_game_results / player_season_stats', statRows.log === 0 && statRows.stat === 0, JSON.stringify(statRows));
    const memberStat = (await query('SELECT count(*)::int c FROM player_season_stats WHERE user_id = $1', [member.id])).rows[0].c;
    if (features.seasonStats) check('control: สมาชิกในเกมเดียวกันมีสถิติ', memberStat === 1, String(memberStat));
    else check('beta: ไม่มีสถิติของใครเลย', memberStat === 0);
    const names = [g1.name, g2.name, ...queued.map((q) => q.name)];
    if (features.leaderboard) {
      const board = await playerRepository.findLeaderboard(50);
      const lb = await call('GET', '/api/leaderboard', { token: g1.token });
      check('ตารางคะแนน: guest เปิดดูได้ · ไม่มีชื่อ guest · มีสมาชิก', lb.status === 200 && !lb.body.leaderboard.some((r) => names.includes(r.publicName)) && board.some((r) => r.publicName === member.public_name), JSON.stringify(lb.body).slice(0, 200));
    } else {
      check('beta: /api/leaderboard → 404', (await call('GET', '/api/leaderboard', { token: g1.token })).status === 404);
    }
    const rolled = await seasonRepository.rollover({ force: true });
    const rankFrames = (await query("SELECT user_id FROM user_frames WHERE source = 'rank'")).rows.map((r) => Number(r.user_id));
    if (features.leaderboard) check('rollover: สมาชิกได้กรอบอันดับ · ไม่มี guest คนใดได้', rankFrames.includes(Number(member.id)) && !rankFrames.some((id) => guestIds.includes(id)), JSON.stringify([rolled.status, rankFrames]));
    else check('beta: rollover ถูกข้าม ไม่มีกรอบอันดับ', rolled.status === 'beta_skipped' && rankFrames.length === 0, JSON.stringify(rolled));
    const guestFrames = (await query('SELECT user_id, frame_code, source FROM user_frames WHERE user_id = ANY($1::bigint[])', [guestIds])).rows;
    if (features.betaFrame) {
      check('beta: guest ที่เล่นจบได้กรอบ beta คนละใบและถูกใส่ให้ (ข้อยกเว้นของ GA-4 · RM-17) — ไม่มีกรอบอื่น',
        guestFrames.length === guestIds.length && guestFrames.every((f) => f.frame_code === 'beta_tester' && f.source === 'event')
        && (await call('GET', '/api/auth/me', { token: g1.token })).body.user.avatar.frameCode === 'beta_tester', JSON.stringify(guestFrames));
      check('beta: guest ยังถอด/เปลี่ยนกรอบเองไม่ได้', (await call('PUT', '/api/profile/frame', { token: g1.token, body: { code: null } })).status === 403);
    } else {
      check('full: guest ไม่ได้กรอบใดเลย', guestFrames.length === 0, JSON.stringify(guestFrames));
    }
    check('การปลอม kind ไม่ได้สิทธิ์: token เซ็นใหม่อ้าง member แต่แถวยังเป็น guest → 403', (await call('PUT', '/api/profile/avatar', { token: signAuthToken({ id: g1.id, token_version: 0, account_kind: 'member' }), body: { kind: 'letter' } })).status === 403);
    check('ด่านซื้อชั้นข้อมูลตัดสินจากแถว: rejects สำหรับ guest', (await rejects(() => itemRepository.purchase(g1.id, 'hard_mode_unlock', `ga-repo-${rid}`)))?.statusCode === 403);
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

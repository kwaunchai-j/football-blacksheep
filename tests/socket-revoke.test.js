// T-1407 🔒 · TP-MA16 (design.md MA-16 · MD-7 แก้ 2026-11-26 · security.md #32 · review.md #46)
// socket ที่เชื่อมอยู่ต้องหลุดทันทีเมื่อ token ของบัญชีนั้นใช้ไม่ได้แล้ว — และ socket ของบัญชีอื่นต้องไม่หลุด
//
// ต้องมี Postgres จริง (migration ถึง 0002_mobile_app) · ไม่ต่อเน็ต · ลบทุกแถวที่สร้างใน finally
// ทริกเกอร์ที่เทสต์: logout (HTTP) · token_version เพิ่มด้วยเหตุอื่น (revokeUserSessions) · แอดมินปิดบัญชี (HTTP /api/reports/users/:id/active)
// · รวมบัญชี (จุดเกาะ withRevocation — T-1404 ยังไม่มี จึงจำลองด้วยแถว guest ที่ INSERT ตรง) · ROLLBACK ต้องไม่ตัด
process.env.RELEASE_MODE = process.env.RELEASE_MODE || 'full'; // ชุดนี้ทดสอบเส้นทางเต็ม (design.md RM-12) — ต้องตั้งก่อน require โค้ด server
process.env.JWT_SECRET = 'changeme'.repeat(5); // test-only placeholder (>=32 chars)

const fs = require('fs');
const http = require('http');
const path = require('path');
const { io: ioClient } = require('socket.io-client');
const ROOT = path.join(__dirname, '..');
const createApp = require(ROOT + '/server/src/app');
const createRealtimeServer = require(ROOT + '/server/src/realtime');
const { env } = require(ROOT + '/server/src/config/env');
const { query, closePool } = require(ROOT + '/server/src/db/pool');
const authService = require(ROOT + '/server/src/auth/authService');
const userRepository = require(ROOT + '/server/src/db/repositories/userRepository');
const sessionRevocation = require(ROOT + '/server/src/auth/sessionRevocation');
const { signAuthToken } = require(ROOT + '/server/src/auth/tokens');

let pass = 0;
let fail = 0;
const check = (name, ok, extra = '') => {
  if (ok) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' :: ' + extra : '')); }
};
const section = (t) => console.log(`\n[${t}]`);
const rid = Math.random().toString(36).slice(2, 8);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const createdUserIds = [];
const sockets = [];
const originalAdminKey = env.adminKey;

let port = 0;
async function call(method, p, { token, headers = {}, body } = {}) {
  const res = await fetch(`http://127.0.0.1:${port}${p}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* ไม่ใช่ JSON */ }
  return { status: res.status, body: json };
}

// socket ที่จดว่าหลุดเมื่อไหร่ · ใช้ผล connect จริง (ไม่ใช่ mock)
function connect(token) {
  return new Promise((resolve, reject) => {
    const s = ioClient(`http://127.0.0.1:${port}`, { transports: ['websocket'], reconnection: false, auth: { token } });
    s.__disconnectReason = null;
    s.on('disconnect', (reason) => { s.__disconnectReason = reason; });
    s.on('connect', () => { sockets.push(s); resolve(s); });
    s.on('connect_error', reject);
  });
}
const rejected = (token) => connect(token).then((s) => { s.close(); return null; }, (e) => e.message);
// รอจน socket หลุด (สูงสุด ms) · true = หลุด
async function waitGone(s, ms = 2000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (!s.connected) return true;
    await sleep(25);
  }
  return !s.connected;
}
// รอให้เซิร์ฟเวอร์จัด room เสร็จ: ผู้ใช้ socket ที่เพิ่ง connect แล้วต้องอยู่ใน room user:<id> (ถามจาก server จริง)
let ioRef = null;
const inRoom = async (userId) => (await ioRef.in(sessionRevocation.userRoom(userId)).fetchSockets()).length;

async function makeUser(tag) {
  const u = await authService.loginWithGoogle({ googleId: `qa-rev-${tag}-${rid}`, email: `qa-rev-${tag}-${rid}@example.test`, displayName: `QA rev ${tag}` });
  createdUserIds.push(u.id);
  return u;
}
async function makeGuestRow() {
  const { rows } = await query(
    "INSERT INTO users (account_kind, guest_device_hash, public_name) VALUES ('guest', $1, 'guest' || nextval('guest_name_seq')) RETURNING id, token_version, account_kind",
    [`qa-rev-guest-${rid}-${createdUserIds.length}`.padEnd(64, '0')]
  );
  createdUserIds.push(rows[0].id);
  return rows[0];
}
const tokenVersionOf = async (id) => (await query('SELECT token_version FROM users WHERE id = $1', [id])).rows[0].token_version;
// ตัวช่วยสร้างฉากมาตรฐาน: A เชื่อมสอง socket (สองเครื่อง) · B เชื่อมหนึ่ง socket
async function scene(tag) {
  const A = await makeUser(`${tag}a`);
  const B = await makeUser(`${tag}b`);
  const tokenA = signAuthToken(A);
  const tokenB = signAuthToken(B);
  const a1 = await connect(tokenA);
  const a2 = await connect(tokenA);
  const b1 = await connect(tokenB);
  return { A, B, tokenA, tokenB, a1, a2, b1 };
}

async function cleanup() {
  for (const s of sockets) { try { s.close(); } catch { /* ปิดแล้ว */ } }
  env.adminKey = originalAdminKey;
  if (createdUserIds.length) {
    await query('DELETE FROM coin_transactions WHERE user_id = ANY($1::bigint[])', [createdUserIds]);
    await query('DELETE FROM users WHERE id = ANY($1::bigint[])', [createdUserIds]);
  }
}

(async () => {
  const server = http.createServer(createApp());
  const realtime = createRealtimeServer(server);
  ioRef = realtime.io;
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  port = server.address().port;
  try {
    // ── 1) logout / ออกจากระบบทุกเครื่อง ──
    section('1. logout → socket ทุกตัวของ A หลุด · B ไม่หลุด (TP-MA16 ข้อ 1)');
    const s1 = await scene('lo');
    check('ตั้งต้น: socket เข้า room user:<id> ตอน handshake (A สองตัว · B หนึ่งตัว)', (await inRoom(s1.A.id)) === 2 && (await inRoom(s1.B.id)) === 1, `${await inRoom(s1.A.id)}/${await inRoom(s1.B.id)}`);
    const lo = await call('POST', '/api/auth/logout', { token: s1.tokenA });
    check('logout → 204', lo.status === 204, String(lo.status));
    check('socket ทั้งสองตัวของ A (สองเครื่อง) หลุดทันที', (await waitGone(s1.a1)) && (await waitGone(s1.a2)), `${s1.a1.connected}/${s1.a2.connected}`);
    check('ฝั่ง client เห็น disconnect เพราะ server ตัด (io server disconnect)', s1.a1.__disconnectReason === 'io server disconnect', String(s1.a1.__disconnectReason));
    await sleep(150);
    check('negative control: socket ของ B ยังเชื่อมอยู่', s1.b1.connected === true);
    check('handshake ใหม่ด้วย token เดิมของ A → ปฏิเสธ unauthorized', (await rejected(s1.tokenA)) === 'unauthorized');
    const roomsBefore = realtime.ctx.rooms.rooms.size;
    s1.a1.emit('createRoom', { pid: 'x', mode: 'blacksheep' }); // socket ที่หลุดแล้ว: emit ไม่ถึง server (ถูกเก็บในบัฟเฟอร์ client ไม่ส่ง)
    s1.a1.emit('joinQueue', {});
    await sleep(300);
    check('หลังถูกตัด socket ปิดอยู่ ส่ง createRoom / joinQueue ไม่ได้ (ไม่มีห้องถูกสร้างเพิ่ม)', s1.a1.connected === false && realtime.ctx.rooms.rooms.size === roomsBefore, `${roomsBefore} → ${realtime.ctx.rooms.rooms.size}`);

    // ── 2) token_version เพิ่มด้วยเหตุอื่น ──
    section('2. token_version เพิ่มด้วยเหตุอื่น (revokeUserSessions) → A หลุด · B ไม่หลุด (ข้อ 2)');
    const s2 = await scene('tv');
    const tvBefore = await tokenVersionOf(s2.A.id);
    const tvNew = await sessionRevocation.revokeUserSessions(s2.A.id);
    check('คืน token_version ใหม่ = เดิม + 1 และในฐานตรงกัน', tvNew === tvBefore + 1 && (await tokenVersionOf(s2.A.id)) === tvBefore + 1, `${tvBefore} → ${tvNew}`);
    check('socket ของ A ทั้งสองตัวหลุด', (await waitGone(s2.a1)) && (await waitGone(s2.a2)));
    await sleep(150);
    check('negative control: B ไม่หลุด', s2.b1.connected === true);
    check('revokeUserSessions ของบัญชีที่ไม่มี → null ไม่ตัดใคร', (await sessionRevocation.revokeUserSessions(999999999999)) === null && s2.b1.connected === true);

    // ── 3) แอดมินปิดบัญชี (MD-7) ──
    section('3. แอดมินปิดบัญชี → socket หลุดทันที · เปิดบัญชีใหม่ไม่ตัดใคร (ข้อ 3)');
    env.adminKey = env.adminKey || 'changeme-admin-key-0123456789'; // placeholder สำหรับเทสต์ — คืนค่าเดิมใน cleanup
    const adminHeaders = { 'x-admin-key': env.adminKey };
    const s3 = await scene('ad');
    const off = await call('POST', `/api/reports/users/${s3.A.id}/active`, { headers: adminHeaders, body: { active: false } });
    check('แอดมินปิดบัญชี → 200 isActive=false', off.status === 200 && off.body?.isActive === false, JSON.stringify(off));
    check('socket ของ A หลุดทันที ไม่ใช่รอหลุดเอง', (await waitGone(s3.a1)) && (await waitGone(s3.a2)));
    await sleep(150);
    check('negative control: B ไม่หลุด', s3.b1.connected === true);
    const rowOff = (await query('SELECT is_active, token_version FROM users WHERE id = $1', [s3.A.id])).rows[0];
    check('ฐาน: is_active=false และ token_version เพิ่มขึ้น', rowOff.is_active === false && rowOff.token_version === s3.A.token_version + 1, JSON.stringify(rowOff));
    check('handshake ใหม่ด้วย token เดิมของบัญชีที่ปิด → ปฏิเสธ', (await rejected(s3.tokenA)) === 'unauthorized');
    const on = await call('POST', `/api/reports/users/${s3.A.id}/active`, { headers: adminHeaders, body: { active: true } });
    check('เปิดบัญชีกลับ → 200 isActive=true · token เดิมยังใช้ไม่ได้ (ถูกเพิ่มเวอร์ชันตอนปิดแล้ว)', on.status === 200 && on.body?.isActive === true && (await rejected(s3.tokenA)) === 'unauthorized', JSON.stringify(on));
    check('เปิดบัญชีไม่ตัด socket ของ B', s3.b1.connected === true);
    const ghost = await call('POST', '/api/reports/users/999999999999/active', { headers: adminHeaders, body: { active: false } });
    check('ปิดบัญชีที่ไม่มี → 404', ghost.status === 404, String(ghost.status));

    // ── 4) รวมบัญชี (จุดเกาะ withRevocation — T-1404 ยังไม่มี) ──
    section('4. จุดเกาะของการรวมบัญชี: withRevocation ตัดเฉพาะแถว guest ที่ revoke (ข้อ 4)');
    const T = await makeUser('mt'); // สมาชิกปลายทาง
    const G = await makeGuestRow(); // แถว guest ต้นทาง
    const B4 = await makeUser('mb');
    const tokenT = signAuthToken(T);
    const tokenG = signAuthToken(G);
    const t1 = await connect(tokenT);
    const g1 = await connect(tokenG);
    const g2 = await connect(tokenG);
    const b4 = await connect(signAuthToken(B4));
    await sessionRevocation.withRevocation(async (tx) => {
      // จำลองทรานแซกชันรวมบัญชี: ปิดแถว guest ทั้งแถว (is_active=false + token_version) ผ่าน tx.revoke
      const row = await tx.revoke(G.id, { deactivate: true });
      check('tx.revoke คืนแถวที่ปิดแล้ว', row && row.is_active === false && row.token_version === G.token_version + 1, JSON.stringify(row));
      await sleep(250); // ยังไม่ COMMIT → ห้ามตัดระหว่างทรานแซกชัน
      check('ระหว่างทรานแซกชัน (ยังไม่ COMMIT) socket ของ guest ยังไม่ถูกตัด', g1.connected && g2.connected);
    });
    check('หลัง COMMIT: socket ทุกตัวของแถว guest หลุด', (await waitGone(g1)) && (await waitGone(g2)));
    await sleep(150);
    check('socket ของสมาชิกปลายทางไม่ถูกตัด · B ไม่หลุด (negative control)', t1.connected === true && b4.connected === true);

    // ── 5) ROLLBACK ต้องไม่ตัด ──
    section('5. ทรานแซกชัน ROLLBACK → ไม่ตัด socket · token_version ไม่เปลี่ยน (ข้อ 6)');
    const s5 = await scene('rb');
    const tv5 = await tokenVersionOf(s5.A.id);
    let threw = false;
    try {
      await sessionRevocation.withRevocation(async (tx) => {
        await tx.revoke(s5.A.id, { deactivate: true });
        throw new Error('บังคับให้ทรานแซกชันล้ม');
      });
    } catch (err) { threw = err.message === 'บังคับให้ทรานแซกชันล้ม'; }
    await sleep(300);
    const row5 = (await query('SELECT is_active, token_version FROM users WHERE id = $1', [s5.A.id])).rows[0];
    check('error ถูกโยนกลับถึงผู้เรียก', threw);
    check('token_version ไม่เปลี่ยน · is_active ยัง true (ROLLBACK)', row5.token_version === tv5 && row5.is_active === true, JSON.stringify(row5));
    check('ไม่มีการตัด socket ของ A และ B', s5.a1.connected && s5.a2.connected && s5.b1.connected);
    check('token เดิมของ A ยัง handshake ได้', (await rejected(s5.tokenA)) === null);

    // ── 6) ทริกเกอร์ที่ไม่ใช่การยกเลิก token → ไม่มี socket หลุด ──
    section('6. negative control เพิ่ม: ตั้งชื่อ · เปลี่ยนอวาตาร์ · อ่านข้อมูล → ไม่มี socket หลุด (ข้อ 9)');
    const s6 = await scene('nc');
    const nm = await call('PUT', '/api/profile/name', { token: s6.tokenA, body: { name: `rev_${rid}` } });
    const av = await call('PUT', '/api/profile/avatar', { token: s6.tokenA, body: { kind: 'letter' } });
    const wl = await call('GET', '/api/wallet', { token: s6.tokenA });
    check('คำขอปกติสำเร็จ (ตั้งชื่อ 200 · wallet 200)', nm.status === 200 && wl.status === 200, `${nm.status} ${av.status} ${wl.status}`);
    await sleep(300);
    check('socket ของ A และ B ไม่หลุดเลย', s6.a1.connected && s6.a2.connected && s6.b1.connected);

    // ── 8) security.md #46: ฐานล่มไม่ใช่ "token ตาย" ──
    section('8. #46 — ฐานล่มตอน handshake / requireAuth ต้องไม่ตอบ UNAUTHORIZED / 401');
    // เกณฑ์เดียวกับที่แอปใช้ตัดสินว่าจะล้าง token (mobile/src/realtime/socket.ts#isUnauthorizedError)
    const appWouldWipe = (e) => e?.data?.code === 'UNAUTHORIZED' || e?.message === 'unauthorized';
    const connectError = (token) => connect(token).then((s) => { s.close(); return null; }, (e) => e);
    const U = await makeUser('db');
    const tokenU = signAuthToken(U);
    const Dead = await makeUser('dbdead');
    const tokenDead = signAuthToken(Dead);
    await sessionRevocation.revokeUserSessions(Dead.id);
    const Off = await makeUser('dboff');
    const tokenOff = signAuthToken(Off);
    await query('UPDATE users SET is_active = false WHERE id = $1', [Off.id]); // เทสต์ตั้ง fixture ตรง ๆ (ไม่ใช่โค้ดแอป)
    for (const [why, tk] of [['ไม่มี token', undefined], ['token มั่ว', 'not.a.jwt'], ['token ถูกยกเลิก', tokenDead], ['บัญชีถูกปิด', tokenOff]]) {
      const e = await connectError(tk);
      check(`ฐานปกติ: ${why} → UNAUTHORIZED เหมือนเดิม`, e?.data?.code === 'UNAUTHORIZED' && e.message === 'unauthorized', JSON.stringify(e?.data));
      check(`ฐานปกติ: ${why} → GET /api/auth/me = 401`, (await call('GET', '/api/auth/me', { token: tk })).status === 401);
    }
    const realFindById = userRepository.findById;
    const dbDown = async () => { throw new Error('qa-db-down: connect ECONNREFUSED'); };
    try {
      userRepository.findById = dbDown;
      const e = await connectError(tokenU);
      check('ฐานล่มตอน handshake → ปฏิเสธด้วย SERVICE_UNAVAILABLE', e?.data?.code === 'SERVICE_UNAVAILABLE' && e.message === 'service_unavailable', JSON.stringify([e?.message, e?.data]));
      check('…และตามเกณฑ์ของแอป จะไม่ล้าง token', e !== null && appWouldWipe(e) === false);
      check('…ไม่หลุดรายละเอียดภายในไปถึง client', !JSON.stringify([e?.message, e?.data]).includes('qa-db-down'));
      const me = await call('GET', '/api/auth/me', { token: tokenU });
      check('ฐานล่มตอน requireAuth → 5xx ไม่ใช่ 401 · ข้อความกลาง', me.status >= 500 && me.status < 600 && !JSON.stringify(me.body).includes('qa-db-down'), `${me.status} ${JSON.stringify(me.body)}`);
      const lo = await call('POST', '/api/auth/logout', { token: tokenU });
      check('เส้นอื่นที่ใช้ requireAuth ก็ 5xx เช่นกัน', lo.status >= 500, String(lo.status));
      const junk = await connectError('not.a.jwt');
      check('ฐานล่ม + token ลายเซ็นผิด → ยัง UNAUTHORIZED (ตัดสินได้โดยไม่ต้องถามฐาน)', junk?.data?.code === 'UNAUTHORIZED', JSON.stringify(junk?.data));
    } finally {
      userRepository.findById = realFindById;
    }
    const back = await connect(tokenU);
    check('ฐานกลับมา: token ใบเดิมต่อ socket ได้ และ /me = 200', back.connected && (await call('GET', '/api/auth/me', { token: tokenU })).status === 200);
    back.close();
    // ฐานล่มพอดีระหว่างตรวจซ้ำหลัง join: ตัดไว้ก่อน แต่ต้องไม่ใช่ UNAUTHORIZED
    let calls = 0;
    let dropped = null;
    try {
      userRepository.findById = async (id) => { calls++; if (calls === 1) return realFindById(id); return dbDown(); };
      dropped = await connect(tokenU);
      check('ตรวจซ้ำหลัง join ไม่ได้ → server ตัด socket (fail-closed)', await waitGone(dropped));
      await sleep(100);
      check("…เป็น 'io server disconnect' ไม่ใช่ connect_error แบบ UNAUTHORIZED (แอปต่อใหม่ด้วย token เดิม)", dropped.__disconnectReason === 'io server disconnect', String(dropped.__disconnectReason));
    } finally {
      userRepository.findById = realFindById;
    }

    // ── 7) [R] ฟังก์ชันเดียว ──
    section('7. [R] ไม่มีที่ไหนใน server/src เขียน UPDATE users ... token_version / is_active ตรง ๆ นอกฟังก์ชันเดียว (ข้อ 8)');
    const offenders = [];
    (function walk(dir) {
      for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, ent.name);
        if (ent.isDirectory()) { if (ent.name !== 'migrations') walk(full); continue; }
        if (!ent.name.endsWith('.js')) continue;
        if (full.endsWith(path.join('auth', 'sessionRevocation.js'))) continue;
        const src = fs.readFileSync(full, 'utf8');
        // รวมคำสั่งที่ยาวหลายบรรทัด: หา UPDATE users ... SET ... จนถึง WHERE/RETURNING/ปิดสตริง
        for (const m of src.matchAll(/UPDATE\s+users\s+SET[\s\S]{0,300}?(?:WHERE|RETURNING|`|'|")/gi)) {
          if (/\btoken_version\b|\bis_active\b/i.test(m[0])) offenders.push(`${path.relative(ROOT, full)}: ${m[0].replace(/\s+/g, ' ').slice(0, 90)}`);
        }
      }
    })(path.join(ROOT, 'server', 'src'));
    check('ไม่มีใครนอก auth/sessionRevocation.js แก้ token_version / is_active ของ users', offenders.length === 0, offenders.join(' | '));
    check('ไม่มีใครนอกฟังก์ชันเดียวเรียก disconnectSockets', (() => {
      const hits = [];
      (function walk(dir) {
        for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, ent.name);
          if (ent.isDirectory()) { walk(full); continue; }
          if (!ent.name.endsWith('.js') || full.endsWith(path.join('auth', 'sessionRevocation.js'))) continue;
          const codeLines = fs.readFileSync(full, 'utf8').split('\n').filter((l) => !l.trim().startsWith('//'));
          if (codeLines.some((l) => /\.disconnectSockets\(/.test(l))) hits.push(path.relative(ROOT, full));
        }
      })(path.join(ROOT, 'server', 'src'));
      return hits.length === 0;
    })());
  } finally {
    server.close();
    for (const s of sockets) { try { s.close(); } catch { /* ปิดแล้ว */ } }
    await sleep(200);
    console.log('\n[cleanup]');
    await cleanup();
    check('ลบข้อมูลทดสอบออกหมดแล้ว', (await query('SELECT count(*)::int c FROM users WHERE id = ANY($1::bigint[])', [createdUserIds])).rows[0].c === 0);
    await closePool();
  }
  console.log(`\nรวม: ${pass} ผ่าน / ${fail} ไม่ผ่าน`);
  process.exit(fail === 0 ? 0 : 1);
})().catch(async (e) => {
  console.error('ล้มระหว่างเทสต์:', e);
  try { await cleanup(); await closePool(); } catch { /* ไม่มีอะไรทำต่อ */ }
  process.exit(1);
});

// review.md #126 · #127 · #129 · #131 · #135 · #136 · #139 (รอบ 5)
//   #126  จอจบ quiz = คะแนนของเกมนี้ + winners นิยามเดียวกับสถิติ
//   #127  ชื่อในห้องของสมาชิกอ่านจากแถวสดทุกทางเข้า (สร้าง · เข้า · คิว)
//   #129  เข้าคิวซ้ำจาก socket ใหม่รับช่วงตำแหน่งเดิม · คนอื่นแย่งไม่ได้ · เข้าห้องแล้วออกจากคิว
//   #131  beta: ข้อความของ server ไม่พูดถึงเหรียญ/การซื้อ
//   #135  rejoined มี remainingMs = เวลาที่เหลือจริง
//   #136  หน้าแอดมินบอกว่านับต่อห้อง (ตรงกับจำนวนแถว games)
//   #139  listener ทุกตัวถูกครอบด้วย guardRegistration — throw ต้องไม่หลุดเป็น uncaughtException
//   #137  requireAuth บอก ACCOUNT_DISABLED เฉพาะบัญชีที่ถูกปิด (design.md MA-18) · กรณีอื่นเป็น 401 เดิม
//
// ใช้ **ฐานชั่วคราว** fbs_migtest_* (role ต้องมี CREATEDB · ตั้ง MIGTEST_ADMIN_URL) · server อยู่ใน process เดียวกับเทสต์ ·
// ย่อจำนวนข้อ quiz (2) และเวลาโชว์เฉลย (200 ms) · MATCH_SIZE = 3 (ค่าตั้งต้น)
process.env.RELEASE_MODE = process.env.RELEASE_MODE || 'full';
process.env.GAME_MODE_WHOAMI = 'on';
process.env.MATCH_SIZE = '3';
process.env.JWT_SECRET = 'changeme'.repeat(5); // test-only placeholder (>=32 chars)
process.env.TRUST_PROXY = '1'; // ให้แต่ละ socket มี IP ของตัวเองผ่าน x-forwarded-for — เพดาน createRoom 10/นาที/IP ไม่ปนข้ามเคส
process.env.ADMIN_KEY = 'test-admin-key-rooms'; // test-only placeholder (>=16 chars)

const { spawnSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { Client } = require('pg');
const { io: ioClient } = require('socket.io-client');

const ROOT = path.join(__dirname, '..');
// ต้องตั้งก่อน require ชั้น realtime/โหมด — โมดูลอ่านค่านี้ตอนโหลด
const constants = require(ROOT + '/server/src/game/constants');
constants.QUIZ_QUESTION_COUNT = 2;
constants.QUIZ_REVEAL_DISPLAY_MS = 200;
const { env } = require(ROOT + '/server/src/config/env');
const { migrate, isProductionTarget } = require(ROOT + '/server/src/db/migrate');

let pass = 0;
let fail = 0;
let finished = false;
const check = (name, ok, extra = '') => {
  if (ok) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' :: ' + extra : '')); }
};
const section = (t) => console.log(`\n[${t}]`);
const rid = crypto.randomBytes(4).toString('hex');
const DB = `fbs_migtest_${rid}_room`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let created = false;
let backupDir = null;
let ipSeq = 0;
let seq = 0;
const nextIp = () => `10.77.${Math.floor(++ipSeq / 250)}.${(ipSeq % 250) + 1}`;

// ตายกลางทาง (event loop ว่าง / error ที่ไม่มีใครจับ) ต้องไม่จบด้วย exit 0
process.on('exit', () => {
  if (!finished) { console.log('  FAIL เทสต์จบก่อนถึงบรรทัดสุดท้าย'); process.exitCode = 1; }
});
const uncaught = [];
process.on('uncaughtException', (err) => { uncaught.push(err); console.log('  (uncaughtException: ' + (err && err.message) + ')'); });

function adminUrl() {
  const url = new URL(process.env.MIGTEST_ADMIN_URL || env.databaseUrl);
  url.pathname = '/postgres';
  return url;
}
function tempUrl() {
  const url = adminUrl();
  url.pathname = '/' + DB;
  return url.toString();
}
async function adminQuery(sql) {
  const client = new Client({ connectionString: adminUrl().toString() });
  await client.connect();
  try { return await client.query(sql); } finally { await client.end(); }
}
function connect(port, token) {
  return new Promise((resolve, reject) => {
    const s = ioClient(`http://127.0.0.1:${port}`, { transports: ['websocket'], reconnection: false, auth: { token }, extraHeaders: { 'x-forwarded-for': nextIp() } });
    s.on('connect', () => resolve(s));
    s.on('connect_error', reject);
  });
}
function race(sock, events, timeoutMs = 5000) {
  return new Promise((resolve) => {
    const hs = [];
    const t = setTimeout(() => { cleanup(); resolve({ event: '__timeout' }); }, timeoutMs);
    const cleanup = () => hs.forEach(([e, h]) => sock.off(e, h));
    for (const e of events) {
      const h = (payload) => { clearTimeout(t); cleanup(); resolve({ event: e, payload }); };
      hs.push([e, h]); sock.on(e, h);
    }
  });
}
async function waitUntil(fn, ms = 5000, step = 30) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await fn()) return true; await sleep(step); }
  return Boolean(await fn());
}
const isWhole = (n, max) => Number.isInteger(n) && n >= 0 && n <= max;

async function main() {
  console.log('review.md #126 · #127 · #129 · #131 · #135 · #136 · #139');
  if (isProductionTarget({ nodeEnv: 'development', databaseUrl: adminUrl().toString() })) {
    check('ฐานที่ใช้สร้างฐานชั่วคราวเป็นเครื่องตัวเองเท่านั้น', false, 'MIGTEST_ADMIN_URL ชี้ฐานที่ไม่ใช่เครื่องตัวเอง');
    return;
  }
  try {
    await adminQuery(`CREATE DATABASE ${DB}`);
    created = true;
  } catch (err) {
    check('สร้างฐานชั่วคราวได้ (role ต้องมี CREATEDB)', false, `${err.message} — ตั้ง MIGTEST_ADMIN_URL`);
    return;
  }
  backupDir = fs.mkdtempSync(path.join(os.tmpdir(), `fbs-room-${rid}-`));
  const quiet = { info() {}, warn() {}, error() {} };
  const migrated = await migrate({ connectionString: tempUrl(), nodeEnv: 'development', log: quiet, backupDir });
  check('migrate ฐานชั่วคราวผ่าน', migrated.exitCode === 0, JSON.stringify([migrated.exitCode, migrated.problems]));
  if (migrated.exitCode !== 0) return;
  const seed = spawnSync(process.execPath, [path.join(ROOT, 'server', 'scripts', 'db-seed.js')], { env: { ...process.env, DATABASE_URL: tempUrl(), NODE_ENV: 'development' }, encoding: 'utf8', cwd: ROOT, timeout: 120000 });
  check('seed คลังคำ/คำถามลงฐานชั่วคราว', seed.status === 0, `${seed.stdout}${seed.stderr}`.slice(-200));
  env.databaseUrl = tempUrl();
  const { query, closePool } = require(ROOT + '/server/src/db/pool');
  const dbName = (await query('SELECT current_database() AS d')).rows[0].d;
  check('fixture: pool ชี้ฐานชั่วคราว ไม่ใช่ฐาน dev', dbName === DB, dbName);
  if (dbName !== DB) { await closePool(); return; }

  const createApp = require(ROOT + '/server/src/app');
  const createRealtimeServer = require(ROOT + '/server/src/realtime');
  const authService = require(ROOT + '/server/src/auth/authService');
  const { signAuthToken } = require(ROOT + '/server/src/auth/tokens');
  const { releaseMode, features } = require(ROOT + '/server/src/config/features');
  const matchmaking = require(ROOT + '/server/src/game/matchmaking');
  const quizMode = require(ROOT + '/server/src/game/modes/quizMode');
  const Room = require(ROOT + '/server/src/game/Room');
  const blacksheepMode = require(ROOT + '/server/src/game/modes/blacksheepMode');
  const { TIMER, TimerRegistry } = require(ROOT + '/server/src/realtime/timers');
  const readyFlow = require(ROOT + '/server/src/realtime/flows/readyFlow');
  const { rejoinPayload } = require(ROOT + '/server/src/realtime/payloads');
  console.log(`  โหมดที่ทดสอบ: ${releaseMode}`);
  const beta = !features.economy;

  const server = http.createServer(createApp());
  const realtime = createRealtimeServer(server);
  const { io, ctx } = realtime;
  const rooms = ctx.rooms;
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const socks = [];
  try {
    const userOf = async (id) => authService.resolveUserFromClaims({ sub: String(id), tv: 0 });
    const guest = async () => {
      const r = await query("INSERT INTO users (account_kind, guest_device_hash, public_name, coin_balance) VALUES ('guest', $1, 'guest' || nextval('guest_name_seq'), 100) RETURNING id", [`hash-rf-${++seq}-${rid}`]);
      return userOf(r.rows[0].id);
    };
    const member = async (name) => {
      const sub = `rf-${++seq}-${rid}`;
      const r = await query("INSERT INTO users (account_kind, google_id, email, display_name, public_name, coin_balance) VALUES ('member', $1, $1 || '@example.test', $1, $2, 100) RETURNING id", [sub, name]);
      return userOf(r.rows[0].id);
    };
    const rename = (user, name) => query('UPDATE users SET public_name = $2 WHERE id = $1', [user.id, name]);
    const sockOf = async (user) => { const s = await connect(port, signAuthToken(user)); socks.push(s); return s; };
    const serverSide = (sock) => io.sockets.sockets.get(sock.id);
    const pidOf = () => `rf-${crypto.randomBytes(5).toString('hex')}`;
    const ask = async (sock, event, payload, replies) => { const p = race(sock, [...replies, 'gameError']); sock.emit(event, payload); return p; };
    const rejoin = (sock, code, pid, rejoinToken) => ask(sock, 'rejoinRoom', { code, pid, rejoinToken }, ['rejoined', 'rejoinFailed']);
    const player = async (user) => ({ user, sock: await sockOf(user), pid: pidOf(), token: null, code: null });
    const makeRoom = async (mode, users, extra = {}) => {
      const players = [];
      for (const user of users) players.push(await player(user));
      const made = await ask(players[0].sock, 'createRoom', { pid: players[0].pid, mode, ...extra }, ['roomCreated']);
      players[0].token = made.payload?.rejoinToken;
      const code = made.payload?.code;
      for (const p of players.slice(1)) {
        const joined = await ask(p.sock, 'joinRoom', { code, pid: p.pid }, ['roomJoined']);
        p.token = joined.payload?.rejoinToken;
      }
      return { code, players, room: rooms.getRoom(code), made };
    };
    // ต่อ socket ใหม่แล้วกลับเข้าห้องที่ที่นั่งเดิม
    const comeBack = async (g, i) => {
      const p = g.players[i];
      p.sock = await sockOf(p.user);
      return (await rejoin(p.sock, g.code, p.pid, p.token));
    };

    // ── #139 (ก) ──
    section('1. #139 listener ที่ throw ต้องถูกจับ (guardRegistration ใน realtime/index.js)');
    {
      const sock = await sockOf(await guest());
      const original = matchmaking.dequeueBySocket;
      let called = 0;
      matchmaking.dequeueBySocket = () => { called += 1; matchmaking.dequeueBySocket = original; throw new Error('boom-139'); };
      const before = uncaught.length;
      sock.disconnect();
      await waitUntil(() => called > 0);
      await sleep(100);
      matchmaking.dequeueBySocket = original;
      check('listener disconnect ที่ throw ถูกเรียกจริง', called === 1, String(called));
      check('ไม่หลุดเป็น uncaughtException', uncaught.length === before, uncaught.slice(before).map((e) => e.message).join(' | '));
    }

    // ── #127 ──
    section('2. #127 ชื่อสมาชิกอ่านจากแถวสด — สร้าง · เข้า · คิว');
    {
      const host = await member(`old_h_${rid}`);
      const joiner = await member(`old_j_${rid}`);
      const g = await player(host);
      const j = await player(joiner);
      // ตั้งชื่อใหม่หลัง socket ต่อแล้ว (เหมือนเพิ่งตั้งชื่อในแอป)
      await rename(host, `new_h_${rid}`);
      await rename(joiner, `new_j_${rid}`);
      const made = await ask(g.sock, 'createRoom', { pid: g.pid, mode: 'blacksheep' }, ['roomCreated']);
      check('สร้างห้อง: ชื่อหัวห้องเป็นชื่อใหม่', made.payload?.players?.[0]?.nickname === `new_h_${rid}` && made.payload?.nickname === `new_h_${rid}`, JSON.stringify([made.payload?.nickname, made.payload?.players]));
      const joined = await ask(j.sock, 'joinRoom', { code: made.payload?.code, pid: j.pid }, ['roomJoined']);
      const names = (joined.payload?.players || []).map((p) => p.nickname).sort();
      check('เข้าห้อง: ชื่อคนเข้าเป็นชื่อใหม่', JSON.stringify(names) === JSON.stringify([`new_h_${rid}`, `new_j_${rid}`]), JSON.stringify(names));
      g.sock.emit('leaveRoom'); j.sock.emit('leaveRoom');

      const g1 = await guest();
      const gp = await player(g1);
      const gm = await ask(gp.sock, 'createRoom', { pid: gp.pid, mode: 'blacksheep' }, ['roomCreated']);
      check('guest: ใช้ชื่อ guest ของบัญชีตามเดิม (PN-10)', gm.payload?.nickname === g1.public_name, `${gm.payload?.nickname} / ${g1.public_name}`);
      gp.sock.emit('leaveRoom');

      const q = [await player(await member(`q_a_${rid}`)), await player(await member(`q_b_${rid}`)), await player(await member(`q_c_${rid}`))];
      for (let i = 0; i < 3; i += 1) await rename(q[i].user, `q_new${i}_${rid}`);
      const found = race(q[0].sock, ['matchFound', 'matchFailed', 'gameError'], 8000);
      for (const p of q) { p.sock.emit('joinQueue', { pid: p.pid }); await waitUntil(() => matchmaking.snapshot().some((e) => e.pid === p.pid) || serverSide(p.sock).data.roomCode); }
      const m = await found;
      const queued = (m.payload?.players || []).map((p) => p.nickname).sort();
      check('คิว: ชื่อในเกมเป็นชื่อใหม่ทั้งสามคน', JSON.stringify(queued) === JSON.stringify([`q_new0_${rid}`, `q_new1_${rid}`, `q_new2_${rid}`]), `${m.event} ${JSON.stringify(queued)}`);
      for (const p of q) p.sock.disconnect();
    }

    // ── #129 ──
    section('3. #129 เข้าคิวซ้ำจาก socket ใหม่ · คนอื่นแย่งไม่ได้ · เข้าห้องแล้วออกจากคิว');
    {
      const userA = await guest();
      const userB = await guest();
      const a = await player(userA);
      const b = await player(userB);
      await ask(a.sock, 'joinQueue', { pid: a.pid }, ['queueUpdate']);
      await ask(b.sock, 'joinQueue', { pid: b.pid }, ['queueUpdate']);
      const a2 = await sockOf(userA);
      const oldLeft = race(a.sock, ['queueLeft'], 2000);
      const took = await ask(a2, 'joinQueue', { pid: a.pid }, ['queueUpdate']);
      check('socket ใหม่ของคนเดิมรับช่วงตำแหน่งเดิมทันที (ลำดับ 1 จาก 2)', took.event === 'queueUpdate' && took.payload.position === 1 && took.payload.waiting === 2, JSON.stringify(took));
      check('socket เก่าที่ยังต่ออยู่ได้ queueLeft', (await oldLeft).event === 'queueLeft');
      const again = await ask(a2, 'joinQueue', { pid: a.pid }, ['queueUpdate']);
      check('socket เดิมเข้าซ้ำ → "คุณอยู่ในคิวแล้ว"', again.event === 'gameError' && /อยู่ในคิวแล้ว/.test(again.payload.message), JSON.stringify(again));

      const thief = await player(await guest());
      const stolen = await ask(thief.sock, 'joinQueue', { pid: a.pid }, ['queueUpdate']);
      const held = matchmaking.snapshot();
      check('บัญชีอื่นใช้ pid เดียวกัน → ถูกปฏิเสธ ตำแหน่งเดิมไม่เปลี่ยนมือ',
        stolen.event === 'gameError' && held.length === 2 && held[0].userId === userA.id && held[0].socketId === a2.id, JSON.stringify([stolen, held.map((e) => [e.userId, e.socketId])]));

      a.sock.disconnect();
      await sleep(200);
      const after = matchmaking.snapshot();
      check('socket เก่าหลุดทีหลังไม่เอาตำแหน่งใหม่ออก', after.length === 2 && after[0].socketId === a2.id, JSON.stringify(after.map((e) => [e.userId, e.socketId])));

      const a3 = await sockOf(userA);
      const newPid = pidOf();
      const took3 = await ask(a3, 'joinQueue', { pid: newPid }, ['queueUpdate']);
      check('คนเดิม pid ใหม่ก็รับช่วงได้ (ตัดสินด้วยบัญชี)', took3.event === 'queueUpdate' && matchmaking.snapshot()[0].pid === newPid && matchmaking.snapshot().length === 2, JSON.stringify(took3));

      // สร้างห้องจาก socket ที่อยู่ในคิว → ออกจากคิว
      const leftA = race(a3, ['queueLeft'], 2000);
      const made = await ask(a3, 'createRoom', { pid: newPid, mode: 'blacksheep' }, ['roomCreated']);
      check('สร้างห้องแล้วออกจากคิว + ได้ queueLeft', made.event === 'roomCreated' && (await leftA).event === 'queueLeft' && matchmaking.snapshot().every((e) => e.userId !== userA.id), JSON.stringify(matchmaking.snapshot()));
      // เข้าห้องจาก socket อื่นของคนที่กำลังรอคิว → ออกจากคิว
      const b2 = await sockOf(userB);
      const leftB = race(b.sock, ['queueLeft'], 2000);
      const joined = await ask(b2, 'joinRoom', { code: made.payload?.code, pid: b.pid }, ['roomJoined']);
      check('เข้าห้องจากอีก socket แล้วออกจากคิว + socket ที่รอคิวได้ queueLeft', joined.event === 'roomJoined' && (await leftB).event === 'queueLeft' && matchmaking.snapshot().length === 0, JSON.stringify([joined.event, matchmaking.snapshot()]));

      // กลับเข้าห้องเดิมขณะรอคิวด้วยอีก socket → ออกจากคิว
      const waiting = await sockOf(userB);
      await ask(waiting, 'joinQueue', { pid: pidOf() }, ['queueUpdate']);
      const back = await sockOf(userB);
      const leftC = race(waiting, ['queueLeft'], 2000);
      const re = await rejoin(back, made.payload?.code, b.pid, joined.payload?.rejoinToken);
      check('rejoin แล้วออกจากคิว', re.event === 'rejoined' && (await leftC).event === 'queueLeft' && matchmaking.snapshot().length === 0, JSON.stringify([re.event, matchmaking.snapshot()]));

      // คนสามคนใหม่จับคู่กันได้ โดยไม่มี A/B ปน
      const fresh = [await player(await guest()), await player(await guest()), await player(await guest())];
      const found = race(fresh[2].sock, ['matchFound', 'matchFailed', 'gameError'], 8000);
      for (const p of fresh) { p.sock.emit('joinQueue', { pid: p.pid }); await waitUntil(() => matchmaking.snapshot().some((e) => e.pid === p.pid) || serverSide(p.sock).data.roomCode); }
      const match = await found;
      const inGame = (match.payload?.players || []).map((p) => p.id).sort();
      check('จับคู่ครั้งถัดไปมีแค่สามคนใหม่', JSON.stringify(inGame) === JSON.stringify(fresh.map((p) => p.pid).sort()), `${match.event} ${JSON.stringify(inGame)}`);
      for (const p of fresh) p.sock.disconnect();
      a3.disconnect(); back.disconnect();
    }

    // ── #131 ──
    section(`4. #131 ข้อความของ server (${releaseMode})`);
    {
      // จำลอง "มีคนไปอยู่ห้องอื่นระหว่างรอคิว" แบบที่ด่านถอนคิวจับไม่ทัน → matchFailed
      const q = [await player(await guest()), await player(await guest()), await player(await guest())];
      await ask(q[0].sock, 'joinQueue', { pid: q[0].pid }, ['queueUpdate']);
      await ask(q[1].sock, 'joinQueue', { pid: q[1].pid }, ['queueUpdate']);
      serverSide(q[1].sock).data.roomCode = 'ZZZZ';
      const failed = race(q[0].sock, ['matchFailed', 'matchFound'], 8000);
      q[2].sock.emit('joinQueue', { pid: q[2].pid });
      const f = await failed;
      const msg = f.payload?.message || '';
      check(beta ? 'beta: matchFailed ไม่พูดถึงเหรียญ' : 'full: matchFailed บอกว่าไม่มีใครเสียเหรียญ',
        f.event === 'matchFailed' && msg.includes('กดเข้าคิวใหม่') && msg.includes('เหรียญ') === !beta, `${f.event} ${msg}`);
      serverSide(q[1].sock).data.roomCode = null;

      // สร้างห้องจากคิวล้ม (joinRoom โยน) → ข้อความอีกชุด
      const original = rooms.joinRoom;
      rooms.joinRoom = () => { throw new Error('boom-131'); };
      const p = [await player(await guest()), await player(await guest()), await player(await guest())];
      await ask(p[0].sock, 'joinQueue', { pid: p[0].pid }, ['queueUpdate']);
      await ask(p[1].sock, 'joinQueue', { pid: p[1].pid }, ['queueUpdate']);
      const failed2 = race(p[0].sock, ['matchFailed', 'matchFound'], 8000);
      p[2].sock.emit('joinQueue', { pid: p[2].pid });
      const f2 = await failed2;
      rooms.joinRoom = original;
      const msg2 = f2.payload?.message || '';
      check(beta ? 'beta: จับคู่ไม่สำเร็จ ไม่พูดถึงเหรียญ' : 'full: จับคู่ไม่สำเร็จ บอกว่าไม่มีใครเสียเหรียญ',
        f2.event === 'matchFailed' && msg2.startsWith('จับคู่ไม่สำเร็จ') && msg2.includes('เหรียญ') === !beta, `${f2.event} ${msg2}`);
      for (const x of [...q, ...p]) x.sock.disconnect();

      // ไปเข้าห้องอื่นระหว่าง await หักค่าเข้าคิว → ไม่ถูกดึงเข้าเกมของคิว (#129)
      const originalCharge = matchmaking.chargeEntry;
      const r = [await player(await guest()), await player(await guest()), await player(await guest())];
      matchmaking.chargeEntry = async (...args) => { serverSide(r[1].sock).data.roomCode = 'YYYY'; return originalCharge(...args); };
      await ask(r[0].sock, 'joinQueue', { pid: r[0].pid }, ['queueUpdate']);
      await ask(r[1].sock, 'joinQueue', { pid: r[1].pid }, ['queueUpdate']);
      let pulled = 0;
      r[1].sock.on('matchFound', () => { pulled += 1; });
      const found = race(r[0].sock, ['matchFound', 'matchFailed'], 8000);
      r[2].sock.emit('joinQueue', { pid: r[2].pid });
      const m = await found;
      await sleep(200);
      matchmaking.chargeEntry = originalCharge;
      const seatRoom = rooms.getRoom(m.payload?.code);
      check('ไปอยู่ห้องอื่นระหว่างหักค่าเข้า: ไม่ได้ matchFound · ที่นั่งในเกมคิวถูกตั้งเป็นหลุด (grace)',
        m.event === 'matchFound' && pulled === 0 && serverSide(r[1].sock).data.roomCode === 'YYYY' && ctx.timers.remainingMs(TIMER.DISCONNECT, seatRoom?.code, r[1].pid) > 0,
        JSON.stringify([m.event, pulled, serverSide(r[1].sock).data.roomCode]));
      serverSide(r[1].sock).data.roomCode = null;
      for (const x of r) x.sock.disconnect();

      const api = async (user, method, url, body) => {
        const res = await fetch(`http://127.0.0.1:${port}${url}`, { method, headers: { authorization: `Bearer ${signAuthToken(user)}`, 'content-type': 'application/json' }, body: JSON.stringify(body) });
        return { status: res.status, body: await res.json().catch(() => ({})) };
      };
      const frame = await api(await guest(), 'PUT', '/api/profile/frame', { code: null });
      const frameMsg = JSON.stringify(frame.body);
      check('guest ใส่กรอบ: 403 · ข้อความพูดถึงการซื้อเฉพาะตอนร้านเปิด', frame.status === 403 && frameMsg.includes('ซื้อ') === !beta, `${frame.status} ${frameMsg}`);
      const renamer = await member(`rn_${rid}`);
      await query('UPDATE users SET public_name_set_at = now() WHERE id = $1', [renamer.id]);
      const renamed = await api(renamer, 'PUT', '/api/profile/name', { name: `rn2_${rid}` });
      const renameMsg = JSON.stringify(renamed.body);
      check('เปลี่ยนชื่อครั้งที่สอง: 402 · beta ไม่ชวนซื้อการ์ด', renamed.status === 402 && renameMsg.includes('ซื้อ') === !beta, `${renamed.status} ${renameMsg}`);
    }

    // ── #126 · #135 (quiz) · #136 ──
    section('5. #126 จอจบ quiz · #135 remainingMs ช่วงคำถาม · #136 นับเกมต่อห้อง');
    {
      const g = await makeRoom('quiz', [await guest(), await guest(), await guest()]);
      const { room } = g;
      // เล่นหนึ่งเกม: rights = ลำดับผู้เล่นที่ตอบถูก (คนแรกตอบก่อน) · คืน { finished, reveal }
      const playGame = async (rights) => {
        const first = race(g.players[0].sock, ['quizQuestion', 'gameError'], 8000);
        g.players[0].sock.emit('startRound');
        await first;
        const done = race(g.players[2].sock, ['quizFinished'], 15000);
        let reveal = null;
        for (let i = 0; i < 2; i += 1) {
          await waitUntil(() => room.status === 'question' && room.quizIndex === i);
          const correct = room.quizQuestions[i].correct_choice;
          const wrong = ['a', 'b', 'c', 'd'].find((c) => c !== correct);
          const shown = race(g.players[2].sock, ['quizQuestionReveal'], 5000);
          const order = [...rights, ...[0, 1, 2].filter((n) => !rights.includes(n))];
          for (const n of order) {
            g.players[n].sock.emit('submitAnswer', rights.includes(n) ? correct : wrong);
            await waitUntil(() => room.quizAnswers.has(g.players[n].pid) || room.status !== 'question');
          }
          reveal = (await shown).payload;
        }
        return { finished: (await done).payload, reveal };
      };
      const nameOf = (i) => room.nicknameOf(g.players[i].pid);
      const pointsIn = (rows, i) => rows?.find((r) => r.nickname === nameOf(i))?.points;

      const one = await playGame([0]);
      check('เกม 1: winners = คนตอบถูกคนเดียว', one.finished?.winners?.length === 1 && one.finished.winners[0].nickname === nameOf(0), JSON.stringify(one.finished?.winners));
      check('เกม 1: แถว scoreboard/winners มี nickname · avatar · points', [...(one.finished?.scoreboard || []), ...(one.finished?.winners || [])].every((r) => Object.keys(r).join() === 'nickname,avatar,points'), JSON.stringify(one.finished));
      g.players[0].sock.emit('playAgain');
      await waitUntil(() => room.status === 'lobby');

      // #135 ช่วงคำถาม
      const started = race(g.players[0].sock, ['quizQuestion'], 8000);
      g.players[0].sock.emit('startRound');
      await started;
      await sleep(400);
      g.players[2].sock.disconnect();
      const mid = await comeBack(g, 2);
      check('rejoin ช่วงคำถาม: remainingMs เหลือจริง < เวลาเต็ม · timeoutMs คงค่าเต็ม',
        mid.event === 'rejoined' && isWhole(mid.payload.remainingMs, constants.QUIZ_QUESTION_TIMEOUT_MS) && mid.payload.remainingMs <= mid.payload.timeoutMs - 300 && mid.payload.remainingMs > 8000 && mid.payload.timeoutMs === constants.QUIZ_QUESTION_TIMEOUT_MS,
        JSON.stringify([mid.event, mid.payload?.remainingMs, mid.payload?.timeoutMs]));
      // จบเกมที่สอง: คนที่ 1 ตอบถูกทั้งสองข้อ
      const done2 = race(g.players[2].sock, ['quizFinished'], 15000);
      let reveal2 = null;
      for (let i = 0; i < 2; i += 1) {
        await waitUntil(() => room.status === 'question' && room.quizIndex === i);
        const correct = room.quizQuestions[i].correct_choice;
        const wrong = ['a', 'b', 'c', 'd'].find((c) => c !== correct);
        const shown = race(g.players[2].sock, ['quizQuestionReveal'], 5000);
        for (const n of [1, 0, 2]) {
          g.players[n].sock.emit('submitAnswer', n === 1 ? correct : wrong);
          await waitUntil(() => room.quizAnswers.has(g.players[n].pid) || room.status !== 'question');
        }
        reveal2 = (await shown).payload;
      }
      const two = (await done2).payload;
      check('เกม 2: scoreboard เป็นของเกมนี้ (ผู้ชนะเกม 1 ได้ 0 ไม่สะสม)', pointsIn(two?.scoreboard, 0) === 0 && pointsIn(two?.scoreboard, 1) > 0 && room.scores.get(g.players[0].pid) > 0, JSON.stringify(two?.scoreboard));
      check('เกม 2: เรียงมากไปน้อย · winners = คนที่ 1', two?.scoreboard?.[0]?.nickname === nameOf(1) && two.winners.length === 1 && two.winners[0].nickname === nameOf(1) && two.winners[0].points === two.scoreboard[0].points, JSON.stringify(two));
      check('quizQuestionReveal.scoreboard ตรงกับจอจบ', JSON.stringify(reveal2?.scoreboard) === JSON.stringify(two?.scoreboard), JSON.stringify([reveal2?.scoreboard, two?.scoreboard]));

      g.players[2].sock.disconnect();
      const over = await comeBack(g, 2);
      check('rejoin ตอน quiz_over: scoreboard/winners ตรงกับที่คนอื่นได้ · ไม่มี remainingMs',
        over.payload?.status === 'quiz_over' && JSON.stringify([over.payload.scoreboard, over.payload.winners]) === JSON.stringify([two.scoreboard, two.winners]) && !('remainingMs' in over.payload), JSON.stringify(over));
      g.players[1].sock.emit('leaveRoom'); // ผู้ชนะออกหลังจบ
      await waitUntil(() => !room.has(g.players[1].pid));
      g.players[2].sock.disconnect();
      const later = await comeBack(g, 2);
      check('ผู้ชนะออกจากห้องแล้ว คนกลับเข้ายังเห็นผลเดิม', JSON.stringify(later.payload?.winners) === JSON.stringify(two.winners), JSON.stringify(later.payload?.winners));

      const games = (await query('SELECT count(*)::int AS n FROM games WHERE room_code = $1', [g.code])).rows[0].n;
      check('สองเกมในห้องเดียว = แถว games เดียว (นับต่อห้อง)', games === 1, String(games));
      const dashboard = fs.readFileSync(path.join(ROOT, 'server', 'admin', 'dashboard.js'), 'utf8');
      check('หน้าแอดมินบอกว่านับต่อห้อง ไม่บอกว่านับหลายเกม', dashboard.includes('นับต่อห้อง ไม่ใช่ต่อเกม') && !dashboard.includes('นับหลายเกม') && !dashboard.includes("'เกมที่เริ่มวันนี้'"));
      for (const p of g.players) p.sock.disconnect();
    }

    section('5ข. #137 MA-18 — ปิดบัญชีผ่านเส้นแอดมินจริง แล้วเรียกด้วย token เดิม');
    {
      const http401 = async (token, url = '/api/auth/me') => {
        const res = await fetch(`http://127.0.0.1:${port}${url}`, token ? { headers: { authorization: `Bearer ${token}` } } : {});
        return { status: res.status, body: await res.json().catch(() => ({})) };
      };
      const setActive = async (user, active) => {
        const res = await fetch(`http://127.0.0.1:${port}/api/reports/users/${user.id}/active`, { method: 'POST', headers: { 'x-admin-key': process.env.ADMIN_KEY, 'content-type': 'application/json' }, body: JSON.stringify({ active }) });
        return res.status;
      };
      const plain = (r) => r.status === 401 && r.body.error === 'กรุณาเข้าสู่ระบบก่อน' && !('code' in r.body);
      const disabled = (r) => r.status === 401 && r.body.code === 'ACCOUNT_DISABLED' && r.body.error === 'บัญชีนี้ถูกปิดการใช้งาน';

      for (const [label, user] of [['สมาชิก', await member(`ban_${rid}`)], ['guest', await guest()]]) {
        const token = signAuthToken(user);
        check(`${label}: ก่อนปิด → 200`, (await http401(token)).status === 200);
        check(`${label}: ปิดผ่านเส้นแอดมิน → 200`, (await setActive(user, false)) === 200);
        const after = await http401(token);
        check(`${label}: token เดิม → 401 ACCOUNT_DISABLED`, disabled(after), JSON.stringify(after));
        const other = await http401(token, '/api/frames');
        check(`${label}: เส้นอื่นที่ต้อง login ก็บอกเหมือนกัน`, disabled(other), JSON.stringify(other));
        const refused = await connect(port, token).then((s) => { socks.push(s); return 'connected'; }, (e) => e.message);
        check(`${label}: socket handshake ยังปฏิเสธเหมือนเดิม`, refused !== 'connected', refused);
        check(`${label}: เปิดบัญชีคืน → 200`, (await setActive(user, true)) === 200);
        const stale = await http401(token);
        check(`${label}: เปิดคืนแล้ว token เก่า → 401 ธรรมดา (ไม่มี code)`, plain(stale), JSON.stringify(stale));
        const fresh = { ...user, token_version: (await query('SELECT token_version FROM users WHERE id = $1', [user.id])).rows[0].token_version };
        check(`${label}: token ใหม่ → 200`, (await http401(signAuthToken(fresh))).status === 200);
      }

      const merged = await guest();
      const mergedToken = signAuthToken(merged);
      const target = await member(`mg_${rid}`);
      await query('UPDATE users SET is_active = false, token_version = token_version + 1, merged_into_user_id = $2 WHERE id = $1', [merged.id, target.id]);
      const m = await http401(mergedToken);
      check('guest ที่ถูกรวมบัญชี → 401 ธรรมดา', plain(m), JSON.stringify(m));
      const loggedOut = await member(`lo_${rid}`);
      const loToken = signAuthToken(loggedOut);
      await query('UPDATE users SET token_version = token_version + 1 WHERE id = $1', [loggedOut.id]);
      const lo = await http401(loToken);
      check('token_version ไม่ตรง (บัญชียังเปิด) → 401 ธรรมดา', plain(lo), JSON.stringify(lo));
      const banned = await member(`bx_${rid}`);
      const bannedToken = signAuthToken(banned);
      await setActive(banned, false);
      const forged = `${bannedToken.slice(0, -2)}${bannedToken.endsWith('aa') ? 'bb' : 'aa'}`;
      const [none, bad, ghost] = [await http401(null), await http401(forged), await http401(signAuthToken({ id: 999999999, token_version: 0, account_kind: 'member' }))];
      check('ไม่มี token · ลายเซ็นผิดของบัญชีที่ถูกปิด · บัญชีไม่มีอยู่ → 401 ธรรมดา', plain(none) && plain(bad) && plain(ghost), JSON.stringify([none, bad, ghost]));
    }

    section('6. #126 เสมอ · ไม่มีใครได้แต้ม');
    {
      const room = new Room({ code: 'TIE1', hostId: 'a', mode: 'quiz' });
      for (const id of ['a', 'b', 'c']) room.players.set(id, { nickname: `n_${id}`, avatar: null, userId: null });
      for (const id of ['a', 'b', 'c']) room.scores.set(id, 900);
      room.snapshotScoresForRound();
      const none = quizMode.finalStandings(room);
      check('ทุกคนได้ 0 ในเกมนี้ → winners = []', none.winners.length === 0 && none.scoreboard.every((r) => r.points === 0), JSON.stringify(none));
      room.addPoints('a', 700); room.addPoints('c', 700); room.addPoints('b', 100);
      const tie = quizMode.finalStandings(room);
      check('เสมอที่สูงสุด → หลายแถว', tie.winners.map((r) => r.nickname).sort().join() === 'n_a,n_c' && tie.winners.every((r) => r.points === 700), JSON.stringify(tie));
    }

    // ── #135 โหมดอื่น ──
    section('7. #135 remainingMs — ใบ้ · โหวต · กดพร้อม · whoami');
    {
      const g = await makeRoom('blacksheep', [await guest(), await guest(), await guest()], { clueRounds: 1 });
      const { room } = g;
      const st = race(g.players[2].sock, ['gameStarted', 'gameError'], 8000);
      g.players[0].sock.emit('startRound');
      await st;
      await sleep(400);
      g.players[2].sock.disconnect();
      const clue = await comeBack(g, 2);
      check('rejoin ช่วงใบ้: remainingMs เหลือจริง · turnTimeoutMs คงค่าเต็ม',
        clue.payload?.status === 'clue' && isWhole(clue.payload.remainingMs, constants.CLUE_TURN_TIMEOUT_MS) && clue.payload.remainingMs <= constants.CLUE_TURN_TIMEOUT_MS - 300 && clue.payload.remainingMs > 20000 && clue.payload.turnTimeoutMs === constants.CLUE_TURN_TIMEOUT_MS,
        JSON.stringify([clue.payload?.status, clue.payload?.remainingMs, clue.payload?.turnTimeoutMs]));
      for (let i = 0; i < 3; i += 1) {
        const turn = blacksheepMode.currentTurnId(room);
        const p = g.players.find((x) => x.pid === turn);
        const before = room.clues.length;
        p.sock.emit('submitClue', `คำใบ้${i}`);
        await waitUntil(() => room.clues.length > before);
      }
      await waitUntil(() => room.status === 'voting');
      g.players[2].sock.disconnect();
      const voting = await comeBack(g, 2);
      check('rejoin ช่วงโหวต: มี voteTimeoutMs เต็ม + remainingMs ที่เหลือ', voting.payload?.status === 'voting' && voting.payload.voteTimeoutMs === constants.VOTE_TIMEOUT_MS && isWhole(voting.payload.remainingMs, constants.VOTE_TIMEOUT_MS) && voting.payload.remainingMs > 20000, JSON.stringify([voting.payload?.voteTimeoutMs, voting.payload?.remainingMs]));
      const target = g.players[0].pid;
      g.players[0].sock.emit('submitVote', g.players[1].pid);
      g.players[1].sock.emit('submitVote', target);
      g.players[2].sock.emit('submitVote', target);
      await waitUntil(() => room.status === 'reveal');
      await sleep(400);
      g.players[2].sock.disconnect();
      const ready = await comeBack(g, 2);
      check('rejoin ช่วงกดพร้อม: remainingMs เหลือจริง · readyTimeoutMs คงค่าเต็ม',
        ready.payload?.status === 'reveal' && isWhole(ready.payload.remainingMs, constants.READY_TIMEOUT_MS) && ready.payload.remainingMs <= constants.READY_TIMEOUT_MS - 300 && ready.payload.readyTimeoutMs === constants.READY_TIMEOUT_MS,
        JSON.stringify([ready.payload?.status, ready.payload?.remainingMs, ready.payload?.readyTimeoutMs]));
      for (const p of g.players) p.sock.disconnect();

      const w = await makeRoom('whoami', [await guest(), await guest(), await guest()]);
      const ws = race(w.players[2].sock, ['gameStarted', 'whoamiTurn', 'gameError'], 8000);
      w.players[0].sock.emit('startRound');
      await ws;
      await waitUntil(() => w.room.status === 'whoami_turn');
      await sleep(400);
      w.players[2].sock.disconnect();
      const turn = await comeBack(w, 2);
      check('rejoin ตา whoami: remainingMs เหลือจริง',
        turn.payload?.status === 'whoami_turn' && isWhole(turn.payload.remainingMs, constants.WHOAMI_TURN_TIMEOUT_MS) && turn.payload.remainingMs <= constants.WHOAMI_TURN_TIMEOUT_MS - 300,
        JSON.stringify([turn.payload?.status, turn.payload?.remainingMs]));
      // ช่วงกดพร้อมของ whoami: ตั้งสถานะ+ตัวจับเวลาจริงของ readyFlow แล้วประกอบ payload
      ctx.timers.clearRoundTimers(w.code);
      w.room.status = 'whoami_reveal';
      w.room.whoamiLastResult = {};
      readyFlow.scheduleReadyTimer(ctx, w.code);
      const whoReady = rejoinPayload(w.room, w.players[0].pid, ctx.timers);
      check('ช่วงกดพร้อมของ whoami: มี remainingMs', isWhole(whoReady.remainingMs, constants.READY_TIMEOUT_MS) && whoReady.remainingMs > 0, String(whoReady.remainingMs));
      ctx.timers.clearRoundTimers(w.code);
      check('ตัวจับเวลาถูกเคลียร์แล้ว: ไม่ส่ง remainingMs', !('remainingMs' in rejoinPayload(w.room, w.players[0].pid, ctx.timers)));
      for (const p of w.players) p.sock.disconnect();

      const t = new TimerRegistry();
      check('ไม่มีตัวจับเวลา → null', t.remainingMs(TIMER.CLUE, 'X') === null);
      t.schedule(TIMER.CLUE, 'X', 20, () => {});
      await sleep(80);
      check('ตัวจับเวลาครบแล้ว → null (ไม่ค้างค่าเก่า)', t.remainingMs(TIMER.CLUE, 'X') === null);
    }
  } finally {
    for (const s of socks) s.disconnect();
    for (const code of [...rooms.rooms.keys()]) ctx.timers.clearRoundTimers(code);
    for (const key of [...ctx.timers.timers.keys()]) clearTimeout(ctx.timers.timers.get(key));
    io.close();
    await new Promise((r) => server.close(() => r()));
    await sleep(200);
    await closePool();
  }
}

main()
  .catch((err) => check('เทสต์จบโดยไม่มี error', false, err && err.stack))
  .finally(async () => {
    try {
      if (created) await adminQuery(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`);
      if (backupDir) fs.rmSync(backupDir, { recursive: true, force: true });
    } catch (err) {
      console.log('  (ลบฐานชั่วคราวไม่สำเร็จ: ' + err.message + ')');
    }
    finished = true;
    console.log(`\nรวม: ${pass} ผ่าน · ${fail} ไม่ผ่าน`);
    process.exit(fail ? 1 : 0);
  });

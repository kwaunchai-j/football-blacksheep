// review.md #121 · #122 · #124 (รอบ 4)
//   #121  socket เก่าที่หลุด (ไม่ตอบ ping จริง) หลังผู้เล่นกลับเข้าห้องด้วย socket ใหม่แล้ว ต้องไม่แตะที่นั่ง/หัวห้อง/ตัวจับเวลา
//   #122  socket เดียวสร้าง/เข้าหลายห้องแล้วหลุด ต้องไม่เหลือห้องผี (ย้ายที่นั่ง · เข้าห้องไม่สำเร็จที่นั่งเดิมต้องไม่หาย)
//   #124  อักขระ NUL ในคำใบ้ → รายงานคนนั้นต้องยังส่งได้ และฐานไม่เก็บ NUL
//
// ใช้ **ฐานชั่วคราว** fbs_migtest_* (role ต้องมี CREATEDB · ตั้ง MIGTEST_ADMIN_URL) · server อยู่ใน process เดียวกับเทสต์ ·
// ย่อ ping (200+200 ms) และ grace (1.2 วิ) เพื่อให้ "socket ไม่ตอบ ping" เกิดจริงในเวลาสั้น — ไม่ใช้การสั่งตัดจากฝั่งเรา
process.env.RELEASE_MODE = process.env.RELEASE_MODE || 'full';
process.env.REPORT_LIMIT_PER_REPORTER = '3';
process.env.JWT_SECRET = 'changeme'.repeat(5); // test-only placeholder (>=32 chars)
process.env.TRUST_PROXY = '1'; // ให้แต่ละ socket มี IP ของตัวเองผ่าน x-forwarded-for — เพดาน createRoom 10/นาที/IP ไม่ปนข้ามเคส

const { spawnSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { Client } = require('pg');
const { io: ioClient } = require('socket.io-client');

const ROOT = path.join(__dirname, '..');
const GRACE_MS = 1200;
// ต้องตั้งก่อน require ชั้น realtime — roomFlow อ่านค่านี้ตอนโหลดโมดูล
require(ROOT + '/server/src/game/constants').RECONNECT_GRACE_MS = GRACE_MS;
const { env } = require(ROOT + '/server/src/config/env');
const { migrate, isProductionTarget } = require(ROOT + '/server/src/db/migrate');

let pass = 0;
let fail = 0;
const check = (name, ok, extra = '') => {
  if (ok) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' :: ' + extra : '')); }
};
const section = (t) => console.log(`\n[${t}]`);
const rid = crypto.randomBytes(4).toString('hex');
const DB = `fbs_migtest_${rid}_stale`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let created = false;
let backupDir = null;
let seq = 0;
let ipSeq = 0;
const nextIp = () => `10.88.${Math.floor(++ipSeq / 250)}.${(ipSeq % 250) + 1}`;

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
function race(sock, events, timeoutMs = 4000) {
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
async function waitUntil(fn, ms = 6000, step = 50) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await fn()) return true; await sleep(step); }
  return Boolean(await fn());
}
// socket ฝั่ง client หยุดอ่านข้อมูลขาเข้า → ไม่ได้ยิน ping ของ server จึงไม่ตอบ pong (แบบสลับ Wi-Fi → 4G ที่ client เงียบไปเฉย ๆ) — server ต้องตัดเองตาม ping timeout
function stall(sock) {
  const raw = sock.io.engine.transport.ws?._socket;
  if (!raw) throw new Error('ไม่พบ socket ระดับล่างของ client — ไม่สามารถจำลองการไม่ตอบ ping');
  raw.pause();
}

async function main() {
  console.log('review.md #121 · #122 · #124 — socket เก่าหลุดทีหลัง · socket เดียวหลายห้อง · NUL');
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
  backupDir = fs.mkdtempSync(path.join(os.tmpdir(), `fbs-stale-${rid}-`));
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
  const { releaseMode } = require(ROOT + '/server/src/config/features');
  console.log(`  โหมดที่ทดสอบ: ${releaseMode}`);

  const server = http.createServer(createApp());
  const realtime = createRealtimeServer(server);
  const { io, ctx } = realtime;
  io.engine.opts.pingInterval = 200; // ตัด socket ที่เงียบภายใน ~400–600 ms (ปกติ 25+20 วินาที)
  io.engine.opts.pingTimeout = 200;
  const rooms = ctx.rooms;
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const socks = [];
  try {
    const guest = async (tag) => {
      const r = await query("INSERT INTO users (account_kind, guest_device_hash, public_name) VALUES ('guest', $1, 'guest' || nextval('guest_name_seq')) RETURNING id", [`hash-sd-${tag}-${++seq}-${rid}`]);
      return authService.resolveUserFromClaims({ sub: String(r.rows[0].id), tv: 0 });
    };
    const sockOf = async (u) => { const s = await connect(port, signAuthToken(u)); socks.push(s); return s; };
    const serverSide = (sock) => io.sockets.sockets.get(sock.id);
    const pidOf = (tag) => `sd-${tag}-${crypto.randomBytes(3).toString('hex')}`;
    const rejoin = async (sock, code, pid, token) => { const p = race(sock, ['rejoined', 'rejoinFailed', 'gameError']); sock.emit('rejoinRoom', { code, pid, rejoinToken: token }); return p; };
    // ห้อง 3 คน (host + 2) · คืนผู้เล่นแต่ละคนพร้อมผู้ใช้/pid/token/ตัวเฝ้าดูเหตุการณ์ playerDisconnected
    const makeRoom = async (tag, { start = false } = {}) => {
      const users = [await guest(`${tag}0`), await guest(`${tag}1`), await guest(`${tag}2`)];
      const players = [];
      for (let i = 0; i < 3; i += 1) {
        const sock = await sockOf(users[i]);
        const p = { user: users[i], sock, pid: pidOf(`${tag}${i}`), token: null, left: [] };
        sock.on('playerDisconnected', (x) => p.left.push(x));
        players.push(p);
      }
      const made = race(players[0].sock, ['roomCreated', 'gameError']);
      players[0].sock.emit('createRoom', { pid: players[0].pid, mode: 'blacksheep', clueRounds: 1 });
      const c = await made;
      players[0].token = c.payload?.rejoinToken;
      const code = c.payload?.code;
      for (let i = 1; i < 3; i += 1) {
        const j = race(players[i].sock, ['roomJoined', 'gameError']);
        players[i].sock.emit('joinRoom', { code, pid: players[i].pid });
        players[i].token = (await j).payload?.rejoinToken;
      }
      if (start) {
        const st = race(players[2].sock, ['gameStarted', 'gameError'], 6000);
        players[0].sock.emit('startRound');
        check(`fixture(${tag}): เริ่มเกมได้`, (await st).event === 'gameStarted');
      }
      return { code, players, room: rooms.getRoom(code) };
    };
    const graceKey = (code, pid) => `disconnect:${code}:${pid}`;

    // ── 1) #121 ──
    const cases = [
      { tag: 'lobby-host', idx: 0, start: false },
      { tag: 'lobby-member', idx: 1, start: false },
      { tag: 'play-host', idx: 0, start: true },
      { tag: 'play-member', idx: 2, start: true },
    ];
    for (const c of cases) {
      section(`1. #121 ${c.start ? 'ระหว่างเล่น' : 'ห้องรอ'} · ${c.idx === 0 ? 'หัวห้อง' : 'ลูกห้อง'} — socket เก่าไม่ตอบ ping แล้วกลับเข้าด้วย socket ใหม่`);
      const g = await makeRoom(c.tag, { start: c.start });
      const victim = g.players[c.idx];
      const observer = g.players[c.idx === 1 ? 2 : 1];
      const hostBefore = g.room.hostId;
      const statusBefore = g.room.status;
      const oldId = victim.sock.id;
      stall(victim.sock);
      const fresh = await sockOf(victim.user);
      const rj = await rejoin(fresh, g.code, victim.pid, victim.token);
      check('socket ใหม่ rejoin ได้ (ขณะ socket เก่ายังไม่ถูกตัด)', rj.event === 'rejoined', JSON.stringify(rj));
      const gone = await waitUntil(() => !serverSide({ id: oldId }), 5000);
      check('fixture: server ตัด socket เก่าเองตาม ping timeout (ไม่ใช่เราสั่งปิด)', gone);
      await sleep(GRACE_MS + 800); // เลยหน้าต่าง grace ที่ socket เก่า (ถ้าทำผิด) จะตั้งไว้
      const room = rooms.getRoom(g.code);
      check('ห้องยังอยู่ · ผู้เล่นครบ 3 · ผู้เล่นคนนั้นยังนั่งอยู่', Boolean(room) && room.playerCount() === 3 && room.players.has(victim.pid), String(room?.playerCount()));
      check('ที่นั่งยังผูกกับ socket ใหม่ (ไม่ถูกลบการผูก)', room?.connections.get(victim.pid) === fresh.id, String(room?.connections.get(victim.pid)));
      check('ไม่มีตัวจับเวลา grace ค้างของที่นั่งนี้', !ctx.timers.timers.has(graceKey(g.code, victim.pid)));
      check('คนอื่นไม่เห็นว่ามีใครหลุด (ไม่มี playerDisconnected)', observer.left.length === 0, JSON.stringify(observer.left));
      check('หัวห้องและสถานะห้องไม่เปลี่ยน', room?.hostId === hostBefore && room?.status === statusBefore, `${room?.hostId} ${room?.status}`);
      check('socket ใหม่ผูกห้องฝั่ง server ถูกต้อง', serverSide(fresh)?.data.roomCode === g.code && serverSide(fresh)?.data.pid === victim.pid);
      if (!c.start && c.idx === 0) {
        const st = race(fresh, ['gameStarted', 'gameError'], 6000);
        fresh.emit('startRound');
        check('หัวห้องบน socket ใหม่ยังสั่งเริ่มเกมได้ (ไม่หมดสิทธิ์)', (await st).event === 'gameStarted');
      }
    }

    section('1a. #121 socket เก่า (ยังไม่หมดเวลา) สั่งย้ายห้องหลังที่นั่งถูก socket ใหม่รับช่วงไปแล้ว — ห้ามเอาที่นั่งของ socket ใหม่ออก');
    {
      const g = await makeRoom('takeover');
      const other = await makeRoom('takeover-y');
      const victim = g.players[1];
      stall(victim.sock); // เงียบฝั่งรับ แต่ยังส่งได้ — เหมือนเครื่องที่ยังไม่รู้ตัวว่าเน็ตเปลี่ยน
      const fresh = await sockOf(victim.user);
      const rj = await rejoin(fresh, g.code, victim.pid, victim.token);
      check('fixture: socket ใหม่รับช่วงที่นั่งแล้ว', rj.event === 'rejoined' && rooms.getRoom(g.code).connections.get(victim.pid) === fresh.id);
      const mv = race(victim.sock, ['roomJoined', 'gameError'], 1500);
      victim.sock.emit('joinRoom', { code: other.code, pid: pidOf('takeover-mv') });
      await mv;
      const room = rooms.getRoom(g.code);
      check('socket เก่าย้ายห้อง → ที่นั่งเดิมที่ socket ใหม่ถืออยู่ไม่ถูกเอาออก', Boolean(room) && room.players.has(victim.pid) && room.connections.get(victim.pid) === fresh.id, String(room?.connections.get(victim.pid)));
      await waitUntil(() => !serverSide({ id: victim.sock.id }), 3000);
    }

    section('1a2. #121 ตัวจับเวลา grace ที่หลงเหลือ ต้องไม่ตัดผู้เล่นที่ต่ออยู่');
    {
      const g = await makeRoom('stale-timer');
      const p = g.players[2];
      require(ROOT + '/server/src/realtime/flows/roomFlow').scheduleDisconnectTimer(ctx, g.code, p.pid); // จำลองตัวจับเวลาของการหลุดครั้งก่อนที่ไม่ถูกยกเลิก
      await sleep(GRACE_MS + 600);
      const room = rooms.getRoom(g.code);
      check('ที่นั่งที่มี socket ต่ออยู่ ไม่ถูกตัดโดยตัวจับเวลา grace ที่หลงเหลือ', Boolean(room) && room.players.has(p.pid) && room.playerCount() === 3);
    }

    section('1b. #121 หลุดจริง (ไม่กลับเข้า) ยังถูกเอาออกตาม grace เดิม — รวมหัวห้องส่งต่อ');
    {
      const g = await makeRoom('real-host');
      const host = g.players[0];
      const observer = g.players[1];
      stall(host.sock);
      const seen = await waitUntil(() => observer.left.length > 0, 5000);
      check('คนอื่นเห็นว่าหัวห้องหลุด (playerDisconnected) หลัง ping timeout', seen, JSON.stringify(observer.left));
      check('ตั้งตัวจับเวลา grace ให้ที่นั่งนั้น', ctx.timers.timers.has(graceKey(g.code, host.pid)));
      const removed = await waitUntil(() => !rooms.getRoom(g.code)?.players.has(host.pid), GRACE_MS + 3000);
      const room = rooms.getRoom(g.code);
      check('หมด grace → ถูกเอาออกจากห้อง · ห้องเหลือ 2 คน', removed && room?.playerCount() === 2, String(room?.playerCount()));
      check('หัวห้องส่งต่อให้คนที่ยังอยู่', room && room.hostId !== host.pid && room.players.has(room.hostId), String(room?.hostId));
      host.sock.close();
    }

    section('1c. #121 ปิด socket เก่าแบบปกติหลัง rejoin / หลุดก่อน rejoin (negative control)');
    {
      const g = await makeRoom('close-after');
      const victim = g.players[1];
      const fresh = await sockOf(victim.user);
      const rj = await rejoin(fresh, g.code, victim.pid, victim.token);
      check('fixture: rejoin ด้วย socket ใหม่ขณะ socket เก่ายังต่ออยู่ → rejoined', rj.event === 'rejoined');
      victim.sock.close();
      await sleep(GRACE_MS + 800);
      const room = rooms.getRoom(g.code);
      check('ปิด socket เก่าแบบปกติหลัง rejoin → ที่นั่งยังอยู่และผูกกับ socket ใหม่', room?.players.has(victim.pid) && room.connections.get(victim.pid) === fresh.id && g.players[2].left.length === 0);

      const h = await makeRoom('close-before');
      const v2 = h.players[2];
      v2.sock.close();
      await waitUntil(() => h.players[1].left.length > 0, 3000);
      check('fixture: หลุดจริงก่อน → ตั้ง grace แล้ว', ctx.timers.timers.has(graceKey(h.code, v2.pid)));
      const f2 = await sockOf(v2.user);
      const rj2 = await rejoin(f2, h.code, v2.pid, v2.token);
      await sleep(GRACE_MS + 800);
      const room2 = rooms.getRoom(h.code);
      check('หลุดก่อนแล้วกลับเข้าทันเวลา → ยกเลิก grace · ที่นั่งอยู่ (พฤติกรรมเดิมไม่เสีย)', rj2.event === 'rejoined' && room2?.players.has(v2.pid) && room2.connections.get(v2.pid) === f2.id && !ctx.timers.timers.has(graceKey(h.code, v2.pid)));
    }

    // ── 2) #122 ──
    section('2. #122 socket เดียวสร้าง/เข้าหลายห้อง');
    {
      const baseline = rooms.rooms.size;
      const u = await guest('multi');
      const s = await sockOf(u);
      const pid = pidOf('multi');
      const codes = [];
      for (let i = 0; i < 4; i += 1) {
        const made = race(s, ['roomCreated', 'gameError']);
        s.emit('createRoom', { pid, mode: 'blacksheep', clueRounds: 1 }); // pid เดิมทุกครั้ง (แอปใช้ pid คงที่)
        const r = await made;
        codes.push(r.payload?.code);
      }
      check('สร้างห้องซ้ำ 4 ครั้งจาก socket เดียว → ได้ห้องทุกครั้ง', codes.every(Boolean) && new Set(codes).size === 4, JSON.stringify(codes));
      check('ห้องเก่าถูกเอาที่นั่งออกให้เอง — เหลือห้องเดียวที่ socket นี้นั่งอยู่', rooms.rooms.size === baseline + 1 && rooms.getRoom(codes[3])?.players.has(pid) && !codes.slice(0, 3).some((c) => rooms.getRoom(c)), `size ${rooms.rooms.size - baseline}`);
      s.close();
      const clean = await waitUntil(() => rooms.rooms.size === baseline, GRACE_MS + 3000);
      check('socket หลุด → หมด grace แล้วไม่เหลือห้องผี', clean, `เหลือ ${rooms.rooms.size - baseline} ห้อง`);
    }
    {
      const a = await guest('mv-a');
      const b = await guest('mv-b');
      const sa = await sockOf(a);
      const sb = await sockOf(b);
      const pidA = pidOf('mv-a');
      const pidB = pidOf('mv-b');
      const madeA = race(sa, ['roomCreated']);
      sa.emit('createRoom', { pid: pidA, mode: 'blacksheep', clueRounds: 1 });
      const roomA = (await madeA).payload.code;
      const madeB = race(sb, ['roomCreated']);
      sb.emit('createRoom', { pid: pidB, mode: 'blacksheep', clueRounds: 1 });
      const roomB = (await madeB).payload.code;
      // เข้าห้องไม่สำเร็จ (รหัสผิด) → ที่นั่งเดิมต้องไม่หาย
      const bad = race(sa, ['roomJoined', 'gameError']);
      sa.emit('joinRoom', { code: 'ZZZZZZ', pid: pidA });
      const badRes = await bad;
      check('เข้าห้องที่ไม่มี → gameError และที่นั่งเดิมไม่หาย', badRes.event === 'gameError' && rooms.getRoom(roomA)?.players.has(pidA) && serverSide(sa)?.data.roomCode === roomA, JSON.stringify(badRes));
      // เข้าห้อง B สำเร็จ → ย้ายที่นั่ง (ห้อง A ว่างจึงถูกลบ)
      const ok = race(sa, ['roomJoined', 'gameError']);
      sa.emit('joinRoom', { code: roomB, pid: pidA });
      const okRes = await ok;
      check('เข้าห้อง B สำเร็จ → ย้ายที่นั่งไปห้อง B · ห้อง A (ว่าง) ถูกลบ', okRes.event === 'roomJoined' && rooms.getRoom(roomB)?.players.has(pidA) && !rooms.getRoom(roomA) && serverSide(sa)?.data.roomCode === roomB, JSON.stringify(okRes));
      // rejoin กลับห้องเดิมที่มี socket อื่นถืออยู่: ห้อง B (host = sb) — ให้ sa rejoin ห้อง B ที่นั่ง pidA ซ้ำกับตัวเอง = ไม่ย้ายอะไร
      const same = await rejoin(sa, roomB, pidA, okRes.payload?.rejoinToken);
      check('rejoin ที่นั่งเดิมของ socket เดียวกัน → ไม่เอาตัวเองออก', same.event === 'rejoined' && rooms.getRoom(roomB)?.players.has(pidA));
      sa.close(); sb.close();
      const clean = await waitUntil(() => !rooms.getRoom(roomB), GRACE_MS + 3000);
      check('ทุกคนหลุด → ห้อง B ถูกเก็บหลัง grace', clean);
    }

    // ── 3) #124 ──
    section('3. #124 อักขระ NUL ในคำใบ้ — รายงานผู้เล่นได้ · ฐานไม่เก็บ NUL');
    {
      const g = await makeRoom('nul', { start: true });
      const room = rooms.getRoom(g.code);
      const turnPid = room.turnOrder[room.currentTurnIndex];
      const writer = g.players.find((p) => p.pid === turnPid);
      const reporter = g.players.find((p) => p.pid !== turnPid);
      const shown = race(reporter.sock, ['clueSubmitted', 'gameError'], 3000);
      writer.sock.emit('submitClue', 'ab\u0000cd');
      await shown;
      await sleep(150);
      const clues = rooms.getRoom(g.code).clues;
      check('คำใบ้ที่มี NUL ถูกรับ · ข้อความที่แสดงไม่มี NUL', clues.length >= 1 && clues[0].clue === 'abcd', JSON.stringify(clues[0]));
      const raw = rooms.getRoom(g.code).rawCluesOf(writer.pid);
      check('ค่าดิบที่เก็บไว้สำหรับรายงานไม่มี NUL', raw.length === 1 && raw[0] === 'abcd', JSON.stringify(raw));
      const rep = race(reporter.sock, ['playerReported', 'gameError']);
      reporter.sock.emit('reportPlayer', { reportedId: writer.pid });
      const repRes = await rep;
      check('รายงานผู้เล่นที่พิมพ์ NUL ได้ (เดิม "ส่งรายงานไม่สำเร็จ")', repRes.event === 'playerReported', JSON.stringify(repRes));
      const row = (await query('SELECT context_text FROM player_reports WHERE room_code = $1', [g.code])).rows[0];
      check('ฐานเก็บบริบทที่ตัด NUL แล้ว', row?.context_text === 'abcd', JSON.stringify(row));
      // ตาถัดไปส่งคำใบ้ที่เหลือแต่อักขระควบคุม → ปฏิเสธเหมือนว่าง
      const nextPid = rooms.getRoom(g.code).turnOrder[rooms.getRoom(g.code).currentTurnIndex];
      const next = g.players.find((p) => p.pid === nextPid);
      const onlyNul = race(next.sock, ['gameError', 'clueSubmitted'], 1500);
      next.sock.emit('submitClue', '\u0000\u0001');
      const r2 = await onlyNul;
      check('คำใบ้ที่เหลือแต่อักขระควบคุม → ปฏิเสธเหมือนว่าง (กรุณาพิมพ์คำใบ้)', r2.event === 'gameError' && /พิมพ์คำใบ้/.test(r2.payload?.message || ''), JSON.stringify(r2));
    }
  } finally {
    for (const s of socks) { try { s.close(); } catch { /* ปิดแล้ว */ } }
    await new Promise((r) => io.close(r));
    await closePool();
  }
}

// ถ้า process จบโดยไม่ผ่านบรรทัดสรุป = รันไม่ครบ = ไม่ผ่าน (review.md #123)
let finished = false;
process.on('exit', () => {
  if (finished) return;
  console.log('  FAIL เทสต์จบก่อนถึงบรรทัดสรุป — รันไม่ครบ');
  process.exitCode = 1;
});

main()
  .catch((e) => { fail++; console.error('ล้มระหว่างเทสต์:', e); })
  .finally(async () => {
    if (created) {
      try { await adminQuery(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`); } catch (e) { console.log(`  (ลบฐานชั่วคราว ${DB} ไม่สำเร็จ: ${e.message})`); }
    }
    if (backupDir) fs.rmSync(backupDir, { recursive: true, force: true });
    console.log(`\nรวม: ${pass} ผ่าน / ${fail} ไม่ผ่าน`);
    finished = true;
    process.exit(fail === 0 ? 0 : 1);
  });

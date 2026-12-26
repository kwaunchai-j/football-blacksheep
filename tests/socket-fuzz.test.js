// review.md #117 · #116 — ข้อความ socket รูปแบบแปลก ๆ ต้องไม่ทำให้ server ทั้ง process ดับ · socket ที่ตายกลางทางต้องไม่กลายเป็นผู้เล่นผี
//
// ใช้ server ตัวจริงใน process ลูก (tests/lib/fuzz-server.js — ไม่มี uncaughtException/unhandledRejection ดักเพิ่ม) กับ **ฐานชั่วคราว** fbs_migtest_*
// (role ต้องมี CREATEDB — ตั้ง MIGTEST_ADMIN_URL) · ยิงทุก event ใน CLIENT_EVENTS (วนจากไฟล์ events.js — event ที่เพิ่มทีหลังถูกครอบเอง)
// + ชื่อ event ที่ client ไม่ควรส่งได้ (disconnect · error · newListener · ชื่อที่ไม่ใช่สตริง) ด้วยตัวอย่างข้อมูลที่ผิดรูป:
// null · ไม่มี argument · สตริง/เลข/array/object · object ที่ toString/valueOf เป็นเลข · ซ้อนลึก · ยาวมาก · binary · ack แทน payload · หลาย argument
// ยิงทั้งตอนยังไม่อยู่ในห้อง และตอนนั่งอยู่ในห้องที่เกมกำลังเล่น (แกะดำ · ทายคำถาม · ใครคือใคร) แล้วตรวจว่า process ลูกยังอยู่ · ตอบ /api/health ได้
// ส่วน #116: ทำให้เกิดแน่นอนด้วยการหน่วงการตรวจ token ซ้ำ (userReady) แล้วตัด socket — ที่นั่ง/ห้องต้องไม่ผูกกับ socket ที่ตายแล้ว
process.env.RELEASE_MODE = process.env.RELEASE_MODE || 'full';
process.env.JWT_SECRET = 'changeme'.repeat(5); // test-only placeholder (>=32 chars)

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn, spawnSync } = require('child_process');
const { Client } = require('pg');
const { io: ioClient } = require('socket.io-client');

const ROOT = path.join(__dirname, '..');
const { env } = require(ROOT + '/server/src/config/env');
const { migrate, isProductionTarget } = require(ROOT + '/server/src/db/migrate');
const { CLIENT_EVENTS } = require(ROOT + '/server/src/realtime/events');

let pass = 0;
let fail = 0;
const check = (name, ok, extra = '') => {
  if (ok) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' :: ' + extra : '')); }
};
const section = (t) => console.log(`\n[${t}]`);
const rid = crypto.randomBytes(4).toString('hex');
const DB = `fbs_migtest_${rid}_fuzz`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let created = false;
let backupDir = null;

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

// ── ตัวอย่างข้อมูลผิดรูป (ส่งได้เฉพาะแบบที่ JSON/binary ของ socket.io ส่งข้ามสายได้) ──
const bomb = { toString: 1, valueOf: 1 };
// ซ้อนลึก n ชั้นเป็นสายเดียว (ไม่แตกกิ่ง — ไม่งั้นขยายเป็น 7^n ตอนแปลงเป็น JSON) แล้วเอาไปใส่ทุกฟิลด์ที่ handler อ่านที่ชั้นบนสุด
const deep = (n) => { let chain = { a: 'x' }; for (let i = 0; i < n; i += 1) chain = { a: chain }; return { a: chain, targetId: chain, question: chain, pid: chain, code: chain, rejoinToken: chain, reportedId: chain }; };
const protoKey = JSON.parse('{"__proto__":{"pid":"p","code":"ABCDEF","rejoinToken":"t"},"constructor":{"prototype":{"x":1}}}');
const ARGS = [
  [], [null], [null, null, null], [''], ['x'], ['__proto__'], ['constructor'], ['\u0000'], [0], [-1], [1.5], [true], [[]], [[null]], [['a', 'b']], [{}], [bomb], [{ toString: {}, valueOf: {} }],
  [{ code: bomb, pid: bomb, rejoinToken: bomb }], [{ code: ['A'], pid: ['p'], rejoinToken: ['t'] }], [{ code: 'ABCDEF', pid: { ...bomb }, rejoinToken: 't' }], [{ code: 'ABCDEF', pid: 'p', rejoinToken: 5 }],
  [{ pid: 'p', mode: bomb, clueRounds: bomb, difficulty: bomb }], [{ pid: 'p', queue: bomb }], [{ pid: bomb, queue: ['standard'] }], [{ reportedId: bomb }], [{ targetId: bomb, question: bomb }], [{ targetId: ['x'], question: { a: 1 } }],
  [protoKey], [deep(40)], ['a'.repeat(100000)], [{ pid: 'a'.repeat(5000), code: 'b'.repeat(5000), rejoinToken: 'c'.repeat(5000) }], [Buffer.from('abc')], [{ pid: Buffer.from('x'), code: Buffer.from('y') }], [{ length: 3 }], [bomb, bomb], ['ack'],
];
// ชื่อ event ที่ client ปกติส่งไม่ได้ (ต้องยิงด้วย packet ดิบ): ชื่อสงวนของ socket.io/EventEmitter และชื่อที่ไม่ใช่สตริง
const ODD_EVENTS = ['disconnect', 'disconnecting', 'connect', 'connect_error', 'error', 'newListener', 'removeListener', '__proto__', 'constructor', 'toString', '', 'a'.repeat(5000), 123, null, bomb, ['rejoinRoom'], { 0: 'rejoinRoom' }];
const CORE_ARGS = [[], [null], ['x'], [123], [[1, 2]], [bomb], [{ code: bomb, pid: bomb, rejoinToken: bomb, targetId: bomb, question: bomb, reportedId: bomb, queue: bomb, mode: bomb }], [deep(30)], [Buffer.from('abc')]];

let ipSeq = 0;
const nextIp = () => `10.77.${Math.floor(++ipSeq / 250)}.${(ipSeq % 250) + 1}`;
const RULE_LIMITS = { createRoom: 8, joinRoom: 50, rejoinRoom: 50, leaveRoom: 50, reportPlayer: 8, joinQueue: 15, leaveQueue: 15 };

async function main() {
  console.log('review.md #117 · #116 — socket ผิดรูปต้องไม่ล้ม process · socket ตายกลางทางต้องไม่เป็นผู้เล่นผี');
  if (isProductionTarget({ nodeEnv: 'development', databaseUrl: adminUrl().toString() })) {
    check('ฐานที่ใช้สร้างฐานชั่วคราวเป็นเครื่องตัวเองเท่านั้น', false, 'MIGTEST_ADMIN_URL / DATABASE_URL ต้องชี้ localhost');
    return;
  }
  try { await adminQuery(`CREATE DATABASE ${DB}`); created = true; } catch (err) {
    check('สร้างฐานชั่วคราวได้ (role ต้องมี CREATEDB)', false, `${err.message} — ตั้ง MIGTEST_ADMIN_URL`);
    return;
  }
  backupDir = fs.mkdtempSync(path.join(os.tmpdir(), `fbs-fuzz-${rid}-`));
  const quiet = { info() {}, warn() {}, error() {} };
  const migrated = await migrate({ connectionString: tempUrl(), nodeEnv: 'development', log: quiet, backupDir });
  check('migrate ฐานชั่วคราวผ่าน', migrated.exitCode === 0, JSON.stringify([migrated.exitCode, migrated.problems]));
  if (migrated.exitCode !== 0) return;
  const childEnv = { ...process.env, DATABASE_URL: tempUrl(), TRUST_PROXY: '1', GAME_MODE_WHOAMI: 'on', NODE_ENV: 'development' };
  const seed = spawnSync(process.execPath, [path.join(ROOT, 'server', 'scripts', 'db-seed.js')], { env: childEnv, encoding: 'utf8', cwd: ROOT, timeout: 120000 });
  check('seed คลังคำ/คำถามลงฐานชั่วคราว', seed.status === 0, `${seed.stdout}${seed.stderr}`.slice(-200));

  env.databaseUrl = tempUrl();
  const { query, closePool } = require(ROOT + '/server/src/db/pool');
  const dbName = (await query('SELECT current_database() AS d')).rows[0].d;
  check('fixture: pool ชี้ฐานชั่วคราว ไม่ใช่ฐาน dev', dbName === DB, dbName);
  if (dbName !== DB) { await closePool(); return; }
  const authService = require(ROOT + '/server/src/auth/authService');
  const { signAuthToken } = require(ROOT + '/server/src/auth/tokens');
  const { releaseMode } = require(ROOT + '/server/src/config/features');
  console.log(`  โหมดที่ทดสอบ: ${releaseMode}`);

  let guestSeq = 0;
  const guest = async (tag) => {
    const r = await query("INSERT INTO users (account_kind, guest_device_hash, public_name) VALUES ('guest', $1, 'guest' || nextval('guest_name_seq')) RETURNING id", [`hash-fz-${tag}-${++guestSeq}-${rid}`]);
    return authService.resolveUserFromClaims({ sub: String(r.rows[0].id), tv: 0 });
  };
  const tokenOf = (u) => signAuthToken(u);

  // ── process ลูก ──
  let child = null;
  let port = 0;
  let childLog = '';
  // review.md #123: process ลูกที่บูตไม่ขึ้น/ดับก่อนพร้อม ต้องทำให้เทสต์ล้ม (เดิมรอ READY อย่างเดียว → event loop ว่าง → exit 0 เงียบ ๆ แล้ว run.js นับว่าผ่าน)
  const startChild = () => new Promise((resolve, reject) => {
    childLog = '';
    child = spawn(process.execPath, [path.join(__dirname, 'lib', 'fuzz-server.js')], { env: childEnv, cwd: ROOT });
    child.exitInfo = null;
    let ready = false;
    const timer = setTimeout(() => reject(new Error('process ลูกไม่พร้อมใน 30 วินาที: ' + childLog.slice(-300))), 30000);
    child.on('exit', (code, signal) => {
      child.exitInfo = { code, signal };
      if (!ready) { clearTimeout(timer); reject(new Error(`process ลูกดับก่อนพร้อม (exit ${code}${signal ? ' ' + signal : ''}): ${childLog.slice(-300)}`)); }
    });
    const onData = (d) => {
      childLog += d.toString();
      const m = /READY (\d+)/.exec(childLog);
      if (m && !ready) { ready = true; clearTimeout(timer); port = Number(m[1]); resolve(); }
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', (d) => { childLog += d.toString(); });
    child.on('error', (e) => { clearTimeout(timer); reject(e); });
  });
  const alive = async () => {
    if (child.exitInfo) return false;
    try {
      const res = await fetch(`http://127.0.0.1:${port}/api/health`);
      return res.status === 200;
    } catch { return false; }
  };
  const crashes = [];
  const noteCrash = async (label) => {
    await sleep(150);
    if (await alive()) return false;
    const reason = (childLog.split('\n').filter((l) => /Error|error|Unhandled|TypeError/.test(l)).slice(0, 2).join(' | ') || childLog.slice(-160)).slice(0, 220);
    crashes.push(`${label} → ${reason}`);
    try { child.kill('SIGKILL'); } catch { /* ดับไปแล้ว */ }
    await startChild();
    return true;
  };
  const connect = (token, ip = nextIp()) => new Promise((resolve, reject) => {
    const s = ioClient(`http://127.0.0.1:${port}`, { transports: ['websocket'], reconnection: false, auth: { token }, extraHeaders: { 'x-forwarded-for': ip } });
    s.on('connect', () => resolve(s));
    s.on('connect_error', reject);
    setTimeout(() => reject(new Error('connect หมดเวลา 8 วินาที')), 8000);
  });
  const evOf = (e) => (typeof e === 'string' ? JSON.stringify(e.length > 40 ? `${e.slice(0, 40)}…` : e) : JSON.stringify(e)?.slice(0, 40));
  // ส่ง packet EVENT ดิบ (ข้ามด่านของ client ที่ห้ามส่งชื่อสงวน/ชื่อที่ไม่ใช่สตริง) · 'ack' = แนบ callback แทน payload
  const sendRaw = (s, ev, args) => {
    if (args.length === 1 && args[0] === 'ack') { s.emit(ev, () => {}); return; }
    s.packet({ type: 2, data: [ev, ...args] });
  };

  const only = process.env.FUZZ_ONLY || ''; // ตัวช่วยดีบั๊ก: FUZZ_ONLY=D รันเฉพาะหัวข้อ D (#116)
  if (only !== 'D') {
  await startChild();
  check('fixture: process ลูกเริ่มได้และตอบ /api/health', await alive(), childLog.slice(-200));

  // ── A) ยังไม่อยู่ในห้อง ──
  section('A. ยิงทุก event ด้วยข้อมูลผิดรูป ตอนยังไม่อยู่ในห้อง (socket ใหม่ต่อชุด — เลี่ยงเพดานความถี่)');
  const U = await guest('a');
  const clientEvents = Object.values(CLIENT_EVENTS);
  check('วนจาก CLIENT_EVENTS (events.js) — ทุกชื่อที่ประกาศถูกยิง', clientEvents.length >= 18, String(clientEvents.length));
  for (const ev of [...clientEvents, ...ODD_EVENTS]) {
    if (process.env.FUZZ_VERBOSE) console.error('  .. A', evOf(ev));
    const size = (typeof ev === 'string' && RULE_LIMITS[ev]) || 60;
    for (let i = 0; i < ARGS.length; i += size) {
      const s = await connect(tokenOf(U));
      for (const args of ARGS.slice(i, i + size)) { try { sendRaw(s, ev, args); } catch { /* client ส่งไม่ได้ = ไม่ถึง server */ } }
      await sleep(40);
      if (await noteCrash(`event ${evOf(ev)} (ยังไม่อยู่ในห้อง · ชุด ${i}-${i + size})`)) { s.close(); continue; }
      s.close();
    }
  }
  check('ไม่มี event ใดทำให้ process ดับ ตอนยังไม่อยู่ในห้อง', crashes.length === 0, crashes.join(' || '));

  // ── B) นั่งอยู่ในห้องที่เกมเล่นอยู่ ──
  async function setupGame(modeName) {
    const users = [await guest(`${modeName}-1`), await guest(`${modeName}-2`), await guest(`${modeName}-3`)];
    const socks = [];
    for (const u of users) socks.push(await connect(tokenOf(u)));
    const waitFor = (s, events, ms = 4000) => new Promise((resolve) => {
      const t = setTimeout(() => resolve({ event: '__timeout' }), ms);
      for (const e of events) s.once(e, (p) => { clearTimeout(t); resolve({ event: e, payload: p }); });
    });
    const created = waitFor(socks[0], ['roomCreated', 'gameError']);
    socks[0].emit('createRoom', { pid: `fz-${modeName}-0`, mode: modeName, clueRounds: 1 });
    const c = await created;
    if (c.event !== 'roomCreated') return null;
    const pids = [`fz-${modeName}-0`];
    for (let i = 1; i < 3; i += 1) {
      const j = waitFor(socks[i], ['roomJoined', 'gameError']);
      socks[i].emit('joinRoom', { code: c.payload.code, pid: `fz-${modeName}-${i}` });
      if ((await j).event !== 'roomJoined') return null;
      pids.push(`fz-${modeName}-${i}`);
    }
    const started = waitFor(socks[2], ['gameStarted', 'quizQuestion', 'whoamiRoundStarted', 'gameError'], 6000);
    socks[0].emit('startRound');
    const st = await started;
    return { socks, pids, code: c.payload.code, token: c.payload.rejoinToken, started: st.event };
  }
  for (const modeName of ['blacksheep', 'quiz', 'whoami']) {
    section(`B. ยิงทุก event ตอนนั่งอยู่ในห้องที่เกมกำลังเล่น (${modeName})`);
    let game = await setupGame(modeName);
    check(`fixture: เกม ${modeName} เริ่มได้ (${game?.started})`, Boolean(game) && game.started !== 'gameError' && game.started !== '__timeout', JSON.stringify(game && game.started));
    if (!game) continue;
    const others = [];
    const watcher = game.socks[1];
    watcher.on('playerDisconnected', (p) => others.push(p));
    // ชื่อสงวน 'disconnect' ที่ client ส่งเป็น packet EVENT ดิบ: socket.io-parser ปฏิเสธ packet แล้วตัดการเชื่อมต่อ "ของคนส่งเอง" เท่านั้น — ต้องไม่ทำให้คนอื่นหลุดตาม
    // (ชุดใหญ่ด้านล่างมี packet ผิดรูปที่ถูกตัดเหมือนกัน จึงแยกทดสอบเดี่ยว ๆ ตรงนี้) · ไม่มี middleware ของเราในเส้นทางนี้ — parser ทิ้งก่อนถึง
    sendRaw(game.socks[2], 'disconnect', []);
    await sleep(400);
    check(`ชื่อสงวน 'disconnect' ที่ client ส่งมาเอง: ถูกตัดแค่คนส่ง (ไม่เกิน 1 คนหลุด) · เพื่อนร่วมห้องยังต่ออยู่ (${modeName})`,
      others.length <= 1 && game.socks[0].connected && game.socks[1].connected, JSON.stringify(others));
    if (game.socks[2].disconnected) game = await setupGame(modeName);
    if (!game) continue;
    const before = crashes.length;
    const seatedEvents = [...clientEvents.filter((e) => e !== 'leaveRoom'), ...ODD_EVENTS];
    for (const ev of seatedEvents) {
      for (const sIdx of [0, 2]) {
        if (!game || game.socks[sIdx].disconnected) game = await setupGame(modeName);
        if (!game) break;
        for (const args of CORE_ARGS) { try { sendRaw(game.socks[sIdx], ev, args); } catch { /* ไม่ถึง server */ } }
      }
      await sleep(40);
      if (await noteCrash(`event ${evOf(ev)} (นั่งในห้อง ${modeName})`)) game = null;
    }
    check(`ไม่มี event ใดทำให้ process ดับ ตอนนั่งในห้อง ${modeName}`, crashes.length === before, crashes.slice(before).join(' || '));
    if (game) {
      const end = (s) => { try { s.close(); } catch { /* ปิดแล้ว */ } };
      game.socks.forEach(end);
    }
  }
  check('รวมทุกสถานะ: ไม่มี event ใดทำให้ process ดับ', crashes.length === 0, crashes.join(' || '));

  // ── C) handshake ──
  section('C. handshake auth ผิดรูป — ปฏิเสธ ไม่ล้ม process');
  const authCases = [null, 'str', 5, true, [], ['x'], {}, { token: null }, { token: 5 }, { token: bomb }, { token: ['a'] }, { token: 'x'.repeat(200000) }, { token: '' }, { token: deep(30) }, { token: Buffer.from('x') }];
  for (const a of authCases) {
    const s = ioClient(`http://127.0.0.1:${port}`, { transports: ['websocket'], reconnection: false, auth: a, extraHeaders: { 'x-forwarded-for': nextIp() } });
    await new Promise((resolve) => { s.on('connect_error', resolve); s.on('connect', resolve); setTimeout(resolve, 1500); });
    s.close();
  }
  check('auth ผิดรูป 15 แบบ → process ยังอยู่', !(await noteCrash('handshake auth ผิดรูป')), crashes.join(' || '));
  const okSock = await connect(tokenOf(U));
  check('negative control: socket ปกติต่อได้หลังชุดทดสอบทั้งหมด', okSock.connected === true);
  okSock.close();

  }
  // ── D) #116 ──
  section('D. #116 — socket ตายระหว่างรอการตรวจ token ซ้ำ ต้องไม่ผูกที่นั่ง/สร้างห้องผี (หน่วง userReady แน่นอน แล้วตัด)');
  await ghostChecks({ guest, tokenOf, query, closeChild: () => { try { child.kill('SIGKILL'); } catch { /* ดับแล้ว */ } } });

  try { child?.kill('SIGKILL'); } catch { /* ดับแล้ว */ }
  await closePool();
}

// #116 ต้องรันในกระบวนการเดียวกับ RoomManager เพื่อเห็นห้อง/ที่นั่ง — ใช้ server ในตัว + หน่วงการตรวจซ้ำด้วยการแทน authService.resolveUserFromClaims
async function ghostChecks({ guest, tokenOf }) {
  const authService = require(ROOT + '/server/src/auth/authService');
  const createApp = require(ROOT + '/server/src/app');
  const createRealtimeServer = require(ROOT + '/server/src/realtime');
  const { TIMER } = require(ROOT + '/server/src/realtime/timers');
  const server = http.createServer(createApp());
  const realtime = createRealtimeServer(server);
  const rooms = realtime.ctx.rooms;
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const real = authService.resolveUserFromClaims;
  let delayFor = null; // id ที่จะหน่วงการเรียกครั้งที่สอง (ครั้งแรก = handshake)
  // handshake ส่ง claims ที่ถอดจาก JWT (มี iat) · การตรวจซ้ำหลังเชื่อมต่อ (userReady) ส่ง { sub, tv } เปล่า ๆ — หน่วงเฉพาะอย่างหลัง
  authService.resolveUserFromClaims = async (claims) => {
    if (delayFor !== null && String(claims?.sub) === String(delayFor) && !('iat' in claims)) await sleep(400);
    return real(claims);
  };
  const open = (token) => new Promise((resolve, reject) => {
    const s = ioClient(`http://127.0.0.1:${port}`, { transports: ['websocket'], reconnection: false, auth: { token } });
    s.on('connect', () => resolve(s));
    s.on('connect_error', reject);
  });
  const waitFor = (s, events, ms = 3000) => new Promise((resolve) => {
    const t = setTimeout(() => resolve({ event: '__timeout' }), ms);
    for (const e of events) s.once(e, (p) => { clearTimeout(t); resolve({ event: e, payload: p }); });
  });
  const socks = [];
  try {
    const host = await guest('gh-host');
    const p2 = await guest('gh-p2');
    const victim = await guest('gh-v');
    const hs = await open(tokenOf(host)); socks.push(hs);
    const created = waitFor(hs, ['roomCreated', 'gameError']);
    hs.emit('createRoom', { pid: 'gh-host-pid', mode: 'blacksheep', clueRounds: 1 });
    const c = await created;
    const code = c.payload.code;
    const room = rooms.getRoom(code);
    const s2 = await open(tokenOf(p2)); socks.push(s2);
    const j2 = waitFor(s2, ['roomJoined', 'gameError']);
    s2.emit('joinRoom', { code, pid: 'gh-p2-pid' });
    const joined2 = await j2;
    const tokenP2 = joined2.payload.rejoinToken;
    check('fixture: ห้อง 2 คน (host + p2)', room && room.players.size === 2);

    // 1) rejoin: p2 หลุด (grace timer ตั้ง) → socket ใหม่ของ p2 ส่ง rejoinRoom ทันทีที่ต่อ แล้วถูกตัดก่อนตรวจ token ซ้ำจะเสร็จ
    s2.close();
    await sleep(300);
    const graceKey = `${TIMER.DISCONNECT}:${code}:gh-p2-pid`;
    check('fixture: p2 หลุด → ห้องตั้งตัวจับเวลาหลุด (grace) ไว้และไม่มี connection', realtime.ctx.timers.timers.has(graceKey) && !room.connections.has('gh-p2-pid'));
    delayFor = p2.id;
    const dying = await open(tokenOf(p2));
    const dyingGot = [];
    dying.onAny((e, p) => dyingGot.push([e, p && p.message]));
    dying.emit('rejoinRoom', { code, pid: 'gh-p2-pid', rejoinToken: tokenP2 });
    await sleep(60);
    if (process.env.FUZZ_VERBOSE) console.error('  .. dying got before close', JSON.stringify(dyingGot), 'connected', dying.connected);
    dying.close();
    await sleep(900);
    check('rejoin: socket ตายระหว่างรอ → ที่นั่งไม่ถูกผูกกับ socket ที่ตาย (ไม่มี connection)', !room.connections.has('gh-p2-pid'), String(room.connections.get('gh-p2-pid')));
    check('rejoin: ตัวจับเวลาหลุดของที่นั่งยังอยู่ (ไม่ถูกยกเลิก → ผู้เล่นผีถูกกวาดออกตามเวลา)', realtime.ctx.timers.timers.has(graceKey));
    delayFor = null;

    // 2) createRoom / joinRoom: socket ตายระหว่างรอ → ห้อง/ที่นั่งผีต้องไม่เกิด
    const roomsBefore = rooms.rooms.size;
    delayFor = victim.id;
    const dyingCreate = await open(tokenOf(victim));
    dyingCreate.emit('createRoom', { pid: 'gh-ghost-create', mode: 'blacksheep', clueRounds: 1 });
    await sleep(60);
    dyingCreate.close();
    await sleep(900);
    check('createRoom: socket ตายระหว่างรอ → ไม่เกิดห้องผี (จำนวนห้องไม่เพิ่ม)', rooms.rooms.size === roomsBefore, `${roomsBefore} → ${rooms.rooms.size}`);
    const dyingJoin = await open(tokenOf(victim));
    dyingJoin.emit('joinRoom', { code, pid: 'gh-ghost-join' });
    await sleep(60);
    dyingJoin.close();
    await sleep(900);
    check('joinRoom: socket ตายระหว่างรอ → ไม่มีที่นั่งผีในห้อง', room.players.size === 2 && !room.players.has('gh-ghost-join'), String(room.players.size));
    delayFor = null;

    // 2b) คิวจับคู่: socket ตายระหว่าง await หักเหรียญ (หลังเข้าคิวครบแล้ว) → ที่นั่งในห้องที่สร้างให้ต้องไม่ผูกกับ socket ที่ตาย และมีตัวจับเวลาหลุดตั้งไว้
    const matchmaking = require(ROOT + '/server/src/game/matchmaking');
    const realAfford = matchmaking.assertCanAfford;
    const realCharge = matchmaking.chargeEntry;
    matchmaking.assertCanAfford = async () => {}; // ตัดเรื่องยอดเหรียญของ guest ทดสอบออก — ที่ทดสอบคือจังหวะ socket ตาย ไม่ใช่การหักเงิน
    matchmaking.chargeEntry = async (_code, members) => { await sleep(500); return members.map((m) => ({ userId: m.userId, balance: 0 })); };
    try {
      const q = [await guest('gh-q1'), await guest('gh-q2'), await guest('gh-q3')];
      const qs = [];
      for (let i = 0; i < 3; i += 1) {
        const s = await open(tokenOf(q[i])); socks.push(s); qs.push(s);
        s.emit('joinQueue', { pid: `gh-q-${i}` });
        await sleep(80);
      }
      await sleep(150); // ครบ 3 คน → startMatchedGame เริ่ม แล้วค้างที่ chargeEntry
      qs[2].close();
      await sleep(1200);
      const matched = [...rooms.rooms.values()].find((r) => r.matchmade && r.players.has('gh-q-2'));
      const key = `${TIMER.DISCONNECT}:${matched?.code}:gh-q-2`;
      check('คิวจับคู่: ห้องถูกสร้างให้แม้มีคนตายระหว่างหักเหรียญ (fixture)', Boolean(matched));
      check('คิวจับคู่: ที่นั่งของคนที่ socket ตาย ไม่ผูกกับ socket ที่ตาย', matched && !matched.connections.has('gh-q-2'), String(matched?.connections.get('gh-q-2')));
      check('คิวจับคู่: ตั้งตัวจับเวลาหลุดให้ที่นั่งนั้น (ไม่ใช่ผู้เล่นผีถาวร)', matched && realtime.ctx.timers.timers.has(key));
      check('คิวจับคู่: ผู้เล่นที่ยังต่ออยู่ผูก connection ปกติ (negative control)', matched && matched.connections.has('gh-q-0') && matched.connections.has('gh-q-1'));
    } finally {
      matchmaking.assertCanAfford = realAfford;
      matchmaking.chargeEntry = realCharge;
    }

    // 3) negative control: ไม่ตัด → ทำงานปกติ (การหน่วงไม่ได้ทำให้ทุกอย่างพัง)
    delayFor = p2.id;
    const alive = await open(tokenOf(p2)); socks.push(alive);
    const rj = waitFor(alive, ['rejoined', 'rejoinFailed']);
    alive.emit('rejoinRoom', { code, pid: 'gh-p2-pid', rejoinToken: tokenP2 });
    const rjRes = await rj;
    delayFor = null;
    check('negative control: socket ที่ไม่ตายกลางทาง (แม้ถูกหน่วง) กลับเข้าที่นั่งได้ → rejoined · ผูก connection · ยกเลิกตัวจับเวลาหลุด',
      rjRes.event === 'rejoined' && room.connections.get('gh-p2-pid') === alive.id && !realtime.ctx.timers.timers.has(graceKey), JSON.stringify(rjRes).slice(0, 120));
  } finally {
    authService.resolveUserFromClaims = real;
    for (const s of socks) s.close();
    server.close();
    await sleep(200);
  }
}

// ถ้า process จบโดยไม่ผ่านบรรทัดสรุป (event loop ว่างกลางทาง ฯลฯ) = รันไม่ครบ = ไม่ผ่าน (review.md #123)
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

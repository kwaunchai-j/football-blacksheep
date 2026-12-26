// GA-13 (design.md) · security.md #64 — กลับเข้าห้อง (rejoinRoom) ต้องเป็นบัญชีเจ้าของที่นั่ง หรือบัญชีที่เจ้าของที่นั่ง (guest) ถูกรวมเข้า
//   S = U → ตามเดิม · S ถูกรวมเข้า U → ย้ายที่นั่งเป็น U (ชื่อในห้องคงเดิม · ตัวนับรายงานของห้องย้ายตาม) · นอกนั้น → rejoinFailed "ไม่สามารถกลับเข้าห้องได้"
//
// ใช้ **ฐานชั่วคราว** fbs_migtest_* ที่สร้าง/migrate/ลบเอง ไม่แตะฐาน dev (role ต้องมี CREATEDB — ตั้ง MIGTEST_ADMIN_URL) · รันทั้ง full และ beta
// (beta: ไม่มีเส้นรวมบัญชีผ่าน login แต่กฎของที่นั่งเหมือนกัน — เทสต์สั่งรวมด้วย guestUpgrade.mergeGuestIntoMember ตรง ๆ ทั้งสองโหมด)
//
//   [1] ทางปกติ: บัญชีเดียวกัน (guest และสมาชิก) กลับเข้าด้วย socket ใหม่ได้ · token ผิด/ห้องไม่มี ข้อความเดิม
//   [2] guest ถูกรวมเข้าสมาชิก → สมาชิกกลับเข้าที่นั่งเดิมได้ · ชื่อคงเดิม · ตัวนับรายงานย้ายตาม · กลับซ้ำได้
//   [3] ปฏิเสธ: บัญชีอื่นที่ไม่เกี่ยว · สมาชิกที่ guest ไม่ได้รวมเข้า · สมาชิกที่นั่งอยู่ที่อื่นในห้อง · ไม่มีอะไรเปลี่ยนในห้อง
process.env.RELEASE_MODE = process.env.RELEASE_MODE || 'full';
process.env.REPORT_LIMIT_PER_REPORTER = '2';
process.env.JWT_SECRET = 'changeme'.repeat(5); // test-only placeholder (>=32 chars)

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { Client } = require('pg');
const { io: ioClient } = require('socket.io-client');

const ROOT = path.join(__dirname, '..');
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
const DB = `fbs_migtest_${rid}_rejoin`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const DENIED = 'ไม่สามารถกลับเข้าห้องได้';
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
function connect(port, token) {
  return new Promise((resolve, reject) => {
    const s = ioClient(`http://127.0.0.1:${port}`, { transports: ['websocket'], reconnection: false, auth: { token } });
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

async function main() {
  console.log('GA-13 — กลับเข้าห้อง: เจ้าของที่นั่งหรือบัญชีที่รวมเข้า');
  if (isProductionTarget({ nodeEnv: 'development', databaseUrl: adminUrl().toString() })) {
    check('ฐานที่ใช้สร้างฐานชั่วคราวเป็นเครื่องตัวเองเท่านั้น', false, 'MIGTEST_ADMIN_URL / DATABASE_URL ต้องชี้ localhost');
    return;
  }
  try {
    await adminQuery(`CREATE DATABASE ${DB}`);
    created = true;
  } catch (err) {
    check('สร้างฐานชั่วคราวได้ (role ต้องมี CREATEDB)', false, `${err.message} — ตั้ง MIGTEST_ADMIN_URL`);
    return;
  }
  backupDir = fs.mkdtempSync(path.join(os.tmpdir(), `fbs-rejoin-${rid}-`));
  const quiet = { info() {}, warn() {}, error() {} };
  const migrated = await migrate({ connectionString: tempUrl(), nodeEnv: 'development', log: quiet, backupDir });
  check('migrate ฐานชั่วคราวผ่าน', migrated.exitCode === 0, JSON.stringify([migrated.exitCode, migrated.problems]));
  if (migrated.exitCode !== 0) return;

  env.databaseUrl = tempUrl();
  const { query, closePool } = require(ROOT + '/server/src/db/pool');
  const dbName = (await query('SELECT current_database() AS d')).rows[0].d;
  check('fixture: pool ชี้ฐานชั่วคราว ไม่ใช่ฐาน dev', dbName === DB, dbName);
  if (dbName !== DB) { await closePool(); return; }
  const createApp = require(ROOT + '/server/src/app');
  const createRealtimeServer = require(ROOT + '/server/src/realtime');
  const authService = require(ROOT + '/server/src/auth/authService');
  const guestUpgrade = require(ROOT + '/server/src/auth/guestUpgrade');
  const userRepository = require(ROOT + '/server/src/db/repositories/userRepository');
  const { signAuthToken } = require(ROOT + '/server/src/auth/tokens');
  const { releaseMode } = require(ROOT + '/server/src/config/features');
  console.log(`  โหมดที่ทดสอบ: ${releaseMode}`);

  const server = http.createServer(createApp());
  const realtime = createRealtimeServer(server);
  const rooms = realtime.ctx.rooms;
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const socks = [];
  try {
    const guest = async (tag) => {
      const r = await query("INSERT INTO users (account_kind, guest_device_hash, public_name) VALUES ('guest', $1, 'guest' || nextval('guest_name_seq')) RETURNING id", [`hash-rj-${tag}-${rid}`]);
      return authService.resolveUserFromClaims({ sub: String(r.rows[0].id), tv: 0 });
    };
    const member = async (tag) => authService.loginWithGoogle({ googleId: `rj-${tag}-${rid}`, email: `rj-${tag}-${rid}@example.test`, displayName: `RJ ${tag}` });
    const sockOf = async (u) => { const s = await connect(port, signAuthToken(u)); socks.push(s); return s; };
    const mergeInto = async (g, m) => guestUpgrade.mergeGuestIntoMember(await userRepository.findById(g.id), await userRepository.findById(m.id));
    const rejoin = async (sock, code, pid, token) => { const p = race(sock, ['rejoined', 'rejoinFailed', 'gameError']); sock.emit('rejoinRoom', { code, pid, rejoinToken: token }); return p; };
    // สร้างห้องโดย host + ให้คนอื่นเข้า → คืนรหัส/pid/token ของแต่ละคน
    const makeRoom = async (hostUser, others) => {
      const hs = await sockOf(hostUser);
      const hostPid = `rj-h-${crypto.randomBytes(3).toString('hex')}`;
      const made = race(hs, ['roomCreated', 'gameError']);
      hs.emit('createRoom', { pid: hostPid, mode: 'blacksheep', clueRounds: 1 });
      const c = await made;
      const out = { code: c.payload?.code, host: { sock: hs, pid: hostPid, token: c.payload?.rejoinToken }, others: [] };
      for (const u of others) {
        const s = await sockOf(u);
        const pid = `rj-o-${crypto.randomBytes(3).toString('hex')}`;
        const j = race(s, ['roomJoined', 'gameError']);
        s.emit('joinRoom', { code: out.code, pid });
        const r = await j;
        out.others.push({ sock: s, pid, token: r.payload?.rejoinToken, user: u });
      }
      return out;
    };

    // ── 1) ทางปกติ ──
    section('1. ทางปกติ — บัญชีเดียวกันกลับเข้าด้วย socket ใหม่ (ต้องไม่เสียหายจากกฎใหม่ · beta ใช้งานจริงอยู่)');
    const gHost = await guest('host1');
    const mP = await member('p1');
    const r1 = await makeRoom(gHost, [mP]);
    check('fixture: ห้องสร้างได้ · สมาชิกเข้าได้ · ได้ rejoinToken ทั้งคู่', typeof r1.code === 'string' && Boolean(r1.host.token) && Boolean(r1.others[0].token), JSON.stringify([r1.code, r1.host.token, r1.others[0].token]));
    const room1 = rooms.getRoom(r1.code);
    const hostSock2 = await sockOf(gHost);
    const rj1 = await rejoin(hostSock2, r1.code, r1.host.pid, r1.host.token);
    check('guest เจ้าของที่นั่งกลับเข้าด้วย socket ใหม่ → rejoined (host ยังเป็น host)', rj1.event === 'rejoined' && rj1.payload.isHost === true && room1.connections.get(r1.host.pid) === hostSock2.id, JSON.stringify(rj1).slice(0, 200));
    const mSock2 = await sockOf(mP);
    const rj2 = await rejoin(mSock2, r1.code, r1.others[0].pid, r1.others[0].token);
    check('สมาชิกเจ้าของที่นั่งกลับเข้าด้วย socket ใหม่ → rejoined', rj2.event === 'rejoined' && room1.connections.get(r1.others[0].pid) === mSock2.id, JSON.stringify(rj2).slice(0, 200));
    check('ที่นั่งไม่เปลี่ยนเจ้าของ (ยังเป็นบัญชีเดิมทั้งคู่)', String(room1.players.get(r1.host.pid).userId) === String(gHost.id) && String(room1.players.get(r1.others[0].pid).userId) === String(mP.id));
    const wrongTok = await rejoin(await sockOf(gHost), r1.code, r1.host.pid, 'changeme-wrong-token');
    check('token ผิด → rejoinFailed ข้อความเดิม (ไม่ใช่ข้อความ GA-13 ที่ชี้ว่าเป็นเรื่องบัญชี)', wrongTok.event === 'rejoinFailed' && wrongTok.payload.message !== DENIED, JSON.stringify(wrongTok));
    const noRoom = await rejoin(await sockOf(gHost), 'ZZZZZZ', r1.host.pid, r1.host.token);
    check('ห้องไม่มี → rejoinFailed ข้อความเดิม', noRoom.event === 'rejoinFailed' && noRoom.payload.message !== DENIED, JSON.stringify(noRoom));

    // ── 2) guest ถูกรวมเข้าสมาชิก ──
    section('2. guest (เจ้าของที่นั่ง) ถูกรวมเข้าสมาชิก M → M กลับเข้าที่นั่งเดิมได้ (GA-13)');
    const gA = await guest('a2');
    const mM = await member('m2');
    const other = await guest('o2');
    const r2 = await makeRoom(gA, [other]);
    const room2 = rooms.getRoom(r2.code);
    const nickBefore = room2.players.get(r2.host.pid).nickname;
    // gA รายงาน other 1 ครั้งก่อนรวม → ตัวนับของห้อง key = id ของ gA
    const rep = race(r2.host.sock, ['playerReported', 'gameError']);
    r2.host.sock.emit('reportPlayer', { reportedId: r2.others[0].pid });
    const repRes = await rep;
    check('fixture: gA รายงาน other ได้ 1 ครั้ง · ตัวนับห้อง key = id ของ gA', repRes.event === 'playerReported' && room2.reportCounts.get(String(gA.id)) === 1, JSON.stringify([repRes, [...room2.reportCounts]]));
    const merged = await mergeInto(gA, mM);
    check('fixture: รวม gA เข้า M แล้ว (merged_into_user_id ชี้ M)', Boolean(merged) && String((await query('SELECT merged_into_user_id FROM users WHERE id = $1', [gA.id])).rows[0].merged_into_user_id) === String(mM.id));
    const mSock = await sockOf(await userRepository.findById(mM.id)); // token ใหม่ของสมาชิกหลังรวม
    const rj = await rejoin(mSock, r2.code, r2.host.pid, r2.host.token);
    check('M กลับเข้าที่นั่งของ gA ด้วย pid+token เดิม → rejoined · ยังเป็น host', rj.event === 'rejoined' && rj.payload.isHost === true, JSON.stringify(rj).slice(0, 200));
    const seat = room2.players.get(r2.host.pid);
    check('ที่นั่งเป็นของ M แล้ว (userId = M) · ชื่อในห้องคงเดิม · connection ผูกกับ socket ของ M', String(seat.userId) === String(mM.id) && seat.nickname === nickBefore && room2.connections.get(r2.host.pid) === mSock.id, JSON.stringify([seat.userId, seat.nickname, nickBefore]));
    check('ตัวนับรายงานย้ายตาม: key gA หายไป · key M = 1 (ไม่รีเซ็ตโควตาเพราะเปลี่ยนบัญชี)', !room2.reportCounts.has(String(gA.id)) && room2.reportCounts.get(String(mM.id)) === 1, JSON.stringify([...room2.reportCounts]));
    const rep2 = race(mSock, ['playerReported', 'gameError']);
    mSock.emit('reportPlayer', { reportedId: r2.others[0].pid });
    const rep2Res = await rep2;
    const rep3 = race(mSock, ['playerReported', 'gameError']);
    mSock.emit('reportPlayer', { reportedId: r2.others[0].pid });
    const rep3Res = await rep3;
    check('เพดานรายงาน (2) นับต่อเนื่อง: M รายงานได้อีก 1 ครั้ง แล้วครั้งถัดไปถูกปฏิเสธ', rep2Res.event === 'playerReported' && rep3Res.event === 'gameError' && /ครั้งต่อห้อง/.test(rep3Res.payload?.message || ''), JSON.stringify([rep2Res, rep3Res]));
    const again = await rejoin(await sockOf(await userRepository.findById(mM.id)), r2.code, r2.host.pid, r2.host.token);
    check('กลับเข้าซ้ำ (ตอนนี้ที่นั่งเป็นของ M แล้ว) → rejoined ตามทางปกติ', again.event === 'rejoined');
    // ผู้เล่นคนอื่นที่เหลือยังเป็นของตัวเอง
    check('ที่นั่งของคนอื่นไม่ถูกแตะ', String(room2.players.get(r2.others[0].pid).userId) === String(other.id));

    // ── 3) ปฏิเสธ ──
    section('3. ปฏิเสธ — บัญชีที่ไม่ใช่เจ้าของที่นั่งและไม่ใช่ปลายทางของการรวม (ที่นั่งต้องไม่เปลี่ยน)');
    const gB = await guest('b3');
    const mTarget = await member('target3');
    const mStranger = await member('stranger3');
    const guestStranger = await guest('gs3');
    const filler = await guest('f3');
    const r3 = await makeRoom(gB, [filler]);
    const room3 = rooms.getRoom(r3.code);
    const snapshot = () => JSON.stringify([...room3.players].map(([pid, p]) => [pid, String(p.userId), p.nickname]).sort());
    let connBefore = room3.connections.get(r3.host.pid);
    let snapBefore = snapshot();
    const denyChecks = async (label, user) => {
      const s = await sockOf(user);
      const res = await rejoin(s, r3.code, r3.host.pid, r3.host.token);
      check(`${label} (รู้ pid+token ของที่นั่ง) → rejoinFailed "${DENIED}"`, res.event === 'rejoinFailed' && res.payload.message === DENIED, JSON.stringify(res));
      check(`${label}: ที่นั่ง/ชื่อ/connection ในห้องไม่เปลี่ยน`, snapshot() === snapBefore && room3.connections.get(r3.host.pid) === connBefore && room3.reportCounts.size === 0);
    };
    await denyChecks('สมาชิกอื่นที่ไม่เกี่ยว (gB ยังไม่ถูกรวมที่ไหน)', mStranger);
    await denyChecks('guest อื่นที่ไม่เกี่ยว', guestStranger);
    // gB ถูกรวมเข้า mTarget → mStranger ยังต้องถูกปฏิเสธ · mTarget เท่านั้นที่ผ่าน
    await mergeInto(gB, mTarget);
    await sleep(300); // การรวมตัด socket ของ gB (MA-16) → connection ของที่นั่งหลุดตามปกติ · ตั้งฐานเทียบใหม่หลังเหตุการณ์นี้
    connBefore = room3.connections.get(r3.host.pid);
    snapBefore = snapshot();
    await denyChecks('หลัง gB รวมเข้า mTarget: สมาชิกอื่นที่ไม่ใช่ปลายทาง', mStranger);
    // ปลายทางที่ถูกรวมแล้วมีที่นั่งอื่นในห้องเดียวกัน → ไม่ให้ย้ายมาซ้อน (หนึ่งบัญชีหนึ่งที่นั่ง)
    const mTargetSock = await sockOf(await userRepository.findById(mTarget.id));
    const joinOther = race(mTargetSock, ['roomJoined', 'gameError']);
    mTargetSock.emit('joinRoom', { code: r3.code, pid: `rj-extra-${rid}` });
    const joined = await joinOther;
    check('fixture: ปลายทาง (mTarget) นั่งอยู่อีกที่นั่งหนึ่งในห้องเดียวกันด้วย pid อื่น', joined.event === 'roomJoined', JSON.stringify(joined));
    const snapWithTarget = snapshot();
    const dup = await rejoin(mTargetSock, r3.code, r3.host.pid, r3.host.token);
    check(`ปลายทางที่นั่งอยู่แล้วขอย้ายที่นั่งเก่ามาซ้อน → rejoinFailed "${DENIED}" · ที่นั่งไม่เปลี่ยน`, dup.event === 'rejoinFailed' && dup.payload.message === DENIED && snapshot() === snapWithTarget, JSON.stringify(dup));
    // negative control: ออกจากที่นั่งซ้อนแล้ว ปลายทางผ่านได้
    mTargetSock.emit('leaveRoom');
    await sleep(200);
    const okNow = await rejoin(await sockOf(await userRepository.findById(mTarget.id)), r3.code, r3.host.pid, r3.host.token);
    check('negative control: เมื่อไม่มีที่นั่งซ้อน ปลายทางเดิมกลับเข้าได้ (rejoined) — เหตุที่ปฏิเสธข้างบนคือที่นั่งซ้อนจริง', okNow.event === 'rejoined' && String(room3.players.get(r3.host.pid).userId) === String(mTarget.id), JSON.stringify(okNow).slice(0, 160));
  } finally {
    for (const s of socks) s.close();
    server.close();
    await sleep(300);
    await closePool();
  }
}

main()
  .catch((e) => { fail++; console.error('ล้มระหว่างเทสต์:', e); })
  .finally(async () => {
    if (created) {
      try { await adminQuery(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`); } catch (e) { console.log(`  (ลบฐานชั่วคราว ${DB} ไม่สำเร็จ: ${e.message})`); }
    }
    if (backupDir) fs.rmSync(backupDir, { recursive: true, force: true });
    console.log(`\nรวม: ${pass} ผ่าน / ${fail} ไม่ผ่าน`);
    process.exit(fail === 0 ? 0 : 1);
  });

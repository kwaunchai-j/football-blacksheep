// T-1007 · TP-1004 ข้อ 4 · ข้อ 8 · TP-1007 (design.md MD-9 · MD-11) — ส่วนที่ tests/moderation.test.js ยังไม่ครอบ:
//   (1) บัญชีเดียวกันต่อ socket ใหม่ (rejoin ด้วย token เดิม) ขณะ socket เก่ายังไม่ตาย → ใช้โควตาร่วมกัน ไม่ได้โควตาใหม่
//   (2) ห้องใหม่ → ได้โควตาใหม่ (เพดานเป็น "ต่อห้อง") แต่ห้องเดิมยังถูกปฏิเสธ · บัญชีอื่นในห้องเดิมมีโควตาของตัวเอง
// (เคสอื่นของ TP-1007 — เซ็นเซอร์ · ค่าดิบ · guest รายงาน · ฟิลด์เกิน · เกินเพดาน · เริ่มเกมใหม่ไม่รีเซ็ต — อยู่ใน moderation.test.js แล้ว)
//
// ใช้ **ฐานชั่วคราว** fbs_migtest_* ที่สร้าง/migrate/ลบเอง ไม่แตะฐาน dev (role ต้องมี CREATEDB — ตั้ง MIGTEST_ADMIN_URL ได้
// เหมือน tests/mobile-schema.test.js) · เพดานในเทสต์ตั้ง 2 ผ่าน env เพื่อพิสูจน์ว่าไม่ได้ hard-code 3
process.env.RELEASE_MODE = process.env.RELEASE_MODE || 'full';
process.env.REPORT_LIMIT_PER_REPORTER = '2';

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
const rid = crypto.randomBytes(4).toString('hex');
const DB = `fbs_migtest_${rid}_quota`;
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
  console.log('T-1007 — โควตารายงานต่อห้อง/ต่อบัญชี (ส่วนเสริมของ moderation.test.js)');
  if (isProductionTarget({ nodeEnv: 'development', databaseUrl: adminUrl().toString() })) {
    check('ฐานที่ใช้สร้างฐานชั่วคราวเป็นเครื่องตัวเองเท่านั้น', false, 'MIGTEST_ADMIN_URL / DATABASE_URL ต้องชี้ localhost');
    return;
  }
  try {
    await adminQuery(`CREATE DATABASE ${DB}`);
    created = true;
  } catch (err) {
    check('สร้างฐานชั่วคราวได้ (role ต้องมี CREATEDB)', false, `${err.message} — ตั้ง MIGTEST_ADMIN_URL ให้ชี้ role ที่สร้างฐานได้`);
    return;
  }
  backupDir = fs.mkdtempSync(path.join(os.tmpdir(), `fbs-quota-${rid}-`));
  const quiet = { info() {}, warn() {}, error() {} };
  const migrated = await migrate({ connectionString: tempUrl(), nodeEnv: 'development', log: quiet, backupDir });
  check('migrate ฐานชั่วคราวผ่าน', migrated.exitCode === 0, JSON.stringify([migrated.exitCode, migrated.problems]));
  if (migrated.exitCode !== 0) return;

  // ชี้ pool ไปฐานชั่วคราวก่อน require โค้ด server แล้วตรวจชื่อฐานจริงก่อนทำอะไรต่อ
  env.databaseUrl = tempUrl();
  const { query, closePool } = require(ROOT + '/server/src/db/pool');
  check('fixture: pool ชี้ฐานชั่วคราว ไม่ใช่ฐาน dev', (await query('SELECT current_database() AS d')).rows[0].d === DB);
  if ((await query('SELECT current_database() AS d')).rows[0].d !== DB) { await closePool(); return; }
  const createApp = require(ROOT + '/server/src/app');
  const createRealtimeServer = require(ROOT + '/server/src/realtime');
  const authService = require(ROOT + '/server/src/auth/authService');
  const { signAuthToken } = require(ROOT + '/server/src/auth/tokens');
  check('เพดานอ่านจาก env = 2 (ไม่ใช่ 3 ที่ hard-code)', env.reports.limitPerReporter === 2, String(env.reports.limitPerReporter));
  const LIMIT = env.reports.limitPerReporter;

  const server = http.createServer(createApp());
  createRealtimeServer(server);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const socks = [];
  try {
    const guest = async (tag) => {
      const r = await query("INSERT INTO users (account_kind, guest_device_hash, public_name) VALUES ('guest', $1, 'guest' || nextval('guest_name_seq')) RETURNING id", [`hash-quota-${tag}-${rid}`]);
      return authService.resolveUserFromClaims({ sub: String(r.rows[0].id), tv: 0 });
    };
    const host = await guest('host');
    const A = await guest('a');
    const B = await guest('b');
    const sockOf = async (u) => { const s = await connect(port, signAuthToken(u)); socks.push(s); return s; };
    const report = (s, reportedId) => { const a = race(s, ['playerReported', 'gameError']); s.emit('reportPlayer', { reportedId }); return a; };
    const makeRoom = async (_hostUser, hostSock, pid) => {
      const made = race(hostSock, ['roomCreated', 'gameError']);
      hostSock.emit('createRoom', { pid, mode: 'blacksheep', clueRounds: 1 });
      const r = await made;
      return r.payload?.code;
    };

    // ห้อง 1: host · A · B
    const hostSock = await sockOf(host);
    const hostPid = `qa-q-host-${rid}`;
    const code1 = await makeRoom(host, hostSock, hostPid);
    check('fixture: ห้อง 1 สร้างได้', typeof code1 === 'string' && code1.length > 0, String(code1));
    const aSock = await sockOf(A);
    const aPid = `qa-q-a-${rid}`;
    const aJoin = race(aSock, ['roomJoined', 'gameError']);
    aSock.emit('joinRoom', { code: code1, pid: aPid });
    const aJoined = await aJoin;
    check('fixture: A เข้าห้อง 1', aJoined.event === 'roomJoined', JSON.stringify(aJoined));
    const bSock = await sockOf(B);
    const bPid = `qa-q-b-${rid}`;
    const bJoin = race(bSock, ['roomJoined', 'gameError']);
    bSock.emit('joinRoom', { code: code1, pid: bPid });
    check('fixture: B เข้าห้อง 1', (await bJoin).event === 'roomJoined');

    const rowsOf = async (userId, code) => (await query('SELECT count(*)::int AS n FROM player_reports WHERE reporter_user_id = $1 AND room_code = $2', [userId, code])).rows[0].n;

    console.log('\n[1] ครบเพดานในห้อง 1 แล้ว ต่อ socket ใหม่ของบัญชีเดียวกัน → ไม่ได้โควตาใหม่ (TP-1004 ข้อ 4)');
    const first = await report(aSock, hostPid);
    check(`ครั้งที่ 1 สำเร็จ remaining = ${LIMIT - 1}`, first.event === 'playerReported' && first.payload.remaining === LIMIT - 1, JSON.stringify(first));
    for (let i = 1; i < LIMIT; i++) await report(aSock, hostPid);
    const over = await report(aSock, hostPid);
    check(`ครั้งที่ ${LIMIT + 1} ถูกปฏิเสธ ข้อความบอก "${LIMIT} ครั้งต่อห้อง"`, over.event === 'gameError' && (over.payload?.message || '').includes(`${LIMIT} ครั้งต่อห้อง`), JSON.stringify(over));
    // socket ใหม่ของบัญชี A (socket เก่ายังเปิดอยู่) ยึดที่นั่งเดิมด้วย rejoinToken แล้วลองรายงาน
    const aSock2 = await sockOf(A);
    const rejoin = race(aSock2, ['rejoined', 'rejoinFailed']);
    aSock2.emit('rejoinRoom', { code: code1, pid: aPid, rejoinToken: aJoined.payload.rejoinToken });
    check('fixture: socket ที่สองของ A กลับเข้าที่นั่งเดิมได้', (await rejoin).event === 'rejoined');
    const viaSecond = await report(aSock2, hostPid);
    check('ผ่าน socket ที่สองของบัญชีเดียวกัน → ยังถูกปฏิเสธ (นับต่อบัญชี ไม่ใช่ต่อ socket)', viaSecond.event === 'gameError' && /ครั้งต่อห้อง/.test(viaSecond.payload?.message || ''), JSON.stringify(viaSecond));
    await sleep(150);
    check(`ในฐานมีแถวของ A ในห้อง 1 เท่าเพดาน (${LIMIT}) ไม่เกิน`, (await rowsOf(A.id, code1)) === LIMIT, String(await rowsOf(A.id, code1)));

    console.log('\n[2] บัญชีอื่นในห้องเดิมมีโควตาของตัวเอง (negative control)');
    const bFirst = await report(bSock, hostPid);
    check(`B รายงานได้ remaining = ${LIMIT - 1} (ไม่ถูกโควตาของ A กิน)`, bFirst.event === 'playerReported' && bFirst.payload.remaining === LIMIT - 1, JSON.stringify(bFirst));

    console.log('\n[3] ห้องใหม่ → ได้โควตาใหม่ (TP-1004 ข้อ 8 · เพดานต่อห้อง)');
    aSock.emit('leaveRoom');
    aSock2.emit('leaveRoom');
    await sleep(200);
    const C = await guest('c'); // เจ้าของห้อง 2 — ห้องคนละใบกับห้อง 1
    const cSock = await sockOf(C);
    const host2Pid = `qa-q-host2-${rid}`;
    const code2 = await makeRoom(C, cSock, host2Pid);
    check('fixture: ห้อง 2 สร้างได้ คนละรหัสกับห้อง 1', typeof code2 === 'string' && code2 !== code1, `${code1} vs ${code2}`);
    const aSock3 = await sockOf(A);
    const aPid3 = `qa-q-a3-${rid}`;
    const a3Join = race(aSock3, ['roomJoined', 'gameError']);
    aSock3.emit('joinRoom', { code: code2, pid: aPid3 });
    check('fixture: A (ใช้โควตาห้อง 1 หมดแล้ว) เข้าห้อง 2', (await a3Join).event === 'roomJoined');
    const inRoom2 = await report(aSock3, host2Pid);
    check(`A รายงานในห้อง 2 ได้ remaining = ${LIMIT - 1} (โควตาใหม่ ไม่ติดค้างจากห้อง 1)`, inRoom2.event === 'playerReported' && inRoom2.payload.remaining === LIMIT - 1, JSON.stringify(inRoom2));
    await sleep(150);
    check('แถวห้อง 2 = 1 · แถวห้อง 1 ยังเท่าเพดาน (ไม่ถูกแตะ)', (await rowsOf(A.id, code2)) === 1 && (await rowsOf(A.id, code1)) === LIMIT);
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

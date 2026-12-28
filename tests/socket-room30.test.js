// ห้องเว็บ 30 คนหลัง Wi-Fi เดียว เล่นจบรอบผ่าน socket จริง — เพดานการเชื่อมต่อ/ข้อมูลขาเข้าต้องไม่โดนผู้เล่นปกติ
//   node tests/socket-room30.test.js   (ต้องมี Postgres ที่สร้างฐานได้ · MIGTEST_ADMIN_URL หรือ DATABASE_URL)
const http = require('http');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const { env } = require(ROOT + '/server/src/config/env');
env.jwtSecret = env.jwtSecret || crypto.randomBytes(36).toString('base64url');
const { createTempDb } = require('./lib/temp-db');
const ioClient = require('socket.io-client');

const PLAYERS = 30;
let passed = 0;
let failed = 0;
const check = (name, ok, extra = '') => {
  if (ok) passed += 1;
  else failed += 1;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${ok || !extra ? '' : ` :: ${extra}`}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (ok, ms = 8000) => {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(10)) if (ok()) return true;
  return ok();
};

async function main() {
  const db = await createTempDb('room30');
  const { query, closePool } = require(ROOT + '/server/src/db/pool');
  const logger = require(ROOT + '/server/src/shared/logger');
  const flood = [];
  logger.warn = (...args) => { flood.push(args.join(' ')); };
  logger.info = () => {};
  let server;
  let realtime;
  const players = [];
  try {
    const seed = spawnSync(process.execPath, [path.join(ROOT, 'server', 'scripts', 'db-seed.js')], { env: { ...process.env, DATABASE_URL: env.databaseUrl }, encoding: 'utf8', cwd: ROOT, timeout: 120000 });
    check('seed คลังคำลงฐานชั่วคราว', seed.status === 0, `${seed.stdout}${seed.stderr}`.slice(-200));
    const authService = require(ROOT + '/server/src/auth/authService');
    const { signAuthToken } = require(ROOT + '/server/src/auth/tokens');
    server = http.createServer();
    realtime = require(ROOT + '/server/src/realtime')(server);
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const url = `http://127.0.0.1:${server.address().port}`;

    const rid = crypto.randomBytes(3).toString('hex');
    for (let i = 0; i < PLAYERS; i += 1) {
      const { rows } = await query("INSERT INTO users (account_kind, guest_device_hash, public_name) VALUES ('guest', $1, 'guest' || nextval('guest_name_seq')) RETURNING id", [`room30-${rid}-${i}`]);
      const user = await authService.resolveUserFromClaims({ sub: String(rows[0].id), tv: 0 });
      const player = { pid: `p${i}-${rid}`, seen: {}, errors: [], drops: [] };
      player.socket = ioClient(url, { auth: { token: signAuthToken(user) }, transports: ['websocket'], reconnectionDelay: 50, reconnectionDelayMax: 100, randomizationFactor: 0 });
      player.socket.onAny((event, payload) => { (player.seen[event] ||= []).push(payload); });
      player.socket.on('gameError', (e) => player.errors.push(e.message));
      player.socket.on('disconnect', (reason) => player.drops.push(reason));
      players.push(player);
    }
    check(`${PLAYERS} คนต่อ socket จาก IP เดียวได้ครบ`, await until(() => players.every((p) => p.socket.connected)));

    const [host, ...others] = players;
    const count = (p, event) => (p.seen[event] || []).length;
    const last = (p, event) => p.seen[event]?.[count(p, event) - 1];
    const all = (event, n = 1) => until(() => players.every((p) => count(p, event) >= n));

    host.socket.emit('createRoom', { pid: host.pid, mode: 'blacksheep', clueRounds: 2, difficulty: 'standard', webRoom: true });
    await until(() => count(host, 'roomCreated') === 1);
    const { code, rejoinToken } = last(host, 'roomCreated');
    host.rejoinToken = rejoinToken;
    for (const p of others) {
      p.socket.emit('joinRoom', { code, pid: p.pid });
      await until(() => count(p, 'roomJoined') === 1);
      p.rejoinToken = last(p, 'roomJoined')?.rejoinToken;
    }
    check('เข้าห้องเว็บครบ 30 คน', others.every((p) => p.rejoinToken) && realtime.ctx.rooms.requireRoom(code).playerCount() === PLAYERS);

    host.socket.emit('startRound');
    check('เริ่มเกมแล้วทุกคนได้คำของตัวเอง', await all('gameStarted') && players.every((p) => last(p, 'gameStarted').yourWord));

    // คำใบ้สองรอบตามลำดับตา
    let turn = last(host, 'gameStarted').currentTurnId;
    for (let i = 0; i < PLAYERS * 2; i += 1) {
      const current = players.find((p) => p.pid === turn);
      current.socket.emit('submitClue', `ใบ้ที่ ${i} ${'ก'.repeat(40)}`);
      if (!(await until(() => count(host, 'clueSubmitted') + count(host, 'cluePhaseComplete') > i))) break;
      turn = last(host, 'clueSubmitted')?.currentTurnId;
    }
    check('ให้คำใบ้ครบสองรอบ → เข้าช่วงโหวต', await all('cluePhaseComplete'), `${count(host, 'clueSubmitted')} ${JSON.stringify(players.flatMap((p) => p.errors).slice(0, 3))}`);

    // หนึ่งคนหลุดกลางเกมแล้วกลับเข้าห้อง
    const lost = others[4];
    lost.socket.io.engine.close();
    await until(() => lost.drops.length === 1 && lost.socket.connected);
    lost.socket.emit('rejoinRoom', { code, pid: lost.pid, rejoinToken: lost.rejoinToken });
    check('หลุดแล้วต่อใหม่ กลับเข้าห้องได้', await until(() => count(lost, 'rejoined') === 1), JSON.stringify([lost.drops, lost.errors]));

    for (const p of players) p.socket.emit('submitVote', p === others[0] ? host.pid : others[0].pid);
    check('โหวตครบ 30 คน → ทุกคนได้ผลรอบ', await all('roundResult'), JSON.stringify(players.flatMap((p) => p.errors).slice(0, 3)));

    host.socket.emit('playAgain');
    await all('backToLobby');
    host.socket.emit('startRound');
    check('เล่นรอบต่อไปได้', await all('gameStarted', 2));

    check('ไม่มีใครถูกตัดนอกจากคนที่จำลองสายหลุด', players.every((p) => (p === lost ? p.drops.length === 1 : p.drops.length === 0)), JSON.stringify(players.flatMap((p) => p.drops)));
    check('ไม่มีคำสั่งถูกปฏิเสธ และเพดานข้อมูลขาเข้าไม่ทำงาน', players.every((p) => p.errors.length === 0) && !flood.some((w) => w.includes('floodGuard')), JSON.stringify([players.flatMap((p) => p.errors).slice(0, 3), flood.slice(0, 3)]));
  } finally {
    for (const p of players) p.socket.close();
    realtime?.ctx.timers.clearAll?.();
    realtime?.io.close();
    server?.close();
    await sleep(200);
    await closePool();
    await db.drop();
  }
  console.log(`\nผ่าน ${passed} · ไม่ผ่าน ${failed}`);
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.log(`  FAIL error ที่ไม่คาด :: ${err.stack || err}`);
  process.exit(1);
});

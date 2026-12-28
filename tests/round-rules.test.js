// review.md #125 · #130 · #77 (รอบ 5 ส่วนที่ผู้ใช้เคาะ 2026-12-24)
//   #125  แกะดำออกจากห้องกลางรอบ (ใบ้/โหวต) → ยกเลิกรอบ · แค่หลุดชั่วคราว = เล่นต่อ ไม่บอกใบ้ · เฉลยแล้วไม่ยกเลิก
//   #130  โหวตมีเวลาจำกัด ครบแล้วคนที่ไม่โหวตนับเป็นข้ามโหวต · สรุปครั้งเดียว · เปิดช่วงโหวตใหม่ = เวลาเต็มใหม่
//   #77   ตัวเลือก quiz สลับตำแหน่งต่อเกม ทั้งห้องเห็นลำดับเดียวกัน · เฉลยตรงกับที่เห็น · ไม่แก้ฐาน
//
// ใช้ **ฐานชั่วคราว** fbs_migtest_* (role ต้องมี CREATEDB · ตั้ง MIGTEST_ADMIN_URL) · server อยู่ใน process เดียวกับเทสต์ ·
// ย่อเวลาโหวต (1.5 วิ) · grace (0.6 วิ) · เวลาโชว์เฉลย (200 ms)
process.env.RELEASE_MODE = process.env.RELEASE_MODE || 'full';
process.env.JWT_SECRET = 'changeme'.repeat(5); // test-only placeholder (>=32 chars)
process.env.TRUST_PROXY = '1';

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
const VOTE_MS = 1500;
constants.VOTE_TIMEOUT_MS = VOTE_MS;
constants.RECONNECT_GRACE_MS = 600;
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
const DB = `fbs_migtest_${rid}_rules`;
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
  console.log('review.md #125 · #130 · #77');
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
  backupDir = fs.mkdtempSync(path.join(os.tmpdir(), `fbs-rules-${rid}-`));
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
  const quizMode = require(ROOT + '/server/src/game/modes/quizMode');
  const blacksheepMode = require(ROOT + '/server/src/game/modes/blacksheepMode');
  const { TIMER } = require(ROOT + '/server/src/realtime/timers');
  const blacksheepFlow = require(ROOT + '/server/src/realtime/flows/blacksheepFlow');
  const gameRepository = require(ROOT + '/server/src/db/repositories/gameRepository');
  console.log(`  โหมดที่ทดสอบ: ${releaseMode}`);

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
    const sockOf = async (user) => { const s = await connect(port, signAuthToken(user)); socks.push(s); return s; };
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

    // ห้องแกะดำที่เริ่มเกมแล้ว · n คน · คืน g + ตัวช่วย
    const startSheep = async (n = 4) => {
      const users = [];
      for (let i = 0; i < n; i += 1) users.push(await guest());
      const g = await makeRoom('blacksheep', users, { clueRounds: 1 });
      const events = g.players.map(() => []);
      g.players.forEach((p, i) => p.sock.onAny((event, payload) => events[i].push({ event, payload })));
      const st = race(g.players[n - 1].sock, ['gameStarted', 'gameError'], 8000);
      g.players[0].sock.emit('startRound');
      await st;
      const sheep = g.players.findIndex((p) => p.pid === g.room.blacksheepId);
      const others = g.players.map((_, i) => i).filter((i) => i !== sheep);
      const seen = (i, name) => events[i].filter((e) => e.event === name);
      return { ...g, events, sheep, others, seen };
    };
    const giveClues = async (g) => {
      while (g.room.status === 'clue') {
        const turn = blacksheepMode.currentTurnId(g.room);
        const p = g.players.find((x) => x.pid === turn);
        const before = g.room.clues.length;
        p.sock.emit('submitClue', `ใบ้${before}`);
        await waitUntil(() => g.room.clues.length > before);
      }
      await waitUntil(() => g.room.status === 'voting');
    };
    const vote = async (g, voter, target) => {
      const before = g.room.votes.size;
      g.players[voter].sock.emit('submitVote', target === 'skip' ? 'skip' : g.players[target].pid);
      await waitUntil(() => g.room.votes.size > before || g.room.status !== 'voting');
    };
    const noRoundTimers = (code) => ['CLUE', 'VOTE', 'READY'].every((k) => ctx.timers.remainingMs(TIMER[k], code) === null);
    const closeAll = (g) => { for (const p of g.players) p.sock.disconnect(); };
    const SHEEP_LEFT = 'แกะดำออกจากห้อง รอบนี้ยกเลิก กลับห้องรอเพื่อเริ่มใหม่';

    section('1. #125 แกะดำออกระหว่างให้คำใบ้');
    {
      const g = await startSheep(4);
      const w = g.others[0];
      const aborted = race(g.players[w].sock, ['roundAborted'], 3000);
      g.players[g.sheep].sock.emit('leaveRoom');
      const a = await aborted;
      await sleep(150);
      check('ได้ roundAborted พร้อมข้อความแกะดำ', a.payload?.message === SHEEP_LEFT, JSON.stringify(a));
      check('ห้องกลับห้องรอ · ล้างรอบ · ไม่มีตัวจับเวลาค้าง', g.room.status === 'lobby' && g.room.blacksheepId === null && g.room.clues.length === 0 && noRoundTimers(g.code), g.room.status);
      check('ไม่มีใครได้/เสียแต้ม · ไม่มีผลรอบ', g.room.scores.size === 0 && g.seen(w, 'roundResult').length === 0);
      const restart = race(g.players[w].sock, ['gameStarted', 'gameError'], 8000);
      if (g.room.hostId === g.players[w].pid) g.players[w].sock.emit('startRound');
      else g.players.find((p) => p.pid === g.room.hostId).sock.emit('startRound');
      check('เริ่มรอบใหม่ได้', (await restart).event === 'gameStarted');
      closeAll(g);
    }

    section('2. #125 แกะดำออกระหว่างโหวต');
    {
      const g = await startSheep(4);
      await giveClues(g);
      await vote(g, g.others[0], g.sheep);
      const aborted = race(g.players[g.others[1]].sock, ['roundAborted'], 3000);
      g.players[g.sheep].sock.emit('leaveRoom');
      const a = await aborted;
      await sleep(VOTE_MS + 400);
      check('ได้ roundAborted พร้อมข้อความแกะดำ', a.payload?.message === SHEEP_LEFT, JSON.stringify(a));
      check('โหวต/ตัวจับเวลาโหวตถูกล้าง · เลยเวลาแล้วไม่มีผลหรือกลับไปใบ้', g.room.status === 'lobby' && g.room.votes.size === 0 && noRoundTimers(g.code) && g.seen(g.others[1], 'roundResult').length === 0 && g.seen(g.others[1], 'votingInconclusive').length === 0, g.room.status);
      closeAll(g);
    }

    section('3. #125 คนอื่นออก = เล่นต่อ · แกะดำแค่หลุด = เล่นต่อไม่บอกใบ้ · หมด grace = ยกเลิก · กลับมาทัน = เล่นต่อ');
    {
      const g = await startSheep(4);
      const w = g.others[0];
      g.players[g.others[1]].sock.emit('leaveRoom');
      await waitUntil(() => g.room.playerCount() === 3);
      await sleep(100);
      check('ไม่ใช่แกะดำออก: รอบเดินต่อ', g.room.status === 'clue' && g.seen(w, 'roundAborted').length === 0, g.room.status);
      closeAll(g);

      const d = await startSheep(4);
      const dw = d.others[0];
      d.players[d.sheep].sock.disconnect();
      await waitUntil(() => d.seen(dw, 'playerDisconnected').length + d.seen(dw, 'playerListUpdate').length > 0);
      await sleep(100);
      const told = JSON.stringify(d.events[dw].filter((e) => e.event !== 'gameStarted'));
      check('หลุดชั่วคราว: ไม่ยกเลิก และข้อความที่คนอื่นได้ไม่พูดถึงแกะดำ', d.room.status === 'clue' && d.seen(dw, 'roundAborted').length === 0 && !told.includes('แกะดำ') && !/blacksheep(Id|Nickname)/i.test(told), told.slice(0, 200));
      const came = await comeBack(d, d.sheep);
      await sleep(900); // เกิน grace — ตัวจับเวลาต้องถูกยกเลิกแล้ว
      check('กลับมาทัน: เล่นต่อ', came.event === 'rejoined' && d.room.status === 'clue' && d.seen(dw, 'roundAborted').length === 0, JSON.stringify([came.event, d.room.status]));
      check('กลับเข้าห้องช่วงใบ้: ได้ลำดับตาเท่ากับตอนเริ่มรอบ', d.seen(dw, 'gameStarted')[0].payload.turnOrder.length === 4 && JSON.stringify(came.payload?.turnOrder) === JSON.stringify(d.seen(dw, 'gameStarted')[0].payload.turnOrder), JSON.stringify(came.payload?.turnOrder));
      const aborted = race(d.players[dw].sock, ['roundAborted'], 4000);
      d.players[d.sheep].sock.disconnect();
      const a = await aborted;
      check('หลุดจนหมดเวลารอ: ยกเลิกรอบด้วยข้อความแกะดำ', a.payload?.message === SHEEP_LEFT && d.room.status === 'lobby', JSON.stringify(a));
      closeAll(d);
    }

    section('4. #125 เฉลยแล้วไม่ยกเลิก · เหลือไม่ถึง 3 คนใช้ข้อความเดิม');
    {
      const g = await startSheep(4);
      await giveClues(g);
      for (const i of g.others) await vote(g, i, g.sheep);
      await vote(g, g.sheep, g.others[0]);
      await waitUntil(() => g.room.status === 'reveal');
      const w = g.others[0];
      g.players[g.sheep].sock.emit('leaveRoom');
      await waitUntil(() => g.room.playerCount() === 3);
      await sleep(100);
      check('แกะดำออกหลังเฉลย: ไม่ยกเลิกย้อนหลัง', g.room.status === 'reveal' && g.seen(w, 'roundAborted').length === 0 && g.room.lastResult !== null, g.room.status);
      closeAll(g);

      const s = await startSheep(3);
      const aborted = race(s.players[s.others[0]].sock, ['roundAborted'], 3000);
      s.players[s.sheep].sock.emit('leaveRoom');
      const a = await aborted;
      check('เหลือไม่ถึง 3 คน: ข้อความเดิม', /เหลือน้อยกว่า 3 คน/.test(a.payload?.message || ''), JSON.stringify(a));
      closeAll(s);
    }

    section('4ข. GP-1 หลุดชั่วคราว: สิ่งที่คนอื่นได้รับเหมือนกันไม่ว่าคนหลุดจะเป็นแกะดำหรือไม่ · เหลือไม่พอ = roundAborted ครั้งเดียว');
    {
      // รูปของสิ่งที่ผู้สังเกตได้รับหลังคนคนหนึ่งหลุด: ชื่อ event + ชื่อฟิลด์ (รวมในรายชื่อผู้เล่น)
      const shapeAfterDrop = async (dropSheep) => {
        const g = await startSheep(4);
        const turn = g.players.findIndex((p) => p.pid === blacksheepMode.currentTurnId(g.room));
        const target = dropSheep ? g.sheep : g.others.find((i) => i !== turn);
        const watcher = [0, 1, 2, 3].find((i) => i !== target && i !== g.sheep);
        await waitUntil(() => g.seen(watcher, 'gameStarted').length > 0); // ให้ของตอนเริ่มเกมมาครบก่อนเริ่มนับ
        await sleep(100);
        const before = g.events[watcher].length;
        g.players[target].sock.disconnect();
        await sleep(300);
        const got = g.events[watcher].slice(before).map((e) => `${e.event}(${Object.keys(e.payload || {}).join()})${e.payload?.players ? '[' + e.payload.players.map((p) => Object.keys(p).join()).join('|') + ']' : ''}`);
        const timerRunning = ctx.timers.remainingMs(TIMER.CLUE, g.code) > 0;
        closeAll(g);
        return { got, timerRunning };
      };
      const asSheep = await shapeAfterDrop(true);
      const asOther = await shapeAfterDrop(false);
      check('event/ฟิลด์ที่ได้รับเหมือนกันทุกประการ · ตัวจับเวลาใบ้ยังเดิน', JSON.stringify(asSheep) === JSON.stringify(asOther) && asSheep.got.length > 0 && asSheep.timerRunning, JSON.stringify([asSheep, asOther]));

      const s = await startSheep(3);
      const w = s.others[0];
      s.players[s.sheep].sock.emit('leaveRoom');
      await waitUntil(() => s.seen(w, 'roundAborted').length > 0);
      await sleep(300);
      check('แกะดำออกจนเหลือ 2 คน: roundAborted ครั้งเดียว', s.seen(w, 'roundAborted').length === 1, String(s.seen(w, 'roundAborted').length));
      closeAll(s);
    }

    section('5. #130 เวลาโหวต: event เปิดช่วงโหวต · rejoin · ครบเวลา = ข้ามโหวต');
    {
      const g = await startSheep(4);
      const [x, y] = g.others;
      await giveClues(g);
      await waitUntil(() => g.seen(x, 'cluePhaseComplete').length === 1);
      check('cluePhaseComplete มี voteTimeoutMs', g.seen(x, 'cluePhaseComplete')[0].payload.voteTimeoutMs === VOTE_MS, JSON.stringify(g.seen(x, 'cluePhaseComplete')[0].payload.voteTimeoutMs));
      await sleep(400);
      g.players[y].sock.disconnect();
      const back = await comeBack(g, y);
      check('rejoin ช่วงโหวต: voteTimeoutMs เต็ม · remainingMs ที่เหลือจริง', back.payload?.status === 'voting' && back.payload.voteTimeoutMs === VOTE_MS && isWhole(back.payload.remainingMs, VOTE_MS - 300), JSON.stringify([back.payload?.voteTimeoutMs, back.payload?.remainingMs]));
      check('rejoin ช่วงโหวต: มีลำดับตาไว้ใช้ถ้ากลับไปใบ้ต่อ', JSON.stringify(back.payload?.turnOrder) === JSON.stringify(g.seen(x, 'gameStarted')[0].payload.turnOrder), JSON.stringify(back.payload?.turnOrder));
      // โหวตสองคนเลือกแกะดำ อีกสองคนไม่โหวต → ครบเวลา: ข้าม 2 = เสมอกับแกะดำ 2 → ยังชี้ขาดไม่ได้
      await vote(g, x, g.sheep);
      await vote(g, g.others[2], g.sheep);
      await waitUntil(() => g.seen(x, 'votingInconclusive').length === 1, VOTE_MS + 2000);
      const counts = g.seen(x, 'votingInconclusive')[0]?.payload.voteCounts || [];
      check('ครบเวลา: คนไม่โหวตนับเป็นข้ามโหวต แล้วสรุปด้วยกติกาเดิม', counts.find((c) => c.nickname === 'ข้ามโหวต')?.count === 2 && g.room.status === 'clue' && g.seen(x, 'roundResult').length === 0, JSON.stringify(counts));
      // โหวตรอบใหม่ได้เวลาเต็มใหม่
      await giveClues(g);
      const fresh = ctx.timers.remainingMs(TIMER.VOTE, g.code);
      check('เปิดช่วงโหวตใหม่: เวลาเต็มใหม่', fresh > VOTE_MS - 300 && g.seen(x, 'cluePhaseComplete').length === 2, String(fresh));
      // ไม่มีใครโหวตเลย → ข้ามทั้งหมด → กลับไปใบ้ (ไม่เฉลยเอง)
      await waitUntil(() => g.seen(x, 'votingInconclusive').length === 2, VOTE_MS + 2000);
      const all = g.seen(x, 'votingInconclusive')[1]?.payload.voteCounts || [];
      check('ไม่มีใครโหวตเลย: ข้ามทั้งหมด → กลับไปให้คำใบ้', all.length === 1 && all[0].nickname === 'ข้ามโหวต' && all[0].count === 4 && g.room.status === 'clue' && ctx.timers.remainingMs(TIMER.VOTE, g.code) === null, JSON.stringify(all));
      closeAll(g);
    }

    section('5ข. #140 กลับเข้าห้องช่วงโหวต: ได้ของช่วงใบ้ครบ ของใครของมัน');
    {
      const g = await startSheep(4);
      const pair = g.room.entityPair;
      const [x, w] = g.others;
      const fields = async (i) => {
        g.players[i].sock.disconnect();
        const p = (await comeBack(g, i)).payload;
        return p;
      };
      await giveClues(g);
      const before = g.events[w].length;
      const sheepView = await fields(g.sheep);
      const otherView = await fields(x);
      const complete = (p, word) => p.status === 'voting' && p.category === pair.category && p.yourWord === word && p.turnTimeoutMs === constants.CLUE_TURN_TIMEOUT_MS && p.clueRoundsRequired === g.room.clueRoundsRequired;
      check('แกะดำ: category · คำของแกะดำ · turnTimeoutMs · clueRoundsRequired', complete(sheepView, pair.blacksheepWord), JSON.stringify(sheepView));
      check('คนธรรมดา: ฟิลด์เดียวกัน คำของคนหมู่มาก', complete(otherView, pair.majorityWord), JSON.stringify(otherView));
      check('รูปข้อมูลของแกะดำกับคนธรรมดาเหมือนกัน ไม่บอกว่าใครเป็นแกะดำ', Object.keys(sheepView).sort().join() === Object.keys(otherView).sort().join() && !('blacksheepId' in sheepView), Object.keys(sheepView).join());
      await sleep(100);
      check('คำของเจ้าตัวไม่ถูกส่งให้คนอื่น', !g.events[w].slice(before).some((e) => e.payload && 'yourWord' in e.payload), JSON.stringify(g.events[w].slice(before).map((e) => e.event)));
      await waitUntil(() => g.seen(w, 'votingInconclusive').length === 1, VOTE_MS + 2000);
      await giveClues(g); // รอบสอง: จำนวนรอบใบ้ถูกเพิ่มแล้ว
      const later = await fields(x);
      check('หลังโหวตไม่ชี้ขาด: clueRoundsRequired คือค่าปัจจุบัน ไม่ใช่ค่าตั้งต้นของห้อง', later.clueRoundsRequired === g.room.clueRoundsRequired && later.clueRoundsRequired > g.room.initialClueRounds, JSON.stringify([later.clueRoundsRequired, g.room.initialClueRounds]));
      closeAll(g);
    }

    section('5ค. #142 มีคนออกตอนโหวต: บอกจำนวนใหม่ทันที · โหวตคนที่ออกไปแล้วไม่กินสิทธิ์');
    {
      const g = await startSheep(5);
      await giveClues(g);
      const [x, y, z, w] = g.others;
      await vote(g, x, g.sheep);
      await vote(g, w, g.sheep);
      const leave = async (i) => {
        const p = race(g.players[x].sock, ['voteProgress'], 3000);
        g.players[i].sock.emit('leaveRoom');
        return p;
      };
      const first = await leave(z); // ยังไม่ได้โหวต
      check('คนที่ยังไม่โหวตออก: voteProgress ใหม่ทันที (2/4)', first.payload?.votesIn === 2 && first.payload.totalPlayers === 4, JSON.stringify(first));
      const second = await leave(w); // โหวตไปแล้ว
      check('คนที่โหวตแล้วออก: voteProgress ใหม่ (1/3)', second.payload?.votesIn === 1 && second.payload.totalPlayers === 3, JSON.stringify(second));
      const progressBefore = g.seen(x, 'voteProgress').length;
      const refused = await ask(g.players[y].sock, 'submitVote', g.players[z].pid, []);
      await sleep(100);
      check('โหวตคนที่ออกไปแล้ว: ปฏิเสธ ไม่นับ ไม่ส่ง voteProgress', refused.event === 'gameError' && !g.room.votes.has(g.players[y].pid) && g.seen(x, 'voteProgress').length === progressBefore && g.room.status === 'voting', JSON.stringify([refused, g.room.status]));
      const again = race(g.players[x].sock, ['voteProgress'], 3000);
      await vote(g, y, g.sheep);
      const a = await again;
      check('โหวตใหม่ได้: 2/3', a.payload?.votesIn === 2 && a.payload.totalPlayers === 3, JSON.stringify(a));
      closeAll(g);
    }

    section('5ง. #141 คนที่ถูกโหวตออกจากห้อง: โหวตนั้นเป็นโมฆะ คนโหวตได้สิทธิ์คืน');
    {
      const RETURNED = 'คนที่คุณโหวตออกจากห้องแล้ว เลือกใหม่ได้เลย';
      const g = await startSheep(5);
      await giveClues(g);
      const [x, y, z, w] = g.others;
      await vote(g, x, z);
      await vote(g, y, z);
      await vote(g, w, g.sheep);
      await vote(g, g.sheep, x);
      await sleep(300);
      const leftBefore = ctx.timers.remainingMs(TIMER.VOTE, g.code);
      const marks = g.events.map((e) => e.length);
      const progress = race(g.players[w].sock, ['voteProgress'], 3000);
      g.players[z].sock.emit('leaveRoom');
      const p = await progress;
      await sleep(150);
      const since = (i) => g.events[i].slice(marks[i]).map((e) => e.event);
      const got = g.seen(x, 'voteReturned');
      check('คนที่โหวตเขาได้ voteReturned พร้อมข้อความ แล้วตามด้วย voteProgress', got.length === 1 && got[0].payload.message === RETURNED && Object.keys(got[0].payload).join() === 'message' && g.seen(y, 'voteReturned').length === 1 && since(x).indexOf('voteReturned') < since(x).indexOf('voteProgress'), JSON.stringify([got, since(x)]));
      check('คนอื่นไม่ได้ voteReturned', g.seen(w, 'voteReturned').length === 0 && g.seen(g.sheep, 'voteReturned').length === 0);
      check('โหวตอื่นคงเดิม · voteProgress 2/4', p.payload?.votesIn === 2 && p.payload.totalPlayers === 4 && g.room.votes.get(g.players[w].pid) === g.players[g.sheep].pid && g.room.votes.get(g.players[g.sheep].pid) === g.players[x].pid && !g.room.votes.has(g.players[x].pid), JSON.stringify([p, [...g.room.votes]]));
      const leftAfter = ctx.timers.remainingMs(TIMER.VOTE, g.code);
      check('เวลาโหวตนับต่อ ไม่เริ่มใหม่', leftAfter > 0 && leftAfter < leftBefore, JSON.stringify([leftBefore, leftAfter]));
      await vote(g, x, g.sheep);
      await vote(g, y, g.sheep);
      await waitUntil(() => g.seen(w, 'roundResult').length === 1);
      await sleep(VOTE_MS);
      check('โหวตใหม่ได้ → สรุปผลครั้งเดียว', g.seen(w, 'roundResult').length === 1 && g.seen(w, 'roundResult')[0].payload.outcome === 'villagers_win', JSON.stringify(g.seen(w, 'roundResult').map((e) => e.payload.outcome)));
      closeAll(g);

      // โหวตครบแล้วถ้านับก่อนลบ: 3 ใน 4 โหวต คนที่ยังไม่โหวตคือคนที่ออก
      const e = await startSheep(4);
      await giveClues(e);
      const [a, b, c] = e.others;
      await vote(e, a, c);
      await vote(e, b, c);
      await vote(e, e.sheep, a);
      const next = race(e.players[a].sock, ['voteProgress'], 3000);
      e.players[c].sock.emit('leaveRoom');
      const n = await next;
      await sleep(200);
      check('ไม่สรุปผลทันทีจากจำนวนก่อนลบโหวต (1/3)', n.payload?.votesIn === 1 && n.payload.totalPlayers === 3 && e.room.status === 'voting' && e.seen(a, 'roundResult').length === 0 && e.seen(a, 'votingInconclusive').length === 0, JSON.stringify([n, e.room.status]));
      // ไม่โหวตใหม่ → ครบเวลาเดิมนับเป็นข้าม
      await waitUntil(() => e.seen(a, 'votingInconclusive').length === 1, VOTE_MS + 2000);
      const counts = e.seen(a, 'votingInconclusive')[0]?.payload.voteCounts || [];
      check('ได้สิทธิ์คืนแล้วไม่โหวตใหม่: ครบเวลานับเป็นข้าม', counts.find((v) => v.nickname === 'ข้ามโหวต')?.count === 2, JSON.stringify(counts));
      closeAll(e);

      // หลุดชั่วคราวไม่ลบโหวต · หลุดจนหมดเวลารอ = เหมือนกดออก · คนได้สิทธิ์คืนที่หลุดอยู่กลับมาได้ hasVoted: false
      const d = await startSheep(5);
      await giveClues(d);
      const [k, m, t] = d.others;
      await vote(d, k, t);
      await vote(d, m, t);
      d.players[t].sock.disconnect();
      await sleep(200);
      check('คนที่ถูกโหวตแค่หลุด: โหวตยังอยู่ ไม่มี voteReturned', d.room.votes.get(d.players[k].pid) === d.players[t].pid && d.seen(k, 'voteReturned').length === 0);
      await sleep(150);
      d.players[m].sock.disconnect(); // คนโหวตหลุดตอนที่เป้าหมายถูกตัดออก
      await waitUntil(() => d.seen(k, 'voteReturned').length === 1, 3000);
      check('เป้าหมายหลุดจนหมดเวลารอ: คนโหวตได้สิทธิ์คืน', d.seen(k, 'voteReturned').length === 1 && !d.room.votes.has(d.players[k].pid) && !d.room.votes.has(d.players[m].pid), JSON.stringify([...d.room.votes]));
      const back = await comeBack(d, m);
      check('คนได้สิทธิ์คืนที่หลุดอยู่ กลับเข้ามาได้ hasVoted: false', back.payload?.status === 'voting' && back.payload.hasVoted === false, JSON.stringify([back.event, back.payload?.hasVoted]));
      closeAll(d);

      // เหลือไม่ถึง 3 คน → ยกเลิกรอบ ทางเดิม
      const s = await startSheep(3);
      await giveClues(s);
      const [q, r] = s.others;
      await vote(s, q, r);
      const aborted = race(s.players[q].sock, ['roundAborted'], 3000);
      s.players[r].sock.emit('leaveRoom');
      const ab = await aborted;
      await sleep(150);
      check('เหลือไม่ถึง 3 คน: ยกเลิกรอบด้วยข้อความเดิม ไม่มี voteReturned', /เหลือน้อยกว่า 3 คน/.test(ab.payload?.message || '') && s.seen(q, 'voteReturned').length === 0 && s.room.status === 'lobby', JSON.stringify(ab));
      closeAll(s);
    }

    section('5จ. #70 โหวตไม่ได้ข้อสรุปครบ 3 ครั้งในรอบเดียว = แกะดำชนะ (GR-6)');
    {
      const skipAll = async (g) => {
        await giveClues(g);
        for (let i = 0; i < g.players.length; i += 1) await vote(g, i, 'skip');
      };
      const inc = (g, i) => g.seen(i, 'votingInconclusive').map((e) => [e.payload.inconclusiveCount, e.payload.inconclusiveLimit]);

      const g = await startSheep(5);
      const [a, b, c, d] = g.others;
      const x = a;
      const required = () => g.room.clueRoundsRequired;
      const start = required();
      await skipAll(g);
      await waitUntil(() => g.seen(x, 'votingInconclusive').length === 1);
      check('ครั้งที่ 1: เพิ่มรอบใบ้ · บอกว่า 1 จาก 3', required() === start + 2 && JSON.stringify(inc(g, x)) === '[[1,3]]' && g.room.status === 'clue', JSON.stringify([required(), inc(g, x)]));

      // หลุดแล้วกลับเข้ามาระหว่างนับ — ตัวนับเป็นของห้อง ไม่รีเซ็ต
      g.players[b].sock.disconnect();
      const back = await comeBack(g, b);
      g.players[b].sock.onAny((event, payload) => g.events[b].push({ event, payload }));
      await skipAll(g);
      await waitUntil(() => g.seen(x, 'votingInconclusive').length === 2);
      check('หลุดแล้วกลับเข้า → ครั้งที่ 2 นับต่อ · เพิ่มรอบใบ้อีก', back.event === 'rejoined' && required() === start + 4 && JSON.stringify(inc(g, x)) === '[[1,3],[2,3]]' && g.seen(x, 'roundResult').length === 0, JSON.stringify([back.event, required(), inc(g, x)]));

      // ครั้งที่ 3: เสมอ 2-2 (สองคนโหวตแกะดำถูก) → จบด้วยแต้มเดียวกับแกะดำรอด = 5 - 2
      await giveClues(g);
      await vote(g, c, g.sheep);
      await vote(g, d, g.sheep);
      await vote(g, g.sheep, a);
      await vote(g, b, a);
      await vote(g, a, 'skip');
      await waitUntil(() => g.seen(x, 'roundResult').length === 1);
      const result = g.seen(x, 'roundResult')[0]?.payload || {};
      const sheepName = g.room.nicknameOf(g.players[g.sheep].pid);
      check('ครั้งที่ 3: ไม่เพิ่มรอบใบ้ · roundResult reason inconclusive_limit = แกะดำชนะ ไม่มีใครถูกโหวตออก', result.reason === 'inconclusive_limit' && result.outcome === 'blacksheep_win_survived' && result.eliminatedNickname === null && result.blacksheepNickname === sheepName && required() === start + 4 && g.room.status === 'reveal' && g.seen(x, 'votingInconclusive').length === 2, JSON.stringify([result, required(), g.room.status]));
      check('แต้มใช้สูตรแกะดำรอด: แกะดำได้ 3 คนเดียว', JSON.stringify(result.pointsAwarded) === JSON.stringify([{ nickname: sheepName, points: 3 }]) && g.room.scores.get(g.players[g.sheep].pid) === 3, JSON.stringify(result.pointsAwarded));
      check('จบแล้วไม่มีตัวจับเวลาใบ้/โหวตค้าง', ctx.timers.remainingMs(TIMER.CLUE, g.code) === null && ctx.timers.remainingMs(TIMER.VOTE, g.code) === null);
      g.players[c].sock.disconnect();
      const reveal = (await comeBack(g, c)).payload;
      check('กลับเข้าตอนเฉลย → ผลยังมี reason', reveal?.status === 'reveal' && reveal.result?.reason === 'inconclusive_limit', JSON.stringify(reveal?.result));
      g.players[c].sock.onAny((event, payload) => g.events[c].push({ event, payload }));

      // เกม/รอบใหม่นับใหม่
      for (const p of g.players) p.sock.emit('readyForNextRound');
      await waitUntil(() => g.room.status === 'clue' && g.room.roundNumber === 2);
      await skipAll(g);
      await waitUntil(() => g.seen(x, 'votingInconclusive').length === 3);
      check('รอบใหม่เริ่มนับ 1 ใหม่', JSON.stringify(inc(g, x).at(-1)) === '[1,3]', JSON.stringify(inc(g, x)));
      closeAll(g);

      // 2 ครั้งแล้วจับได้ → ตัดสินตามปกติ · การคืนสิทธิ์โหวต (#141) ไม่นับเป็นครั้ง
      const n = await startSheep(5);
      const [p, q, r, s] = n.others;
      await skipAll(n);
      await waitUntil(() => n.seen(p, 'votingInconclusive').length === 1);
      await skipAll(n);
      await waitUntil(() => n.seen(p, 'votingInconclusive').length === 2);
      await giveClues(n);
      await vote(n, p, s);
      n.players[s].sock.emit('leaveRoom');
      await waitUntil(() => n.seen(p, 'voteReturned').length === 1);
      check('คนที่ถูกโหวตออก → คืนสิทธิ์ ไม่นับเป็นโหวตไม่ได้ข้อสรุป', n.room.inconclusiveCount === 2 && n.room.status === 'voting', JSON.stringify([n.room.inconclusiveCount, n.room.status]));
      for (const i of [p, q, r]) await vote(n, i, n.sheep);
      await vote(n, n.sheep, p);
      await waitUntil(() => n.seen(p, 'roundResult').length === 1);
      const caught = n.seen(p, 'roundResult')[0]?.payload || {};
      check('2 ครั้งแล้วจับได้ → villagers_win ตามปกติ ไม่มี reason', caught.outcome === 'villagers_win' && !('reason' in caught) && caught.pointsAwarded?.length === 3, JSON.stringify(caught));
      closeAll(n);

      // 3 คนนั่งเฉยจนหมดเวลาทุกครั้ง = ข้ามทั้งหมด (GR-2) → นับด้วย จบที่ครั้งที่ 3
      const idle = await startSheep(3);
      for (let turn = 1; turn <= 2; turn += 1) {
        await giveClues(idle);
        await waitUntil(() => idle.seen(idle.others[0], 'votingInconclusive').length === turn, VOTE_MS + 2000);
      }
      await giveClues(idle);
      await waitUntil(() => idle.seen(idle.others[0], 'roundResult').length === 1, VOTE_MS + 2000);
      check('หมดเวลาไม่มีใครโหวต 3 ครั้ง → แกะดำชนะ (ไม่วนต่อ)', idle.seen(idle.others[0], 'roundResult')[0]?.payload.reason === 'inconclusive_limit' && idle.room.status === 'reveal', idle.room.status);
      closeAll(idle);
    }

    section('6. #130 ครบเวลาแบบชี้ขาด · โหวตครบ/คนออก สรุปครั้งเดียว · ออกจากรอบเคลียร์ตัวจับเวลา');
    {
      const g = await startSheep(4);
      await giveClues(g);
      for (const i of g.others) await vote(g, i, g.sheep);
      await waitUntil(() => g.seen(g.others[0], 'roundResult').length === 1, VOTE_MS + 2000);
      check('ครบเวลาโดยเสียงส่วนใหญ่ชี้ขาด → roundResult (แกะดำไม่โหวต = ข้าม)', g.seen(g.others[0], 'roundResult').length === 1 && g.room.status === 'reveal', g.room.status);
      closeAll(g);

      const a = await startSheep(4);
      await giveClues(a);
      for (const i of a.others) await vote(a, i, a.sheep);
      await vote(a, a.sheep, a.others[0]);
      await waitUntil(() => a.seen(a.others[0], 'roundResult').length === 1);
      const left = ctx.timers.remainingMs(TIMER.VOTE, a.code); // อ่านก่อนเลยเวลา — ครบแล้วค่าจะเป็น null เองอยู่ดี
      await sleep(VOTE_MS + 400);
      check('โหวตครบก่อนเวลา: ผลครั้งเดียว ตัวจับเวลาโหวตถูกเคลียร์ทันที', a.seen(a.others[0], 'roundResult').length === 1 && left === null, JSON.stringify([a.seen(a.others[0], 'roundResult').length, left]));
      closeAll(a);

      const l = await startSheep(5);
      await giveClues(l);
      for (const i of l.others.slice(0, 3)) await vote(l, i, l.sheep);
      await vote(l, l.sheep, l.others[0]);
      l.players[l.others[3]].sock.emit('leaveRoom'); // คนสุดท้ายที่ยังไม่โหวตออก = โหวตครบ
      await sleep(VOTE_MS + 400);
      check('คนออกทำให้โหวตครบ: ผลครั้งเดียว', l.seen(l.others[0], 'roundResult').length === 1, String(l.seen(l.others[0], 'roundResult').length));
      closeAll(l);

      const t = await startSheep(4);
      await giveClues(t);
      for (const i of t.others) await vote(t, i, t.sheep);
      // สองทางเรียกสรุปผลพร้อมกัน
      t.room.votes.set(t.players[t.sheep].pid, 'skip');
      await Promise.all([blacksheepFlow.finishRound(ctx, t.code), blacksheepFlow.finishRound(ctx, t.code)]);
      await sleep(200);
      check('เรียกสรุปผลซ้อนกัน: ผลครั้งเดียว แต้มไม่ถูกบวกซ้ำ', t.seen(t.others[0], 'roundResult').length === 1 && t.others.every((i) => t.room.scores.get(t.players[i].pid) === 1), JSON.stringify([...t.room.scores]));
      closeAll(t);

      const p = await startSheep(4);
      await giveClues(p);
      const host = p.players.find((x) => x.pid === p.room.hostId);
      host.sock.emit('playAgain');
      await waitUntil(() => p.room.status === 'lobby');
      check('กลับห้องรอกลางช่วงโหวต: ตัวจับเวลาโหวตถูกเคลียร์', ctx.timers.remainingMs(TIMER.VOTE, p.code) === null);
      closeAll(p);
    }

    section('6ข. คนออกจนเหลือไม่พอระหว่างรอบันทึกสถิติหลังโหวต — ไม่ส่งผลตามหลังการยกเลิก');
    {
      const r = await startSheep(3);
      await giveClues(r);
      const original = gameRepository.recordRound;
      let release;
      let waiting = false;
      const gate = new Promise((res) => { release = res; });
      gameRepository.recordRound = async (...args) => { waiting = true; await gate; return original(...args); };
      for (const i of r.others) await vote(r, i, r.sheep);
      await vote(r, r.sheep, r.others[0]);
      await waitUntil(() => waiting);
      const aborted = race(r.players[r.others[0]].sock, ['roundAborted'], 3000);
      r.players[r.sheep].sock.emit('leaveRoom');
      await aborted;
      release();
      gameRepository.recordRound = original;
      await sleep(400);
      check('ยกเลิกแล้วไม่มี roundResult ตามหลัง · ไม่ตั้งตัวจับเวลากดพร้อม', r.room.status === 'lobby' && r.seen(r.others[0], 'roundResult').length === 0 && noRoundTimers(r.code), JSON.stringify([r.room.status, r.seen(r.others[0], 'roundResult').length]));
      closeAll(r);
    }

    section('7. #77 สลับตัวเลือก — ตัวฟังก์ชัน');
    {
      const source = Object.freeze({ id: 1, question_th: 'q', choice_a: 'ก', choice_b: 'ข', choice_c: 'ค', choice_d: 'ง', correct_choice: 'b', category: 'x' });
      const seenAt = new Set();
      let consistent = true;
      for (let i = 0; i < 400; i += 1) {
        const c = quizMode.shuffleChoices(source);
        seenAt.add(c.correct_choice);
        const texts = ['a', 'b', 'c', 'd'].map((k) => c[`choice_${k}`]).sort().join();
        if (c[`choice_${c.correct_choice}`] !== 'ข' || texts !== ['ก', 'ข', 'ค', 'ง'].sort().join() || c === source) consistent = false;
      }
      check('เฉลยตามข้อความไปตำแหน่งใหม่ · ตัวเลือกครบ · ไม่แก้ต้นทาง', consistent && source.correct_choice === 'b' && source.choice_a === 'ก');
      check('เฉลยกระจายไปครบทั้ง 4 ตำแหน่ง', seenAt.size === 4, [...seenAt].join());
    }

    section('8. #77 ในเกมจริง');
    {
      const before = (await query('SELECT id, choice_a, choice_b, choice_c, choice_d, correct_choice FROM quiz_questions ORDER BY id')).rows;
      const byId = new Map(before.map((r) => [r.id, r]));
      const g = await makeRoom('quiz', [await guest(), await guest(), await guest()]);
      const { room } = g;
      const asked = g.players.map(() => []);
      g.players.forEach((p, i) => p.sock.on('quizQuestion', (q) => asked[i].push(q)));
      const reveals = [];
      g.players[0].sock.on('quizQuestionReveal', (r) => reveals.push(r));
      const finishedEvent = race(g.players[0].sock, ['quizFinished'], 30000);
      g.players[0].sock.emit('startRound');
      const positions = [];
      let right = true;
      let sameForAll = true;
      let rejoinSame = null;
      let leak = false;
      const total = constants.QUIZ_QUESTION_COUNT;
      for (let i = 0; i < total; i += 1) {
        await waitUntil(() => room.status === 'question' && room.quizIndex === i && asked.every((a) => a.length > i));
        const q = asked[0][i];
        if (!asked.every((a) => JSON.stringify(a[i].choices) === JSON.stringify(q.choices))) sameForAll = false;
        if (/correct/i.test(Object.keys(q).join())) leak = true;
        if (i === 1) {
          g.players[2].sock.disconnect();
          const back = await comeBack(g, 2);
          rejoinSame = JSON.stringify(back.payload?.choices) === JSON.stringify(q.choices) && !/correct/i.test(Object.keys(back.payload || {}).join());
          g.players[2].sock.on('quizQuestion', (next) => asked[2].push(next));
        }
        const stored = byId.get(room.quizQuestions[i].id);
        const correctText = stored[`choice_${stored.correct_choice}`];
        const letter = ['a', 'b', 'c', 'd'].find((k) => q.choices[k] === correctText);
        const wrong = ['a', 'b', 'c', 'd'].find((k) => k !== letter);
        positions.push(letter);
        g.players[0].sock.emit('submitAnswer', letter);
        g.players[1].sock.emit('submitAnswer', wrong);
        g.players[2].sock.emit('submitAnswer', wrong);
        await waitUntil(() => reveals.length > i);
        const r = reveals[i];
        const mine = r.results.find((x) => x.pid === g.players[0].pid);
        if (r.correctChoice !== letter || r.choices[letter] !== correctText || mine.choice !== letter || !mine.correct || r.results.filter((x) => x.correct).length !== 1) right = false;
      }
      await finishedEvent;
      check('ทุกคนในห้องเห็นลำดับตัวเลือกเดียวกัน', sameForAll);
      check('กลับเข้าห้องเห็นลำดับเดิม ไม่มีเฉลย', rejoinSame === true);
      check('ก่อนเฉลย payload ไม่มีฟิลด์เฉลย', leak === false && !asked[0].some((q) => Object.keys(q).join() !== 'questionIndex,totalQuestions,question,choices,category,timeoutMs'), Object.keys(asked[0][0] || {}).join());
      check('เฉลย · การตรวจคำตอบ · results.choice ตรงกับลำดับที่เห็น', right, positions.join());
      check('ตำแหน่งเฉลยไม่ได้เป็นข้อเดิมทุกข้อ (seed เฉลย a ทั้งหมด)', new Set(positions).size > 1, positions.join());
      const after = (await query('SELECT id, choice_a, choice_b, choice_c, choice_d, correct_choice FROM quiz_questions ORDER BY id')).rows;
      check('แถวคำถามในฐานไม่เปลี่ยน', JSON.stringify(after) === JSON.stringify(before));
      closeAll(g);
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

// ใครคือใคร แบบเล่นต่อหน้ากันในวง (ผู้ใช้เคาะ 2026-12-31) — server จริง + socket.io-client จริง ไม่ใช้ DB (ชั้น repository ถูกแทน)
//   1. แต่ละคนเห็นชื่อของเพื่อนทุกคน ไม่เห็นของตัวเองจนกว่าจะกดดู (ตรวจทุก event ที่ถึง socket ของเจ้าตัว)
//   2. หัวห้องเท่านั้นที่สุ่มรอบใหม่ · กลับห้องรอ · คนออกแล้วหายจากวง · เหลือไม่ถึง 3 คน = ยกเลิกรอบ
//   3. เพดาน 10 คน · สุ่มเฉพาะนักเตะ/โค้ช · เนื้อหาไม่พอ = บอกหัวห้อง
//   4. จอดับ/หลุด: ที่นั่งยังอยู่ระหว่างรอบ · หัวห้องหลุดนาน = คนที่ยังอยู่เป็นแทน · กลับห้องรอแล้วใช้เวลารอปกติ
process.env.RELEASE_MODE = 'beta';
process.env.GAME_MODE_WHOAMI = 'web';
process.env.DATABASE_URL = 'postgresql://changeme@127.0.0.1:1/changeme'; // ต่อไม่ได้โดยตั้งใจ — ชุดนี้ต้องไม่แตะฐาน

const path = require('path');
const ROOT = path.join(__dirname, '..');
const { tokenFor } = require('./lib/auth-stub'); // ต้องมาก่อน server/src/**

// ย่อเวลา — โมดูลอ่านค่าตอนโหลด จึงตั้งก่อน require ชั้น realtime
const constants = require(ROOT + '/server/src/game/constants');
const GRACE = 250;
const HOLD = 1500;
constants.RECONNECT_GRACE_MS = GRACE;
constants.WHOAMI_SEAT_HOLD_MS = HOLD;

const entityRepository = require(ROOT + '/server/src/db/repositories/entityRepository');
const gameRepository = require(ROOT + '/server/src/db/repositories/gameRepository');
const userRepository = require(ROOT + '/server/src/db/repositories/userRepository');
const eventFrames = require(ROOT + '/server/src/game/eventFrames');
const draws = [];
let bank = 1000;
let nameSeq = 0;
entityRepository.findRandomMany = async (count, difficulty, types) => {
  draws.push({ count, difficulty, types });
  return Array.from({ length: Math.min(count, bank) }, () => ({ id: ++nameSeq, name_th: `นักเตะ#${nameSeq}#`, category: 'หมวด', entity_type: 'player' }));
};
gameRepository.createGame = async () => 1;
userRepository.findById = async () => null;
const awards = [];
eventFrames.awardBetaFrames = async (_room, pids) => { awards.push([...pids]); };

const http = require('http');
const { io: ioClient } = require('socket.io-client');
const createApp = require(ROOT + '/server/src/app');
const createRealtimeServer = require(ROOT + '/server/src/realtime');

let pass = 0;
let fail = 0;
const check = (name, ok, extra = '') => {
  if (ok) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' :: ' + extra : '')); }
};
const section = (t) => console.log(`\n[${t}]`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitUntil(fn, ms = 4000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (fn()) return true; await sleep(20); }
  return Boolean(fn());
}

(async () => {
  const server = http.createServer(createApp());
  const { ctx } = createRealtimeServer(server);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  let userSeq = 0;
  const all = [];

  // ผู้เล่น = socket + บันทึกทุก event ที่ได้รับ (ใช้พิสูจน์ว่าไม่มีชื่อของตัวเองหลุดมาในช่องทางใดเลย)
  async function open(p) {
    p.sock = ioClient(`http://127.0.0.1:${port}`, { transports: ['websocket'], reconnection: false, auth: { token: tokenFor(p.user) } });
    p.sock.onAny((event, payload) => p.log.push({ event, payload }));
    await new Promise((resolve, reject) => { p.sock.on('connect', resolve); p.sock.on('connect_error', reject); });
    all.push(p.sock);
    return p;
  }
  const player = () => { const user = ++userSeq; return open({ user, pid: `circle-${user}`, log: [] }); };
  const last = (p, event) => p.log.filter((l) => l.event === event).at(-1)?.payload;
  const count = (p, event) => p.log.filter((l) => l.event === event).length;
  // ส่งแล้วรอ event ใดก็ได้ในรายการ ที่มาหลังจากนี้
  async function send(p, event, payload, answers) {
    const from = p.log.length;
    p.sock.emit(event, ...(payload === undefined ? [] : [payload]));
    await waitUntil(() => p.log.slice(from).some((l) => answers.includes(l.event)));
    return p.log.slice(from).find((l) => answers.includes(l.event)) || { event: '__timeout' };
  }
  async function makeRoom(n) {
    const host = await player();
    const created = await send(host, 'createRoom', { pid: host.pid, mode: 'whoami', clueRounds: 3, webRoom: true }, ['roomCreated', 'gameError']);
    const code = created.payload.code;
    host.token = created.payload.rejoinToken;
    const players = [host];
    for (let i = 1; i < n; i += 1) {
      const p = await player();
      const joined = await send(p, 'joinRoom', { code, pid: p.pid, webRoom: true }, ['roomJoined', 'gameError']);
      p.token = joined.payload.rejoinToken;
      players.push(p);
    }
    return { code, players, host, room: ctx.rooms.getRoom(code), created };
  }
  async function start(g) {
    const from = g.players.map((p) => count(p, 'whoamiRoundStarted'));
    g.host.sock.emit('startRound');
    return waitUntil(() => g.players.every((p, i) => count(p, 'whoamiRoundStarted') > from[i]));
  }
  async function comeBack(g, p) {
    await open(p);
    return send(p, 'rejoinRoom', { code: g.code, pid: p.pid, rejoinToken: p.token }, ['rejoined', 'rejoinFailed']);
  }
  const received = (p, text) => p.log.some((l) => JSON.stringify(l.payload ?? null).includes(text));

  section('1. เห็นของเพื่อน ไม่เห็นของตัวเอง');
  const g = await makeRoom(4);
  const [host, b, c, d] = g.players;
  check('เริ่มเกมแล้วทุกคนได้ whoamiRoundStarted', await start(g));
  const mineOf = (p) => g.room.assignments.get(p.pid);
  check('ทุกคนได้ชื่อไม่ซ้ำกัน', new Set(g.room.assignments.values()).size === 4);
  check('แต่ละคนเห็นชื่อของเพื่อนอีก 3 คนถูกคน · mine = null', g.players.every((p) => {
    const v = last(p, 'whoamiRoundStarted');
    return v.mine === null && v.others.length === 3 && v.others.every((o) => o.pid !== p.pid && o.name === g.room.assignments.get(o.pid) && o.revealed === false);
  }), JSON.stringify(last(b, 'whoamiRoundStarted')));
  check('ชื่อของตัวเองไม่อยู่ใน event ใดที่เจ้าตัวได้รับ', g.players.every((p) => !received(p, mineOf(p))));

  const shown = await send(b, 'whoamiRevealMine', undefined, ['whoamiUpdate', 'gameError']);
  check('กดดูของตัวเอง → ได้ชื่อที่ถูกต้อง', shown.payload?.mine === mineOf(b), JSON.stringify(shown));
  await waitUntil(() => [host, c, d].every((p) => last(p, 'whoamiUpdate')));
  check('คนอื่นรู้แค่ว่า b เปิดดูแล้ว — ของตัวเองยังเป็น null', [host, c, d].every((p) => {
    const v = last(p, 'whoamiUpdate');
    return v.mine === null && v.others.find((o) => o.pid === b.pid).revealed === true && v.others.filter((o) => o.revealed).length === 1 && !received(p, mineOf(p));
  }));
  await waitUntil(() => awards.length > 0);
  await send(b, 'whoamiRevealMine', undefined, ['whoamiUpdate', 'gameError']);
  await sleep(80);
  check('กรอบ beta: เสนอให้คนที่กดดูครั้งเดียว กดซ้ำไม่เสนออีก', JSON.stringify(awards) === JSON.stringify([[b.pid]]), JSON.stringify(awards));

  section('2. รอบใหม่ · กลับห้องรอ · คนออก');
  const notHost = await send(c, 'whoamiNextRound', undefined, ['whoamiRoundStarted', 'gameError']);
  check('คนที่ไม่ใช่หัวห้องสุ่มรอบใหม่ไม่ได้', notHost.event === 'gameError', JSON.stringify(notHost));
  const before = new Map(g.room.assignments);
  const next = await send(host, 'whoamiNextRound', undefined, ['whoamiRoundStarted', 'gameError']);
  await waitUntil(() => g.players.every((p) => count(p, 'whoamiRoundStarted') === 2));
  check('หัวห้องสุ่มรอบใหม่ → ทุกคนได้ชื่อใหม่และของตัวเองถูกซ่อนอีกครั้ง', next.event === 'whoamiRoundStarted' && g.players.every((p) => last(p, 'whoamiRoundStarted').mine === null && mineOf(p) !== before.get(p.pid) && !received(p, mineOf(p))));

  // กดรัว ๆ: สถานะ starting กันไม่ให้สุ่มซ้อน
  const drawsBefore = draws.length;
  host.sock.emit('whoamiNextRound');
  host.sock.emit('whoamiNextRound');
  await waitUntil(() => count(host, 'whoamiRoundStarted') >= 3);
  await sleep(100);
  check('สุ่มรอบใหม่สองครั้งติดกัน: ห้องยังปกติ ทุกคนเห็นชื่อชุดล่าสุด', draws.length - drawsBefore >= 1 && g.room.status === 'whoami_playing' && last(c, 'whoamiRoundStarted').others.every((o) => o.name === g.room.assignments.get(o.pid)));

  d.sock.emit('leaveRoom');
  check('คนออกจากห้อง → หายจากรายชื่อของคนที่เหลือ เกมเดินต่อ', await waitUntil(() => last(c, 'whoamiUpdate')?.others.length === 2) && !last(c, 'whoamiUpdate').others.some((o) => o.pid === d.pid) && g.room.status === 'whoami_playing');
  const lobby = await send(host, 'playAgain', undefined, ['backToLobby', 'gameError']);
  check('หัวห้องจบเกม → กลับห้องรอ', lobby.event === 'backToLobby' && g.room.status === 'lobby' && g.room.assignments.size === 0);
  const early = await send(b, 'whoamiRevealMine', undefined, ['whoamiUpdate', 'gameError']);
  const earlyNext = await send(host, 'whoamiNextRound', undefined, ['whoamiRoundStarted', 'gameError']);
  check('ยังไม่เริ่มรอบ: ดูชื่อ/สุ่มรอบใหม่ไม่ได้', early.event === 'gameError' && earlyNext.event === 'gameError');
  g.players = [host, b, c];
  await start(g);
  c.sock.emit('leaveRoom');
  check('เหลือไม่ถึง 3 คน → ยกเลิกรอบ กลับห้องรอ', await waitUntil(() => count(b, 'roundAborted') === 1) && g.room.status === 'lobby');

  section('3. เพดานคน · ชนิดเนื้อหา · เนื้อหาไม่พอ');
  const big = await makeRoom(10);
  check('ห้องรับได้ 10 คน และบอกเพดานตอนสร้าง', big.room.players.size === 10 && big.created.payload.maxPlayers === 10, JSON.stringify([big.room.players.size, big.created.payload.maxPlayers]));
  const extra = await player();
  const refused = await send(extra, 'joinRoom', { code: big.code, pid: extra.pid, webRoom: true }, ['roomJoined', 'gameError']);
  check('คนที่ 11 เข้าไม่ได้', refused.event === 'gameError' && big.room.players.size === 10, JSON.stringify(refused));
  check('10 คนเริ่มได้ คนละชื่อ', await start(big) && new Set(big.room.assignments.values()).size === 10);
  check('สุ่มเฉพาะนักเตะและโค้ชทุกครั้ง', draws.length > 0 && draws.every((x) => JSON.stringify(x.types) === '["player","coach"]'), JSON.stringify(draws.at(-1)));
  await send(big.host, 'playAgain', undefined, ['backToLobby']);
  bank = 5;
  const short = await send(big.host, 'startRound', undefined, ['whoamiRoundStarted', 'gameError']);
  check('ชื่อในคลังน้อยกว่าคน → บอกหัวห้อง ห้องยังอยู่ห้องรอ', short.event === 'gameError' && /ไม่พอ/.test(short.payload.message) && big.room.status === 'lobby', JSON.stringify(short));
  bank = 1000;

  section('4. จอดับ/หลุดกลางรอบ');
  const s = await makeRoom(4);
  const [h2, p2, p3] = s.players;
  await start(s);
  await send(p2, 'whoamiRevealMine', undefined, ['whoamiUpdate']);
  const p2Name = s.room.assignments.get(p2.pid);
  p2.sock.disconnect();
  h2.sock.disconnect();
  await sleep(GRACE * 2);
  check('พ้นเวลารอปกติแล้วยังไม่ถูกตัดออก · ชื่อยังอยู่ในวง', s.room.players.size === 4 && s.room.assignments.size === 4 && s.room.status === 'whoami_playing');
  check('หัวห้องหลุดนาน → คนที่ยังต่ออยู่เป็นหัวห้องแทน และทุกคนรู้', s.room.hostId === p3.pid && last(p3, 'playerListUpdate')?.players.find((x) => x.id === p3.pid)?.isHost === true, JSON.stringify([s.room.hostId, last(p3, 'playerListUpdate')]));
  const back = await comeBack(s, p2);
  check('กลับมา → เห็นวงเดิม และชื่อตัวเองที่เปิดดูไว้แล้วยังแสดง', back.event === 'rejoined' && back.payload.status === 'whoami_playing' && back.payload.mine === p2Name && back.payload.others.length === 3, JSON.stringify(back));
  const h2Name = s.room.assignments.get(h2.pid);
  const h2Back = await comeBack(s, h2);
  check('หัวห้องเดิมกลับมา: ยังไม่ได้กดดู = ชื่อตัวเองยังเป็น null และไม่หลุดมา', h2Back.payload?.mine === null && !received(h2, h2Name) && h2Back.payload.isHost === false, JSON.stringify(h2Back.payload));

  p2.sock.disconnect();
  await sleep(GRACE * 2);
  await send(p3, 'playAgain', undefined, ['backToLobby']);
  check('กลับห้องรอ: คนที่ยังไม่กลับถูกตัดตามเวลารอปกติ', s.room.players.has(p2.pid) && await waitUntil(() => !s.room.players.has(p2.pid), GRACE * 4));

  const t = await makeRoom(4);
  await start(t);
  t.players[3].sock.disconnect();
  await sleep(GRACE * 2);
  check('ก่อนครบเวลาเก็บที่นั่ง: ยังอยู่', t.room.players.size === 4);
  check('ครบเวลาเก็บที่นั่งแล้วไม่กลับ → ตัดออก รอบเดินต่อ', await waitUntil(() => t.room.players.size === 3, HOLD + 1500) && t.room.assignments.size === 3 && t.room.status === 'whoami_playing');

  const bs = await player();
  const bsRoom = (await send(bs, 'createRoom', { pid: bs.pid, mode: 'blacksheep', clueRounds: 3, webRoom: true }, ['roomCreated'])).payload;
  const bs2 = await player();
  await send(bs2, 'joinRoom', { code: bsRoom.code, pid: bs2.pid, webRoom: true }, ['roomJoined']);
  bs2.sock.disconnect();
  check('โหมดอื่นไม่เปลี่ยน: แกะดำ 30 คน · หลุดเกินเวลารอปกติ = ตัดออก', bsRoom.maxPlayers === 30 && await waitUntil(() => ctx.rooms.getRoom(bsRoom.code).players.size === 1, GRACE * 6));

  console.log(`\nรวม: ${pass} ผ่าน / ${fail} ไม่ผ่าน`);
  all.forEach((x) => x.close());
  process.exit(fail === 0 ? 0 : 1);
})().catch((e) => { console.error('ชุดทดสอบล้ม:', e); process.exit(1); });

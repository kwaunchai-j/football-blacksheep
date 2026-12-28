// บล็อกผู้เล่น (design.md §3.21 BL-1…BL-7) — ฐานชั่วคราว ต้องมี CREATEDB · รันทั้ง beta และ full
//   [1] blockPlayer: ด่านตรวจ · ตอบเฉพาะผู้บล็อก · blockedPlayers ส่งรายคน (ผู้ถูกบล็อกไม่รู้)
//   [2] GET /api/blocks · DELETE /api/blocks/:userId — ของตัวเองเท่านั้น
//   [3] คิว: คู่ที่บล็อกกันไม่ถูกจับ ทั้งสองทิศ · คนอื่นไม่ค้าง · บล็อก/เลิกบล็อกระหว่างรอ
//   [4] guest ที่รวมเข้าสมาชิก — บล็อกย้ายตาม
process.env.RELEASE_MODE = process.env.RELEASE_MODE || 'full';
process.env.JWT_SECRET = 'changeme'.repeat(5); // test-only placeholder (>=32 chars)

const crypto = require('crypto');
const http = require('http');
const path = require('path');
const { io: ioClient } = require('socket.io-client');

const ROOT = path.join(__dirname, '..');
const { createTempDb } = require('./lib/temp-db');
const { env } = require(ROOT + '/server/src/config/env');

let pass = 0;
let fail = 0;
let finished = false;
process.on('exit', (code) => {
  if (!finished && code === 0) { console.log('✗ ชุดทดสอบจบก่อนครบ'); process.exitCode = 1; }
});
const check = (name, ok, extra = '') => {
  if (ok) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' :: ' + extra : '')); }
};
const section = (t) => console.log(`\n[${t}]`);
const rid = crypto.randomBytes(4).toString('hex');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SETTLE = 250;

let port = 0;
async function call(method, url, { token } = {}) {
  const res = await fetch(`http://127.0.0.1:${port}${url}`, { method, headers: token ? { authorization: `Bearer ${token}` } : {} });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* 204 */ }
  return { status: res.status, body: json, text };
}

const sockets = [];
// ทุก event ที่ socket ได้รับถูกเก็บไว้ — ใช้พิสูจน์ว่า "ไม่ได้รับ"
function connect(token) {
  return new Promise((resolve, reject) => {
    const s = ioClient(`http://127.0.0.1:${port}`, { transports: ['websocket'], reconnection: false, auth: { token } });
    s.log = [];
    s.onAny((event, payload) => s.log.push({ event, payload }));
    s.on('connect', () => { sockets.push(s); resolve(s); });
    s.on('connect_error', reject);
  });
}
const got = (sock, event) => sock.log.filter((e) => e.event === event).map((e) => e.payload);
const clear = (...socks) => socks.forEach((s) => { s.log.length = 0; });
const emit = async (sock, event, payload) => { sock.emit(event, payload); await sleep(SETTLE); };

async function main() {
  const db = await createTempDb('block');
  const { query, closePool } = require(ROOT + '/server/src/db/pool');
  const createApp = require(ROOT + '/server/src/app');
  const createRealtimeServer = require(ROOT + '/server/src/realtime');
  const authService = require(ROOT + '/server/src/auth/authService');
  const guestUpgrade = require(ROOT + '/server/src/auth/guestUpgrade');
  const userRepository = require(ROOT + '/server/src/db/repositories/userRepository');
  const { signAuthToken } = require(ROOT + '/server/src/auth/tokens');
  const matchmaking = require(ROOT + '/server/src/game/matchmaking');
  const { releaseMode } = require(ROOT + '/server/src/config/features');
  console.log(`บล็อกผู้เล่น · โหมด ${releaseMode}`);
  env.matchmaking.size = 3;

  const server = http.createServer(createApp());
  const realtime = createRealtimeServer(server);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  port = server.address().port;

  const member = async (tag) => {
    const user = await authService.loginWithGoogle({ googleId: `blk-${tag}-${rid}`, email: `blk-${tag}-${rid}@example.test`, displayName: tag });
    return { ...user, token: signAuthToken(user) };
  };
  const guest = async (tag) => {
    const user = await authService.loginAsGuest(authService.guestDeviceHash(`${tag}-${rid}`.padEnd(64, 'a')));
    return { ...user, token: signAuthToken(user) };
  };
  const rows = async () => (await query('SELECT blocker_user_id AS a, blocked_user_id AS b FROM user_blocks ORDER BY 1, 2')).rows.map((r) => `${r.a}>${r.b}`);
  const pair = (a, b) => `${a.id}>${b.id}`;
  let seq = 0;
  const room = async (hostUser, others) => {
    const hostSock = await connect(hostUser.token);
    const out = { sock: [hostSock], pid: [`h${++seq}-${rid}`], token: [] };
    await emit(hostSock, 'createRoom', { pid: out.pid[0], mode: 'blacksheep', clueRounds: 1 });
    out.code = got(hostSock, 'roomCreated')[0].code;
    out.token.push(got(hostSock, 'roomCreated')[0].rejoinToken);
    for (const u of others) {
      const s = await connect(u.token);
      const pid = `o${++seq}-${rid}`;
      await emit(s, 'joinRoom', { code: out.code, pid });
      out.sock.push(s);
      out.pid.push(pid);
      out.token.push(got(s, 'roomJoined')[0].rejoinToken);
    }
    return out;
  };
  const leaveAll = async (r) => { for (const s of r.sock) s.close(); await sleep(SETTLE); };

  try {
    // ── 1 ──
    section('1. บล็อกในห้อง');
    const [A, B, C] = [await member('a'), await member('b'), await member('c')];
    const r1 = await room(A, [B, C]);
    const [sa, sb, sc] = r1.sock;
    check('เข้าห้อง → ทุกคนได้ blockedPlayers (ว่าง)', [sa, sb, sc].every((s) => got(s, 'blockedPlayers').length >= 1 && got(s, 'blockedPlayers').every((p) => p.pids.length === 0)), JSON.stringify([sa, sb, sc].map((s) => got(s, 'blockedPlayers'))));
    clear(sa, sb, sc);
    await emit(sa, 'blockPlayer', { targetId: r1.pid[0] });
    await emit(sa, 'blockPlayer', { targetId: 'nobody' });
    await emit(sa, 'blockPlayer', { userId: B.id });
    await emit(sa, 'blockPlayer', null);
    check('บล็อกตัวเอง · pid ที่ไม่มี · ส่งรหัสบัญชีเอง · payload ว่าง → gameError ไม่มีแถว', got(sa, 'gameError').length === 4 && (await rows()).length === 0, JSON.stringify(got(sa, 'gameError')));
    const lonely = await connect(C.token);
    await emit(lonely, 'blockPlayer', { targetId: r1.pid[1] });
    check('ไม่ได้อยู่ในห้อง → gameError', got(lonely, 'gameError').length === 1 && (await rows()).length === 0);
    clear(sa, sb, sc);
    await emit(sa, 'blockPlayer', { targetId: r1.pid[1] });
    check('บล็อกสำเร็จ → ผู้บล็อกได้ playerBlocked + blockedPlayers [pid ของ B]', got(sa, 'playerBlocked')[0]?.targetId === r1.pid[1] && JSON.stringify(got(sa, 'blockedPlayers').at(-1)?.pids) === JSON.stringify([r1.pid[1]]), JSON.stringify(sa.log));
    check('ผู้ถูกบล็อกและคนอื่นไม่ได้รับอะไรเลย', sb.log.length === 0 && sc.log.length === 0, JSON.stringify([sb.log, sc.log]));
    check('แถวบล็อกหนึ่งแถว ทิศเดียว', JSON.stringify(await rows()) === JSON.stringify([pair(A, B)]));
    await emit(sa, 'blockPlayer', { targetId: r1.pid[1] });
    check('บล็อกซ้ำ → ตอบสำเร็จ แถวเดียว', (await rows()).length === 1 && got(sa, 'gameError').length === 0);

    clear(sa, sb, sc);
    const back = await connect(A.token);
    await emit(back, 'rejoinRoom', { code: r1.code, pid: r1.pid[0], rejoinToken: r1.token[0] });
    check('กลับเข้าห้อง → ได้ blockedPlayers ของตัวเอง', JSON.stringify(got(back, 'blockedPlayers').at(-1)?.pids) === JSON.stringify([r1.pid[1]]), JSON.stringify(back.log.map((e) => e.event)));
    check('คนอื่นไม่ได้ blockedPlayers ตอนมีคนกลับเข้า', got(sb, 'blockedPlayers').length === 0 && got(sc, 'blockedPlayers').length === 0);
    await leaveAll({ sock: [sa, sb, sc, back, lonely] });

    // ห้องส่วนตัว: เข้าได้แม้มีคนที่บล็อกกัน
    const r2 = await room(B, [A]);
    check('ผู้บล็อกเข้าห้องที่มีคนถูกบล็อก → เข้าได้ และได้ pid ให้ซ่อน', got(r2.sock[1], 'roomJoined').length === 1 && JSON.stringify(got(r2.sock[1], 'blockedPlayers').at(-1)?.pids) === JSON.stringify([r2.pid[0]]), JSON.stringify(r2.sock[1].log.map((e) => e.event)));
    check('ฝั่งผู้ถูกบล็อกได้รายการว่างเสมอ', got(r2.sock[0], 'blockedPlayers').every((p) => p.pids.length === 0));
    await leaveAll(r2);

    // ห้องจากเว็บไม่มีเพดาน 12 คน — รายการต้องครบทุกที่นั่งที่บล็อกไว้ (ห้องจำลอง 30 ที่นั่ง)
    const crowd = (await query(`INSERT INTO users (account_kind, guest_device_hash, public_name)
       SELECT 'guest', 'crowd-' || $1 || n, 'guest' || nextval('guest_name_seq') FROM generate_series(1, 29) n RETURNING id`, [rid])).rows.map((x) => x.id);
    for (const id of crowd) await query('INSERT INTO user_blocks (blocker_user_id, blocked_user_id) VALUES ($1, $2)', [C.id, id]);
    const sent = [];
    const fakeSocket = { data: { user: { id: C.id }, roomCode: 'CROWD1' }, emit: (event, payload) => sent.push(payload) };
    const fakeRoom = { code: 'CROWD1', departed: new Map(), players: new Map([['me', { userId: C.id }], ...crowd.map((id, i) => [`p${i}`, { userId: id }])]), connections: new Map([['me', 's1']]) };
    await require(ROOT + '/server/src/realtime/flows/blockFlow').syncRoom({ rooms: { getRoom: () => fakeRoom }, io: { sockets: { sockets: new Map([['s1', fakeSocket]]) } } }, 'CROWD1');
    check('ห้อง 30 ที่นั่ง → blockedPlayers ครบทั้ง 29 pid', sent.length === 1 && sent[0].pids.length === 29, JSON.stringify(sent).slice(0, 200));
    await query('DELETE FROM user_blocks WHERE blocker_user_id = $1', [C.id]);

    // คนที่สามต้องได้รายการว่าง แม้ในห้องมีคู่ที่บล็อกกัน
    await query('INSERT INTO user_blocks (blocker_user_id, blocked_user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [A.id, B.id]);
    const r5 = await room(C, [A, B]);
    const lists = r5.sock.map((s) => got(s, 'blockedPlayers').map((p) => p.pids));
    check('ห้องที่มีคู่บล็อก: ผู้บล็อกได้ pid · คนที่สามและผู้ถูกบล็อกได้รายการว่างทุกครั้ง', JSON.stringify(lists[1].at(-1)) === JSON.stringify([r5.pid[2]]) && [...lists[0], ...lists[2]].every((p) => p.length === 0), JSON.stringify(lists));
    await leaveAll(r5);

    // คนที่บล็อกออกระหว่างเกม — ชื่อยังอยู่ในคำใบ้/ผล จึงต้องอยู่ในรายการแม้ผู้บล็อกโหลดหน้าใหม่
    const { ROOM_STATUS } = require(ROOT + '/server/src/game/constants');
    const rooms = realtime.ctx.rooms;
    const [D, V6] = [await member('gone-d'), await member('gone-v')];
    const r6 = await room(C, [V6, D, B]);
    const [, sa6, sd6] = r6.sock;
    await emit(sa6, 'blockPlayer', { targetId: r6.pid[2] });
    const dName = got(sa6, 'roomJoined')[0].players.length && rooms.getRoom(r6.code).nicknameOf(r6.pid[2]);
    const live = rooms.getRoom(r6.code);
    Object.assign(live, { status: ROOM_STATUS.CLUE, turnOrder: [...r6.pid], blacksheepId: r6.pid[0], entityPair: { category: 'หมวด', majorityWord: 'คำหนึ่ง', blacksheepWord: 'คำสอง' } });
    check('คนที่บล็อกยังอยู่ในห้อง → nicknames มีชื่อในห้องของเขาคู่กับ pid', JSON.stringify(got(sa6, 'blockedPlayers').at(-1)) === JSON.stringify({ pids: [r6.pid[2]], nicknames: [dName] }), JSON.stringify(got(sa6, 'blockedPlayers').at(-1)));
    live.clues.push({ id: r6.pid[2], nickname: dName, clue: 'คำใบ้ของคนที่จะออก', skipped: false });
    sd6.emit('leaveRoom');
    await sleep(SETTLE);
    check('fixture: D ออกแล้ว รอบยังเล่นต่อ', !live.has(r6.pid[2]) && live.status === ROOM_STATUS.CLUE);
    const reload = async (i, user) => {
      const sock = await connect(user.token);
      await emit(sock, 'rejoinRoom', { code: r6.code, pid: r6.pid[i], rejoinToken: r6.token[i] });
      r6.sock.push(sock);
      return { sock, list: got(sock, 'blockedPlayers').at(-1), rejoined: got(sock, 'rejoined')[0] };
    };
    const again = await reload(1, V6);
    check('โหลดหน้าใหม่ → คำใบ้เก่าของคนที่ออกยังมา และรายการมีทั้ง pid และชื่อของเขา', again.rejoined?.clues?.[0]?.id === r6.pid[2] && JSON.stringify(again.list?.pids) === JSON.stringify([r6.pid[2]]) && JSON.stringify(again.list?.nicknames) === JSON.stringify([dName]), JSON.stringify([again.list, again.rejoined?.clues]));
    const third = await reload(3, B);
    check('คนที่ไม่ได้บล็อกไม่ได้ pid หรือชื่อของคนที่ออก', third.list?.pids.length === 0 && third.list?.nicknames.length === 0, JSON.stringify(third.list));
    check('รายการไม่พารหัสบัญชีออกไป', again.list && Object.keys(again.list).sort().join() === 'nicknames,pids');

    // รอบใหม่ (ต่อจากเฉลย) และกลับห้องรอ = ไม่มีข้อมูลที่อ้างชื่อเขาแล้ว
    live.status = ROOM_STATUS.REVEAL;
    await rooms.continueToNextRound(r6.code).catch(() => {}); // คลังคำในฐานเทสต์ยังว่าง → เริ่มไม่สำเร็จ
    check('เริ่มรอบใหม่ไม่สำเร็จ → ยังจำคนที่ออก', live.status === ROOM_STATUS.REVEAL && live.departed.size === 1, JSON.stringify([live.status, live.departed.size]));
    const words = [];
    for (const tag of ['a', 'b']) words.push((await query("INSERT INTO entities (entity_type, name_en, name_th, category) VALUES ('player', $1, $1, 'qa') RETURNING id", [`qa-block-${tag}-${rid}`])).rows[0].id);
    await query('INSERT INTO entity_pairs (entity_a_id, entity_b_id) VALUES ($1, $2)', words);
    await rooms.continueToNextRound(r6.code);
    check('เริ่มรอบใหม่สำเร็จ → ลืมคนของรอบก่อน', live.status === ROOM_STATUS.CLUE && live.departed.size === 0, JSON.stringify([live.status, live.departed.size]));
    rooms.backToLobby(r6.code);
    const lobby = await reload(1, V6);
    check('กลับห้องรอแล้ว → รายการไม่มีคนที่ออก', lobby.list?.pids.length === 0 && live.departed.size === 0, JSON.stringify(lobby.list));
    // เข้า-ออกในห้องรอไม่สะสม
    const E6 = await member('lobby-e');
    const se = await connect(E6.token);
    await emit(se, 'joinRoom', { code: r6.code, pid: `e6-${rid}` });
    se.emit('leaveRoom');
    await sleep(SETTLE);
    check('ออกจากห้องรอ → ไม่ถูกจำ', live.departed.size === 0 && got(se, 'roomJoined').length === 1);
    // คนใหม่ใช้ชื่อเดียวกับคนที่บล็อกและออกไปแล้ว → ต้องไม่ถูกซ่อน
    const F6 = await member('same-name');
    await query('UPDATE users SET public_name = $2 WHERE id = $1', [D.id, `old-${rid}`]);
    await query('UPDATE users SET public_name = $2 WHERE id = $1', [F6.id, dName]);
    const sf = await connect(F6.token);
    clear(lobby.sock);
    await emit(sf, 'joinRoom', { code: r6.code, pid: `f6-${rid}` });
    check('คนใหม่ชื่อเดียวกับคนที่ออกไป → ไม่อยู่ใน pids หรือ nicknames ของผู้บล็อก', got(sf, 'roomJoined')[0]?.nickname === dName && JSON.stringify(got(lobby.sock, 'blockedPlayers').at(-1)) === JSON.stringify({ pids: [], nicknames: [] }), JSON.stringify([got(sf, 'roomJoined')[0]?.nickname, got(lobby.sock, 'blockedPlayers')]));
    await leaveAll({ sock: [...r6.sock, se, sf] });
    await query('DELETE FROM user_blocks WHERE blocker_user_id = $1', [V6.id]);

    // ── 2 ──
    section('2. รายการบล็อก · เลิกบล็อก');
    const listA = await call('GET', '/api/blocks', { token: A.token });
    check('GET /api/blocks → [{ userId, publicName, avatar }]', listA.status === 200 && listA.body.length === 1 && listA.body[0].userId === Number(B.id) && listA.body[0].publicName === B.public_name && Boolean(listA.body[0].avatar) && !listA.text.includes('@'), listA.text);
    check('ของคนอื่นไม่เห็น (B ว่าง) · ไม่มี token 401', (await call('GET', '/api/blocks', { token: B.token })).body.length === 0 && (await call('GET', '/api/blocks')).status === 401);
    await call('DELETE', `/api/blocks/${A.id}`, { token: B.token });
    check('ผู้ถูกบล็อกลบแถวของผู้บล็อกไม่ได้', JSON.stringify(await rows()) === JSON.stringify([pair(A, B)]));
    await call('DELETE', `/api/blocks/${B.id}`, { token: C.token });
    check('บัญชีที่สามลบไม่ได้', (await rows()).length === 1);
    check('รหัสผิดรูป → 400', (await call('DELETE', '/api/blocks/abc', { token: A.token })).status === 400);
    const removed = await call('DELETE', `/api/blocks/${B.id}`, { token: A.token });
    check('เจ้าของลบ → 204 · ลบซ้ำ → 204', removed.status === 204 && (await rows()).length === 0 && (await call('DELETE', `/api/blocks/${B.id}`, { token: A.token })).status === 204);

    // ── 3 ──
    section('3. คิวไม่จับคู่คนที่บล็อกกัน');
    const block = async (a, b) => query('INSERT INTO user_blocks (blocker_user_id, blocked_user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [a.id, b.id]);
    const queueIds = () => matchmaking.snapshot().map((q) => String(q.userId));
    const join = async (user, tag) => {
      const s = await connect(user.token);
      await emit(s, 'joinQueue', { pid: `q${++seq}-${tag}-${rid}` });
      return s;
    };
    const drain = async (socks) => { for (const s of socks) s.close(); await sleep(SETTLE); };
    for (const [label, blockerFirst] of [['ผู้บล็อกเข้าคิวก่อน', true], ['ผู้ถูกบล็อกเข้าคิวก่อน', false]]) {
      const [P, Q, R, S] = [await member(`p${seq}`), await member(`q${seq}`), await member(`r${seq}`), await member(`s${seq}`)];
      await block(P, Q);
      const [first, second] = blockerFirst ? [P, Q] : [Q, P];
      const s1 = await join(first, 'x');
      const s2 = await join(second, 'y');
      const s3 = await join(R, 'z');
      check(`${label}: ครบ 3 แต่มีคู่บล็อก → ยังไม่จับ · ตัวเลขรอไม่เกิน needed-1`, queueIds().length === 3 && [s1, s2, s3].every((s) => got(s, 'matchFound').length === 0 && got(s, 'queueUpdate').every((u) => u.waiting <= 2 && u.position <= 2)), JSON.stringify(got(s3, 'queueUpdate')));
      const s4 = await join(S, 'w');
      await sleep(SETTLE);
      check(`${label}: คนที่สี่เข้า → จับ คนแรก + R + S · คนที่สองยังรอ`, got(s1, 'matchFound').length === 1 && got(s3, 'matchFound').length === 1 && got(s4, 'matchFound').length === 1 && got(s2, 'matchFound').length === 0 && JSON.stringify(queueIds()) === JSON.stringify([String(second.id)]), JSON.stringify([queueIds(), s2.log.map((e) => e.event)]));
      await drain([s1, s2, s3, s4]);
      check(`${label}: ปิด socket แล้วคิวว่าง`, queueIds().length === 0);
    }

    // สองชั้นตรวจแยกกัน: รายการจากฐานมีทั้งสองทิศ · ตัวจับคู่ดูรายการของทั้งสองฝั่ง
    const blocks = require(ROOT + '/server/src/db/repositories/blockRepository');
    const [D1, D2] = [await member('dir1'), await member('dir2')];
    await block(D1, D2);
    check('relatedIds เห็นกันทั้งสองทิศ', (await blocks.relatedIds(D1.id)).has(String(D2.id)) && (await blocks.relatedIds(D2.id)).has(String(D1.id)));
    for (const [label, holder] of [['คนที่เข้าก่อนถือรายการ', 0], ['คนที่เข้าทีหลังถือรายการ', 1]]) {
      const ids = ['901', '902', '903'];
      const entry = (i) => ({ userId: ids[i], pid: `unit-${i}`, socketId: `unit-${i}`, publicName: 'u', avatar: null, excluded: new Set(i === holder ? [ids[1 - holder]] : []) });
      const results = [0, 1, 2].map((i) => matchmaking.enqueue(entry(i)));
      check(`${label}ฝั่งเดียว → ไม่จับคู่`, results.every((x) => x === null));
      for (const id of ids) matchmaking.dequeueByUser(id);
    }

    // เลิกบล็อกระหว่างรอ → จับได้ทันที
    const [U, V, W] = [await member('u'), await member('v'), await member('w')];
    await block(U, V);
    const waiting = [await join(U, 'u'), await join(V, 'v'), await join(W, 'w')];
    check('fixture: สามคนรอเพราะบล็อก', queueIds().length === 3);
    await call('DELETE', `/api/blocks/${V.id}`, { token: U.token });
    await sleep(SETTLE * 2);
    check('เลิกบล็อก → เกมเริ่มเลย ไม่ต้องรอคนใหม่', waiting.every((s) => got(s, 'matchFound').length === 1) && queueIds().length === 0, JSON.stringify([queueIds(), waiting.map((s) => s.log.map((e) => e.event))]));
    await drain(waiting);

    // คนหัวคิวบล็อกไว้หลายคน — คนที่เหลือต้องจับกันได้ ไม่ค้างหลังคนหัวคิว
    const [H, I, J, K] = [await member('hd'), await member('i'), await member('j'), await member('k')];
    await block(H, I);
    await block(H, J);
    const line = [await join(H, 'h'), await join(I, 'i'), await join(J, 'j'), await join(K, 'k')];
    await sleep(SETTLE);
    check('หัวคิวจับกับใครครบสามไม่ได้ → สามคนข้างหลังจับกันเอง หัวคิวยังรอ', [1, 2, 3].every((i) => got(line[i], 'matchFound').length === 1) && got(line[0], 'matchFound').length === 0 && JSON.stringify(queueIds()) === JSON.stringify([String(H.id)]), JSON.stringify([queueIds(), line.map((s) => got(s, 'matchFound').length)]));
    await drain(line);

    // บล็อกเกิดขึ้นขณะทั้งสองฝั่งกำลังอ่านรายการก่อนเข้าคิว (ยังไม่มีแถวในคิวให้อัปเดต) — ต้องอ่านใหม่
    const [L, N, T] = [await member('l'), await member('n'), await member('t')];
    const blockRepository = require(ROOT + '/server/src/db/repositories/blockRepository');
    const blockNotifier = require(ROOT + '/server/src/realtime/blockNotifier');
    const realRelated = blockRepository.relatedIds;
    let release;
    const gate = new Promise((r) => { release = r; });
    let held = 0;
    blockRepository.relatedIds = async (userId) => {
      const result = await realRelated(userId); // อ่านก่อนมีการบล็อก = ค่าเก่า
      if (held < 2 && [String(L.id), String(N.id)].includes(String(userId))) { held += 1; await gate; }
      return result;
    };
    const racing = [await join(L, 'l'), await join(N, 'n')];
    check('fixture: สองคนค้างอยู่ระหว่างอ่าน ยังไม่เข้าคิว', held === 2 && queueIds().length === 0);
    await block(L, N);
    await blockNotifier.afterBlockChange(L.id, N.id);
    release();
    await sleep(SETTLE);
    racing.push(await join(T, 't'));
    await sleep(SETTLE);
    blockRepository.relatedIds = realRelated;
    check('บล็อกระหว่างอ่าน → อ่านใหม่ ไม่ถูกจับคู่กัน', queueIds().length === 3 && racing.every((s) => got(s, 'matchFound').length === 0), JSON.stringify([queueIds(), racing.map((s) => got(s, 'matchFound').length)]));
    await drain(racing);

    // security #72: การบล็อกของคนอื่น (หรือคำสั่งที่ไม่เปลี่ยนแถว) ต้องไม่ทำให้ใครต้องอ่านรายการใหม่
    const [U7, W7, X7] = [await member('u72'), await member('w72'), await member('x72')];
    const blocksRepo = require(ROOT + '/server/src/db/repositories/blockRepository');
    const notifier = require(ROOT + '/server/src/realtime/blockNotifier');
    const epochs = () => [U7, W7, X7].map((m) => matchmaking.blockEpoch(m.id)).join();
    const start = epochs();
    const del = (user, id) => call('DELETE', `/api/blocks/${id}`, { token: user.token });
    await del(W7, X7.id);
    check('เลิกบล็อกที่ไม่มีแถว → ไม่นับว่ารายการเปลี่ยน', epochs() === start, `${start} → ${epochs()}`);
    const r7 = await room(W7, [X7, U7]);
    await emit(r7.sock[0], 'blockPlayer', { targetId: r7.pid[1] });
    const once = epochs();
    check('บล็อกใหม่ → ขยับเฉพาะผู้บล็อกกับผู้ถูกบล็อก', matchmaking.blockEpoch(U7.id) === 0 && matchmaking.blockEpoch(W7.id) > 0 && matchmaking.blockEpoch(X7.id) > 0, once);
    clear(...r7.sock);
    await emit(r7.sock[0], 'blockPlayer', { targetId: r7.pid[1] });
    check('บล็อกซ้ำ → ยังตอบผู้บล็อกครบ แต่ไม่นับว่าเปลี่ยน', epochs() === once && got(r7.sock[0], 'playerBlocked').length === 1 && got(r7.sock[0], 'blockedPlayers').length === 1, epochs());
    await del(W7, X7.id);
    check('เลิกบล็อกที่มีแถว → นับ', epochs() !== once);
    await leaveAll(r7);

    // คนอื่นยิงบล็อก/เลิกบล็อกตลอดเวลาที่เรากำลังอ่าน → เรายังเข้าคิวได้ในรอบแรก
    const realRead = blocksRepo.relatedIds;
    let reads = 0;
    blocksRepo.relatedIds = async (userId) => {
      if (String(userId) === String(U7.id)) {
        reads += 1;
        await notifier.afterBlockChange(W7.id, X7.id);
      }
      return realRead(userId);
    };
    const uSock = await join(U7, 'u72');
    await sleep(SETTLE);
    check('การบล็อกของคนอื่นไม่ทำให้ joinQueue ค้าง: อ่านรอบเดียวแล้วเข้าคิว', reads === 1 && queueIds().includes(String(U7.id)), JSON.stringify([reads, queueIds()]));
    await drain([uSock]);

    // รายการของตัวเองเปลี่ยนทุกรอบที่อ่าน → หยุดที่เพดาน ไม่วนไม่จบ และไม่เข้าคิวด้วยรายการเก่า
    reads = 0;
    blocksRepo.relatedIds = async (userId) => {
      if (String(userId) === String(U7.id)) {
        reads += 1;
        if (reads <= 20) matchmaking.bumpBlockEpoch(U7.id); // หยุดปั่นที่ 20 เพื่อให้เทสต์จบแม้โค้ดวนไม่จำกัด
      }
      return realRead(userId);
    };
    const stuck = await join(U7, 'u72b');
    await sleep(SETTLE);
    check('รายการของตัวเองเปลี่ยนไม่หยุด → อ่านไม่เกิน 3 รอบ ได้ gameError ไม่เข้าคิว', reads === 3 && got(stuck, 'gameError').length === 1 && !queueIds().includes(String(U7.id)), JSON.stringify([reads, got(stuck, 'gameError'), queueIds()]));
    blocksRepo.relatedIds = realRead;
    await drain([stuck]);

    // บล็อกจาก socket ในห้อง ขณะอีก socket ของบัญชีเดียวกันรอคิว
    const [X, Y, Z] = [await member('x'), await member('y'), await member('z')];
    const r3 = await room(X, [Y]);
    const qx = await join(X, 'x');
    const qy = await join(Y, 'y');
    check('fixture: X กับ Y รอคิวอยู่', queueIds().length === 2);
    await emit(r3.sock[0], 'blockPlayer', { targetId: r3.pid[1] });
    const qz = await join(Z, 'z');
    check('บล็อกระหว่างอยู่ในคิว → ชุดที่ถืออยู่ถูกอัปเดต ไม่จับคู่', queueIds().length === 3 && got(qz, 'matchFound').length === 0 && got(qy, 'matchFound').length === 0, JSON.stringify(queueIds()));
    await drain([qx, qy, qz]);
    await leaveAll(r3);

    // ── 4 ──
    section('4. รวม guest — บล็อกย้ายตาม');
    const G = await guest('g');
    const [M, other, hater] = [await member('m'), await member('other'), await member('hater')];
    await block(G, other);
    await block(hater, G);
    await block(G, M);
    await block(M, G);
    const r4 = await room(hater, [G]);
    check('fixture: hater เห็น pid ของ guest ให้ซ่อน', JSON.stringify(got(r4.sock[0], 'blockedPlayers').at(-1)?.pids) === JSON.stringify([r4.pid[1]]));
    await query('DELETE FROM user_blocks WHERE (blocker_user_id = $1 AND blocked_user_id = $2) OR (blocker_user_id = $2 AND blocked_user_id = $1)', [G.id, M.id]);
    await block(G, M);
    await guestUpgrade.mergeGuestIntoMember(await userRepository.findById(G.id), await userRepository.findById(M.id));
    const after = await rows();
    check('บล็อกของ guest และที่คนอื่นบล็อก guest ย้ายมาที่สมาชิก · แถวที่จะกลายเป็นบล็อกตัวเองถูกทิ้ง', after.includes(pair(M, other)) && after.includes(pair(hater, M)) && !after.some((x) => x.split('>').includes(String(G.id))) && !after.includes(pair(M, M)), after.join(' '));
    clear(r4.sock[0]);
    await emit(r4.sock[0], 'blockPlayer', { targetId: r4.pid[1] });
    check('บล็อกที่นั่งของ guest ที่รวมแล้ว = บล็อกบัญชีปลายทาง (แถวเดิม ไม่เพิ่ม) · ยังซ่อน pid เดิม', JSON.stringify(await rows()) === JSON.stringify(after) && JSON.stringify(got(r4.sock[0], 'blockedPlayers').at(-1)?.pids) === JSON.stringify([r4.pid[1]]), JSON.stringify(r4.sock[0].log));
    await leaveAll(r4);
  } finally {
    for (const s of sockets) s.close();
    realtime.io.close();
    server.close();
    await closePool();
    await db.drop();
  }
}

main()
  .catch((err) => { fail++; console.log('  FAIL error ที่ไม่คาด :: ' + err.stack); })
  .finally(() => {
    finished = true;
    console.log(`\nผ่าน ${pass} · ไม่ผ่าน ${fail}`);
    process.exit(fail === 0 ? 0 : 1);
  });

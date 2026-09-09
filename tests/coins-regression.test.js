// QA 2026-09-09 — regression ของเส้นเหรียญ/ตั๋ว/บัตรผ่าน + เกมเต็มรอบ
// รันผ่านชั้น socket ที่รอบนี้เพิ่ง "ใส่ด่านความถี่" ไว้ข้างหน้าทุก event → พิสูจน์ว่าเส้นเดิมไม่พัง
// ต้องมี Postgres จริง (ใช้ .env ของเครื่อง)
process.env.AD_REWARD_MIN_WATCH_SECONDS = '1';
process.env.AD_REWARD_COOLDOWN_SECONDS = '1';
process.env.AD_REWARD_DAILY_CAP = '3';

const http = require('http');
const ROOT = require('path').join(__dirname, '..');
const { io: ioClient } = require('socket.io-client');
const createApp = require(ROOT + '/server/src/app');
const createRealtimeServer = require(ROOT + '/server/src/realtime');
const { query, closePool } = require(ROOT + '/server/src/db/pool');
const authService = require(ROOT + '/server/src/auth/authService');
const { signAuthToken } = require(ROOT + '/server/src/auth/tokens');
const { env } = require(ROOT + '/server/src/config/env');

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => {
  if (ok) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' :: ' + extra : '')); }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rid = Math.random().toString(36).slice(2, 8);

function connect(port, cookie) {
  return new Promise((resolve, reject) => {
    const s = ioClient(`http://127.0.0.1:${port}`, {
      transports: ['websocket'], reconnection: false,
      extraHeaders: cookie ? { Cookie: cookie } : {},
    });
    s.eventCounter = 0;
    const rawEmit = s.emit.bind(s);
    s.emit = (...args) => { s.eventCounter += 1; return rawEmit(...args); };
    s.on('connect', () => resolve(s));
    s.on('connect_error', reject);
  });
}
function once(sock, event, timeoutMs = 4000) {
  return new Promise((resolve) => {
    const t = setTimeout(() => { sock.off(event, h); resolve({ __timeout: true }); }, timeoutMs);
    const h = (payload) => { clearTimeout(t); sock.off(event, h); resolve(payload); };
    sock.on(event, h);
  });
}
// รอ event ที่มาถึงก่อนได้ ระหว่างหลายชนิด
function race(sock, events, timeoutMs = 4000) {
  return new Promise((resolve) => {
    const hs = [];
    const t = setTimeout(() => { cleanup(); resolve({ event: '__timeout' }); }, timeoutMs);
    const cleanup = () => hs.forEach(([e, h]) => sock.off(e, h));
    for (const e of events) {
      const h = (payload) => { clearTimeout(t); cleanup(); resolve({ event: e, payload }); };
      hs.push([e, h]);
      sock.on(e, h);
    }
  });
}
async function post(port, path, body, cookie) {
  const res = await fetch(`http://127.0.0.1:${port}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
    body: JSON.stringify(body || {}),
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}

const createdUserIds = [];
const createdPids = [];
// เดิมมี TEST_NICKNAMES ไว้ลบแถวใน players ตอน cleanup — ตารางนั้นถูกยกเลิกแล้ว และสถิติฤดูกาล
// ถูกลบตาม users เองด้วย ON DELETE CASCADE จึงไม่มีอะไรต้องเก็บกวาดด้วยชื่อเล่นอีก

(async () => {
  const server = http.createServer(createApp());
  createRealtimeServer(server);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  console.log('server ที่ port', port, '| roomCost =', env.coins.roomCost, '| signupBonus =', env.coins.signupBonus);

  // ── 1) สมัครสมาชิก + โบนัส ───────────────────────────────────────────────
  console.log('\n[1] สมัครสมาชิก + โบนัสแรกเข้า');
  const user = await authService.loginWithGoogle({
    googleId: `qa-${rid}`, email: `qa-${rid}@example.test`, displayName: `QA ${rid}`,
  });
  createdUserIds.push(user.id);
  check('บัญชีใหม่ได้โบนัสเท่าค่าคอนฟิก', Number(user.coin_balance) === env.coins.signupBonus, `ได้ ${user.coin_balance}`);
  const bonusRow = await query("select amount from coin_transactions where user_id=$1 and reason='signup_bonus'", [user.id]);
  check('มีบรรทัดสมุดบัญชี signup_bonus', bonusRow.rowCount === 1 && Number(bonusRow.rows[0].amount) === env.coins.signupBonus, JSON.stringify(bonusRow.rows));

  const cookie = `fbs_session=${signAuthToken(user)}`;

  // ── 2) สมาชิกสร้างห้อง = เสียเหรียญจริง (ผ่านด่านความถี่ใหม่) ──────────────
  console.log('\n[2] สมาชิกสร้างห้อง — หักเหรียญ');
  const host = await connect(port, cookie);
  const hostPid = `qa-host-${rid}`; createdPids.push(hostPid);
  host.emit('createRoom', { nickname: 'เจ้าบ้าน', pid: hostPid, mode: 'blacksheep', clueRounds: 1 });
  const created = await race(host, ['roomCreated', 'gameError']);
  check('สร้างห้องสำเร็จ (packet ไม่ถูกด่านความถี่กิน)', created.event === 'roomCreated', JSON.stringify(created));
  const roomCode = created.payload?.code;
  check('coinBalance ที่ส่งกลับ = โบนัส - ค่าห้อง', created.payload?.coinBalance === env.coins.signupBonus - env.coins.roomCost, `ได้ ${created.payload?.coinBalance}`);
  const debitRow = await query("select amount from coin_transactions where user_id=$1 and reason='room_create'", [user.id]);
  check('มีบรรทัดสมุดบัญชี room_create ติดลบ', debitRow.rowCount === 1 && Number(debitRow.rows[0].amount) === -env.coins.roomCost, JSON.stringify(debitRow.rows));

  // ── 3) เหรียญไม่พอ → สร้างห้องไม่ได้ ────────────────────────────────────
  console.log('\n[3] เหรียญไม่พอ');
  const poorSock = await connect(port, cookie);
  poorSock.emit('createRoom', { nickname: 'เจ้าบ้าน2', pid: `qa-host2-${rid}`, mode: 'blacksheep', clueRounds: 1 });
  const poor = await race(poorSock, ['roomCreated', 'gameError']);
  check('เหรียญไม่พอถูกปฏิเสธ (ไม่ใช่ข้อความของด่านความถี่)', poor.event === 'gameError' && !/ถี่เกินไป/.test(poor.payload?.message || ''), JSON.stringify(poor));
  poorSock.close();

  // ── 4) guest ไม่มีบัตรผ่าน → สร้างห้องไม่ได้ ────────────────────────────
  console.log('\n[4] guest ไม่มีบัตรผ่าน');
  const g1 = await connect(port);
  const g1pid = `qa-g1-${rid}`; createdPids.push(g1pid);
  g1.emit('createRoom', { nickname: 'แขกหนึ่ง', pid: g1pid, mode: 'blacksheep', clueRounds: 1 });
  const noPass = await race(g1, ['roomCreated', 'gameError']);
  check('guest ไม่มีบัตรผ่านสร้างห้องไม่ได้', noPass.event === 'gameError' && !/ถี่เกินไป/.test(noPass.payload?.message || ''), JSON.stringify(noPass));

  // ── 5) guest: ตั๋ว → กดเร็วไป → ครบเวลา → ได้บัตรผ่าน ────────────────────
  console.log('\n[5] guest แลกบัตรผ่านจากโฆษณา');
  const t1 = await post(port, '/api/ads/guest-room/ticket', { pid: g1pid });
  check('ขอตั๋วได้โดยไม่ต้องล็อกอิน', t1.status === 200 && typeof t1.body?.ticket === 'string', JSON.stringify(t1));
  const early = await post(port, '/api/ads/guest-room/claim', { pid: g1pid, ticket: t1.body?.ticket });
  check('กดรับก่อนครบเวลาดูขั้นต่ำ → ปฏิเสธ', early.status >= 400, JSON.stringify(early));
  await sleep(1400);
  const claim1 = await post(port, '/api/ads/guest-room/claim', { pid: g1pid, ticket: t1.body?.ticket });
  check('ครบเวลาแล้วได้บัตรผ่าน', claim1.status === 200 && typeof claim1.body?.pass === 'string', JSON.stringify(claim1));
  const reuse = await post(port, '/api/ads/guest-room/claim', { pid: g1pid, ticket: t1.body?.ticket });
  check('ตั๋วใบเดิมใช้ซ้ำไม่ได้', reuse.status >= 400, JSON.stringify(reuse));
  const forged = await post(port, '/api/ads/guest-room/claim', { pid: g1pid, ticket: 'a'.repeat(48) });
  check('ตั๋วปลอมใช้ไม่ได้', forged.status >= 400, JSON.stringify(forged));
  const memberOnGuestRoute = await post(port, '/api/ads/guest-room/ticket', { pid: g1pid }, cookie);
  check('สมาชิกยิงทางของ guest → ถูกปฏิเสธ (กันเลี่ยงจ่ายเหรียญ)', memberOnGuestRoute.status === 400, JSON.stringify(memberOnGuestRoute));

  // ── 6) guest ใช้บัตรผ่านสร้างห้อง + ใช้ซ้ำไม่ได้ + ทิ้งห้องได้คืน ────────
  console.log('\n[6] guest ใช้บัตรผ่านสร้างห้อง');
  const pass1 = claim1.body?.pass;
  g1.emit('createRoom', { nickname: 'แขกหนึ่ง', pid: g1pid, mode: 'blacksheep', clueRounds: 1, roomPass: pass1 });
  const gCreated = await race(g1, ['roomCreated', 'gameError']);
  check('guest มีบัตรผ่าน → สร้างห้องได้', gCreated.event === 'roomCreated', JSON.stringify(gCreated));
  check('coinBalance ของ guest เป็น null', gCreated.payload?.coinBalance === null, String(gCreated.payload?.coinBalance));

  const restored = once(g1, 'guestPassRestored', 3000);
  g1.emit('leaveRoom');
  const restoredPayload = await restored;
  check('ทิ้งห้องก่อนเริ่มเกม → ได้บัตรผ่านคืน', !restoredPayload.__timeout && typeof restoredPayload.pass === 'string', JSON.stringify(restoredPayload));
  await sleep(200);
  const roomGone = await query('select 1'); // keep-alive
  check('DB ยังตอบปกติหลังทิ้งห้อง', roomGone.rowCount === 1);

  g1.emit('createRoom', { nickname: 'แขกหนึ่ง', pid: g1pid, mode: 'blacksheep', clueRounds: 1, roomPass: pass1 });
  const staleReuse = await race(g1, ['roomCreated', 'gameError']);
  check('บัตรผ่านใบเดิม (ก่อนคืน) ใช้ซ้ำไม่ได้', staleReuse.event === 'gameError', JSON.stringify(staleReuse));
  g1.emit('createRoom', { nickname: 'แขกหนึ่ง', pid: g1pid, mode: 'blacksheep', clueRounds: 1, roomPass: restoredPayload.pass });
  const reCreated = await race(g1, ['roomCreated', 'gameError']);
  check('บัตรผ่านใบใหม่ที่คืนมา ใช้สร้างห้องได้จริง', reCreated.event === 'roomCreated', JSON.stringify(reCreated));
  if (reCreated.event === 'roomCreated') { g1.emit('leaveRoom'); await sleep(200); }

  // ── 7) สมาชิกดูโฆษณาได้เหรียญ + โควตา/cooldown ──────────────────────────
  console.log('\n[7] สมาชิกดูโฆษณาได้เหรียญ');
  const before = await query('select coin_balance from users where id=$1', [user.id]);
  const mt = await post(port, '/api/ads/rewarded/ticket', {}, cookie);
  check('สมาชิกขอตั๋วได้', mt.status === 200 && typeof mt.body?.ticket === 'string', JSON.stringify(mt));
  const mEarly = await post(port, '/api/ads/rewarded/claim', { ticket: mt.body?.ticket }, cookie);
  check('กดก่อนครบเวลา → ปฏิเสธ', mEarly.status >= 400, JSON.stringify(mEarly));
  await sleep(1400);
  const mClaim = await post(port, '/api/ads/rewarded/claim', { ticket: mt.body?.ticket }, cookie);
  check('ครบเวลา → ได้เหรียญ', mClaim.status === 200, JSON.stringify(mClaim));
  const after = await query('select coin_balance from users where id=$1', [user.id]);
  check('ยอดเหรียญเพิ่มขึ้นเท่ารางวัล', Number(after.rows[0].coin_balance) === Number(before.rows[0].coin_balance) + env.coins.adReward,
    `${before.rows[0].coin_balance} -> ${after.rows[0].coin_balance}`);
  const adRow = await query("select count(*)::int c from coin_transactions where user_id=$1 and reason='ad_reward'", [user.id]);
  check('มีบรรทัดสมุดบัญชี ad_reward', adRow.rows[0].c === 1, JSON.stringify(adRow.rows));
  const mReuse = await post(port, '/api/ads/rewarded/claim', { ticket: mt.body?.ticket }, cookie);
  check('ตั๋วสมาชิกใบเดิมใช้ซ้ำไม่ได้', mReuse.status >= 400, JSON.stringify(mReuse));
  const anon = await post(port, '/api/ads/rewarded/ticket', {});
  check('ขอตั๋วสมาชิกโดยไม่ล็อกอิน → 401', anon.status === 401, JSON.stringify(anon));

  // ── 8) /api/wallet ───────────────────────────────────────────────────────
  console.log('\n[8] กระเป๋าเหรียญ');
  const walletRes = await fetch(`http://127.0.0.1:${port}/api/wallet`, { headers: { Cookie: cookie } });
  const wallet = await walletRes.json().catch(() => null);
  check('/api/wallet ตอบยอดตรงกับ DB', walletRes.status === 200 && Number(wallet?.coins ?? wallet?.balance) === Number(after.rows[0].coin_balance), JSON.stringify(wallet));
  const walletAnon = await fetch(`http://127.0.0.1:${port}/api/wallet`);
  check('/api/wallet ไม่ล็อกอิน → 401', walletAnon.status === 401, String(walletAnon.status));

  // ── 9) เล่นแกะดำครบรอบผ่านด่านความถี่ ────────────────────────────────────
  console.log('\n[9] เล่นแกะดำครบรอบ (3 คน) ผ่านด่านความถี่');
  const p2 = await connect(port); const p2pid = `qa-p2-${rid}`; createdPids.push(p2pid);
  const p3 = await connect(port); const p3pid = `qa-p3-${rid}`; createdPids.push(p3pid);
  p2.emit('joinRoom', { code: roomCode, nickname: 'ผู้เล่นสอง', pid: p2pid });
  const j2 = await race(p2, ['roomJoined', 'gameError']);
  p3.emit('joinRoom', { code: roomCode, nickname: 'ผู้เล่นสาม', pid: p3pid });
  const j3 = await race(p3, ['roomJoined', 'gameError']);
  check('ผู้เล่นเข้าห้องได้ทั้งสองคน', j2.event === 'roomJoined' && j3.event === 'roomJoined', `${j2.event}/${j3.event}`);

  const socks = { [hostPid]: host, [p2pid]: p2, [p3pid]: p3 };
  const started = {};
  const startedPromises = Object.entries(socks).map(([pid, s]) => once(s, 'gameStarted', 5000).then((p) => { started[pid] = p; }));
  host.emit('startRound');
  await Promise.all(startedPromises);
  check('ทุกคนได้ gameStarted', Object.keys(started).length === 3 && Object.values(started).every((p) => p && !p.__timeout && p.yourWord), JSON.stringify(Object.values(started).map((p) => p?.yourWord)));
  const words = Object.values(started).map((p) => p.yourWord);
  const distinct = new Set(words);
  check('คำที่แจกมีสองแบบ (แกะดำได้คำต่างจากคนหมู่มาก)', distinct.size === 2, JSON.stringify(words));

  // ให้คำใบ้ตามลำดับตาจนจบเฟส
  let turn = started[hostPid].currentTurnId;
  const cluePhase = once(host, 'cluePhaseComplete', 8000);
  for (let i = 0; i < 6 && turn; i++) {
    const s = socks[turn];
    const nextTurn = new Promise((resolve) => {
      const h = (p) => { host.off('clueSubmitted', h); resolve(p.currentTurnId); };
      host.on('clueSubmitted', h);
      setTimeout(() => { host.off('clueSubmitted', h); resolve(null); }, 2500);
    });
    s.emit('submitClue', `ใบ้${i}`);
    turn = await nextTurn;
    if (!turn) break;
  }
  const cp = await cluePhase;
  check('จบเฟสให้คำใบ้ (cluePhaseComplete)', !cp.__timeout && Array.isArray(cp.clues), JSON.stringify(cp).slice(0, 160));

  const target = p3pid;
  const resultP = race(host, ['roundResult', 'votingInconclusive'], 8000);
  host.emit('submitVote', target); p2.emit('submitVote', target); p3.emit('submitVote', p2pid); // โหวตตัวเองไม่ได้ตามกติกา
  const res = await resultP;
  check('ประกาศผลรอบได้ (roundResult)', res.event === 'roundResult', JSON.stringify(res).slice(0, 200));
  check('ผลรอบบอกคำของทั้งสองฝั่ง', Boolean(res.payload?.majorityWord && res.payload?.blacksheepWord), JSON.stringify(res.payload || {}).slice(0, 200));

  console.log(`  [วัดจริง] จำนวน event ที่ผู้เล่นหนึ่งคนยิงตลอดเกม: host=${host.eventCounter}, p2=${p2.eventCounter}, p3=${p3.eventCounter} (เพดานต่อการเชื่อมต่อ = 120/นาที)`);
  check('เกมจริงยิง event ต่ำกว่าเพดาน 120/นาที มาก', Math.max(host.eventCounter, p2.eventCounter, p3.eventCounter) < 40,
    `สูงสุด ${Math.max(host.eventCounter, p2.eventCounter, p3.eventCounter)}`);

  // ── 10) สถิติผูกกับบัญชี ไม่ใช่ชื่อเล่น ──────────────────────────────────
  // เดิมข้อนี้ยืนยันว่า guest มีแถวใน players แล้วถูกลบตอนออก — ตารางนั้นถูกยกเลิกไปแล้ว
  // (สถิติย้ายไป player_season_stats ที่คีย์ด้วย user_id + season_id) ข้อนี้จึงกลับด้าน:
  // guest ต้องไม่มีสถิติที่ไหนเลยตั้งแต่แรก และของสมาชิกต้องลงฤดูกาลที่เปิดอยู่
  console.log('\n[10] สถิติผูกกับบัญชี ไม่ใช่ชื่อเล่น');
  const seasonRow = await query('select id from seasons where ended_at is null');
  check('มีฤดูกาลเปิดอยู่ 1 ฤดูกาลพอดี', seasonRow.rowCount === 1, `เจอ ${seasonRow.rowCount} แถว`);

  const hostStats = await query(
    'select games_played, games_won from player_season_stats where user_id=$1 and season_id=$2',
    [createdUserIds[0], seasonRow.rows[0]?.id]
  );
  check('สถิติของสมาชิกลงที่ (user_id, season_id) จริง',
    hostStats.rowCount === 1 && hostStats.rows[0].games_played >= 1, JSON.stringify(hostStats.rows));

  const guestStatCount = async () => (await query(
    'select count(*)::int c from player_season_stats s join users u on u.id = s.user_id where u.display_name = $1',
    ['ผู้เล่นสอง']
  )).rows[0].c;
  check('guest ไม่มีสถิติเลย (ไม่ใช่เขียนแล้วลบ แต่ไม่เคยเขียน)', (await guestStatCount()) === 0, 'ต้องเป็น 0');

  p2.emit('leaveRoom');
  await sleep(800);
  check('guest ออกจากห้องแล้วก็ยังไม่มีสถิติ', (await guestStatCount()) === 0, 'ต้องเป็น 0 ทั้งก่อนและหลังออก');

  for (const s of [host, g1, p2, p3]) s.close();
  server.close();
  await sleep(300);

  // ── cleanup ─────────────────────────────────────────────────────────────
  console.log('\n[cleanup] ลบข้อมูลทดสอบ');
  await query('delete from coin_transactions where user_id = any($1::bigint[])', [createdUserIds]);
  await query('delete from ad_reward_tickets where user_id = any($1::bigint[])', [createdUserIds]);
  await query('delete from users where id = any($1::bigint[])', [createdUserIds]);
  const leftover = await query('select count(*)::int c from users where id = any($1::bigint[])', [createdUserIds]);
  check('ลบข้อมูลทดสอบออกหมดแล้ว', leftover.rows[0].c === 0, JSON.stringify(leftover.rows));
  await closePool();

  console.log(`\nรวม: ${pass} ผ่าน / ${fail} ไม่ผ่าน`);
  process.exit(fail === 0 ? 0 : 1);
})().catch(async (e) => {
  console.error('ล้มระหว่างเทสต์:', e);
  try {
    await query('delete from coin_transactions where user_id = any($1::bigint[])', [createdUserIds]);
    await query('delete from ad_reward_tickets where user_id = any($1::bigint[])', [createdUserIds]);
    await query('delete from users where id = any($1::bigint[])', [createdUserIds]);
    await closePool();
  } catch (_) { /* ไม่มีอะไรทำต่อ */ }
  process.exit(1);
});

// QA 2026-09-09 — regression ของเส้นเหรียญ/ตั๋ว + เกมเต็มรอบ
// DEV 2026-09-13 — เฟส 1 (T-107): สร้างห้องฟรีทุกคน ไม่หัก/ไม่คืนเหรียญ บัตรผ่าน guest ถูกถอด
// รันผ่านชั้น socket ที่รอบนี้เพิ่ง "ใส่ด่านความถี่" ไว้ข้างหน้าทุก event → พิสูจน์ว่าเส้นเดิมไม่พัง
// ต้องมี Postgres จริง (ใช้ .env ของเครื่อง)
// เส้น rewarded ถูกปิดด้วยคอนฟิกเป็นค่าตั้งต้น (AD-1) — เปิดเฉพาะในเทสต์นี้ · [T-1602] ถอด POST /rewarded/claim และโควตา 24 ชม. หมุน/cooldown ของเว็บแล้ว:
// ส่วนออกตั๋ว/เพดานวันไทย/poll/claim→404 อยู่ใน tests/ad-ticket.test.js · ส่วนให้เหรียญจาก SSV เป็นงาน T-1603
process.env.RELEASE_MODE = process.env.RELEASE_MODE || 'full'; // ชุดนี้ทดสอบเส้นทางเต็ม (design.md RM-12) — ต้องตั้งก่อน require โค้ด server
process.env.ADS_REWARDED_ENABLED = 'true';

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

function connect(port, token) {
  return new Promise((resolve, reject) => {
    const s = ioClient(`http://127.0.0.1:${port}`, {
      transports: ['websocket'], reconnection: false,
      auth: token ? { token: token } : {},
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
async function post(port, path, body, token) {
  const res = await fetch(`http://127.0.0.1:${port}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body || {}),
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}

const createdUserIds = [];
const createdPids = [];
// ทุก socket ต้องมี token (T-1304 · MA-6) — ผู้เล่นเสริมที่เคยเป็น socket ไม่ล็อกอินจึงต้องเป็นสมาชิกที่มี token จริง
// (บัญชี guest เป็นงาน T-1401 ยังไม่มี — พฤติกรรมเฉพาะ guest ย้ายไปเทสต์ของเฟส 14)
async function makeMember(tag) {
  const u = await authService.loginWithGoogle({ googleId: `qa-${tag}-${rid}`, email: `qa-${tag}-${rid}@example.test`, displayName: `QA ${tag}` });
  createdUserIds.push(u.id);
  return { user: u, token: signAuthToken(u) };
}
// เดิมมี TEST_NICKNAMES ไว้ลบแถวใน players ตอน cleanup — ตารางนั้นถูกยกเลิกแล้ว และสถิติฤดูกาล
// ถูกลบตาม users เองด้วย ON DELETE CASCADE จึงไม่มีอะไรต้องเก็บกวาดด้วยชื่อเล่นอีก

(async () => {
  const server = http.createServer(createApp());
  createRealtimeServer(server);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  console.log('server ที่ port', port, '| signupBonus =', env.coins.signupBonus, '| สร้างห้องฟรี (ไม่มี roomCost แล้ว)');

  // ── 1) สมัครสมาชิก + โบนัส ───────────────────────────────────────────────
  console.log('\n[1] สมัครสมาชิก + โบนัสแรกเข้า');
  const user = await authService.loginWithGoogle({
    googleId: `qa-${rid}`, email: `qa-${rid}@example.test`, displayName: `QA ${rid}`,
  });
  createdUserIds.push(user.id);
  check('บัญชีใหม่ได้โบนัสเท่าค่าคอนฟิก', Number(user.coin_balance) === env.coins.signupBonus, `ได้ ${user.coin_balance}`);
  const bonusRow = await query("select amount from coin_transactions where user_id=$1 and reason='signup_bonus'", [user.id]);
  check('มีบรรทัดสมุดบัญชี signup_bonus', bonusRow.rowCount === 1 && Number(bonusRow.rows[0].amount) === env.coins.signupBonus, JSON.stringify(bonusRow.rows));

  const token = signAuthToken(user);
  const balanceOf = async (id) => Number((await query('select coin_balance from users where id=$1', [id])).rows[0].coin_balance);
  const ledgerCount = async (id, reason) =>
    (await query('select count(*)::int c from coin_transactions where user_id=$1 and reason=$2', [id, reason])).rows[0].c;

  // ── 2) สมาชิกสร้างห้อง = ฟรี ไม่แตะกระเป๋าเหรียญ (design.md RC-1/RC-2) ────
  console.log('\n[2] สมาชิกสร้างห้อง — ไม่หักเหรียญ ไม่มีบรรทัดสมุดบัญชี');
  const host = await connect(port, token);
  const hostPid = `qa-host-${rid}`; createdPids.push(hostPid);
  host.emit('createRoom', { pid: hostPid, mode: 'blacksheep', clueRounds: 1 });
  const firstRoom = await race(host, ['roomCreated', 'gameError']);
  check('สร้างห้องสำเร็จ (packet ไม่ถูกด่านความถี่กิน)', firstRoom.event === 'roomCreated', JSON.stringify(firstRoom));
  check('payload ไม่มี coinBalance อีกแล้ว (createRoom ไม่แตะกระเป๋า)', firstRoom.payload && !('coinBalance' in firstRoom.payload), JSON.stringify(Object.keys(firstRoom.payload || {})));
  check('ยอดเหรียญหลังสร้างห้อง = โบนัสเดิม ไม่ขยับ', (await balanceOf(user.id)) === env.coins.signupBonus, `ได้ ${await balanceOf(user.id)}`);
  check('ไม่มีบรรทัด room_create ในสมุดบัญชี', (await ledgerCount(user.id, 'room_create')) === 0);

  // ── 3) ทิ้งห้องก่อนเริ่มเกม = ไม่มีอะไรให้คืน (design.md RC-2) ────────────
  console.log('\n[3] ทิ้งห้องก่อนเริ่มเกม — ไม่มีเส้นทางคืนเหรียญ');
  host.emit('leaveRoom');
  await sleep(400);
  check('ยอดเหรียญหลังทิ้งห้องยังเท่าเดิม', (await balanceOf(user.id)) === env.coins.signupBonus, `ได้ ${await balanceOf(user.id)}`);
  check('ไม่มีบรรทัด refund ในสมุดบัญชี', (await ledgerCount(user.id, 'refund')) === 0);

  // ห้องที่ใช้เล่นจริงในข้อ 9
  host.emit('createRoom', { pid: hostPid, mode: 'blacksheep', clueRounds: 1 });
  const created = await race(host, ['roomCreated', 'gameError']);
  check('สร้างห้องซ้ำได้ (ไม่มีตัวกันซ้ำจากสมุดบัญชีมาขวาง)', created.event === 'roomCreated', JSON.stringify(created));
  const roomCode = created.payload?.code;

  // ── 4) socket ไม่มี token ถูกปฏิเสธ (T-1304 · MA-6) · สมาชิกอีกคนสร้างห้องได้ฟรี (RC-1) ──
  // เดิมข้อนี้ให้ socket ไม่ล็อกอินสร้างห้อง — ไม่มีแล้ว: ทุก socket ต้องมี token · "guest สร้างห้องฟรี" กลับมาตรวจเมื่อมีบัญชี guest (T-1401 · TP-1405)
  console.log('\n[4] ไม่มี token → ปฏิเสธ handshake · สมาชิกอีกคนสร้างห้องได้ฟรี');
  const noTokenErr = await connect(port).then(() => null, (e) => e);
  check('socket ไม่มี token → connect_error unauthorized', noTokenErr && noTokenErr.message === 'unauthorized', String(noTokenErr && noTokenErr.message));
  const badTokenErr = await connect(port, 'not.a.jwt').then(() => null, (e) => e);
  check('socket token มั่ว → connect_error unauthorized', badTokenErr && badTokenErr.message === 'unauthorized', String(badTokenErr && badTokenErr.message));
  const m1 = await makeMember('g1');
  const g1 = await connect(port, m1.token);
  const g1pid = `qa-g1-${rid}`; createdPids.push(g1pid);
  g1.emit('createRoom', { pid: g1pid, mode: 'blacksheep', clueRounds: 1 });
  const gCreated = await race(g1, ['roomCreated', 'gameError']);
  check('สมาชิกคนที่สอง (ไม่ได้ซื้ออะไร) → สร้างห้องได้', gCreated.event === 'roomCreated', JSON.stringify(gCreated));
  check('payload ไม่มี coinBalance เช่นกัน', gCreated.payload && !('coinBalance' in gCreated.payload));
  // ค่า roomPass ที่ client เก่าอาจยังส่งมา ต้องถูกมองข้าม ไม่ใช่ทำให้ล้ม
  g1.emit('leaveRoom');
  await sleep(200);
  g1.emit('createRoom', { pid: g1pid, mode: 'blacksheep', clueRounds: 1, roomPass: 'a'.repeat(32) });
  const gStale = await race(g1, ['roomCreated', 'gameError']);
  check('client เก่าที่ยังแนบ roomPass มา → สร้างห้องได้ปกติ (ฟิลด์ถูกมองข้าม)', gStale.event === 'roomCreated', JSON.stringify(gStale));
  g1.emit('leaveRoom');
  await sleep(200);

  // ── 5) endpoint บัตรผ่าน guest ต้องหายไปทั้งคู่ (design.md §3.1) ─────────
  console.log('\n[5] endpoint บัตรผ่าน guest ถูกถอดแล้ว');
  const t1 = await post(port, '/api/ads/guest-room/ticket', { pid: g1pid });
  check('POST /api/ads/guest-room/ticket → 404', t1.status === 404, String(t1.status));
  const c1 = await post(port, '/api/ads/guest-room/claim', { pid: g1pid, ticket: 'a'.repeat(48) });
  check('POST /api/ads/guest-room/claim → 404', c1.status === 404, String(c1.status));

  // ── 6) /api/wallet ไม่มี roomCost แล้ว ────────────────────────────────────
  console.log('\n[6] /api/wallet ไม่โฆษณาค่าสร้างห้องอีก');
  const walletEarly = await (await fetch(`http://127.0.0.1:${port}/api/wallet`, { headers: { Authorization: `Bearer ${token}` } })).json().catch(() => null);
  check('/api/wallet ไม่มี field roomCost', walletEarly && !('roomCost' in walletEarly), JSON.stringify(Object.keys(walletEarly || {})));

  // ── 6.5) สวิตช์ ADS_REWARDED_ENABLED ปิด → ทั้งสอง endpoint ตอบ 503 (design.md AD-2 · T-605) ──
  console.log('\n[6.5] ปิดสวิตช์ rewarded แล้ว endpoint ตอบ 503');
  env.ads.rewardedEnabled = false; // env เป็น object ธรรมดา activeProvider() อ่านค่าตอนเรียก จึงสลับในเทสต์ได้
  const offConfig = await (await fetch(`http://127.0.0.1:${port}/api/ads/config`, { headers: { Authorization: `Bearer ${token}` } })).json();
  check('ปิดแล้ว /api/ads/config บอก rewarded.enabled=false และ provider=null', offConfig.rewarded?.enabled === false && offConfig.rewarded?.provider === null, JSON.stringify(offConfig));
  const offTicket = await post(port, '/api/ads/rewarded/ticket', {}, token);
  check('ปิดแล้ว /rewarded/ticket → 503 แม้ล็อกอินอยู่', offTicket.status === 503, JSON.stringify(offTicket));
  const offClaim = await post(port, '/api/ads/rewarded/claim', { ticket: 'a'.repeat(48) }, token);
  check('/rewarded/claim ถอดแล้ว → 404 (AD-2 · ไม่ว่าสวิตช์จะปิดหรือเปิด)', offClaim.status === 404, JSON.stringify(offClaim));
  env.ads.rewardedEnabled = true;
  const onConfig = await (await fetch(`http://127.0.0.1:${port}/api/ads/config`, { headers: { Authorization: `Bearer ${token}` } })).json();
  const noTokenConfig = await fetch(`http://127.0.0.1:${port}/api/ads/config`);
  check('/api/ads/config ไม่มี token → 401 (MA-11 เปลี่ยนจากสาธารณะ)', noTokenConfig.status === 401, String(noTokenConfig.status));
  check('เปิดสวิตช์กลับ → rewarded.enabled=true และ provider=mock (โค้ดเดิมยังอยู่ครบ)', onConfig.rewarded?.enabled === true && onConfig.rewarded?.provider === 'mock', JSON.stringify(onConfig));

  // ── 7) rewarded: ออกตั๋วได้ แต่ client ขอเหรียญเองไม่ได้ (AD-2 · T-1602) ──
  console.log('\n[7] ออกตั๋ว rewarded — เหรียญไม่ขยับจนกว่า SSV callback (T-1603) จะมา');
  const before = await query('select coin_balance from users where id=$1', [user.id]);
  const mt = await post(port, '/api/ads/rewarded/ticket', {}, token);
  check('สมาชิกขอตั๋วได้', mt.status === 200 && typeof mt.body?.ticket === 'string', JSON.stringify(mt));
  check('ตั๋วไม่มี minWatchSeconds ใน response (ถอดแล้ว)', !('minWatchSeconds' in (mt.body || {})), JSON.stringify(mt.body));
  const mClaim = await post(port, '/api/ads/rewarded/claim', { ticket: mt.body?.ticket }, token);
  check('ส่งตั๋วไป /rewarded/claim → 404 (ไม่มีทางที่ client รายงาน "ดูจบ" แล้วได้เหรียญ)', mClaim.status === 404, JSON.stringify(mClaim));
  const after = await query('select coin_balance from users where id=$1', [user.id]);
  check('ยอดเหรียญไม่เปลี่ยนหลังขอตั๋ว/ส่ง claim', Number(after.rows[0].coin_balance) === Number(before.rows[0].coin_balance), `${before.rows[0].coin_balance} -> ${after.rows[0].coin_balance}`);
  const adRow = await query("select count(*)::int c from coin_transactions where user_id=$1 and reason='ad_reward'", [user.id]);
  check('ไม่มีบรรทัดสมุดบัญชี ad_reward', adRow.rows[0].c === 0, JSON.stringify(adRow.rows));
  const anon = await post(port, '/api/ads/rewarded/ticket', {});
  check('ขอตั๋วโดยไม่ล็อกอิน → 401', anon.status === 401, JSON.stringify(anon));
  await query('delete from ad_reward_tickets where user_id=$1', [user.id]);

  // ── 8) /api/wallet ───────────────────────────────────────────────────────
  console.log('\n[8] กระเป๋าเหรียญ');
  const walletRes = await fetch(`http://127.0.0.1:${port}/api/wallet`, { headers: { Authorization: `Bearer ${token}` } });
  const wallet = await walletRes.json().catch(() => null);
  check('/api/wallet ตอบยอดตรงกับ DB', walletRes.status === 200 && Number(wallet?.coins ?? wallet?.balance) === Number(after.rows[0].coin_balance), JSON.stringify(wallet));
  const walletAnon = await fetch(`http://127.0.0.1:${port}/api/wallet`);
  check('/api/wallet ไม่ล็อกอิน → 401', walletAnon.status === 401, String(walletAnon.status));

  // ── 9) เล่นแกะดำครบรอบผ่านด่านความถี่ ────────────────────────────────────
  console.log('\n[9] เล่นแกะดำครบรอบ (3 คน) ผ่านด่านความถี่');
  const m2 = await makeMember('p2'); const m3 = await makeMember('p3');
  const p2 = await connect(port, m2.token); const p2pid = `qa-p2-${rid}`; createdPids.push(p2pid);
  const p3 = await connect(port, m3.token); const p3pid = `qa-p3-${rid}`; createdPids.push(p3pid);
  p2.emit('joinRoom', { code: roomCode, pid: p2pid });
  const j2 = await race(p2, ['roomJoined', 'gameError']);
  p3.emit('joinRoom', { code: roomCode, pid: p3pid });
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
  const coinsEarnedP = once(host, 'coinsEarned', 2500);
  const balanceBeforeGame = Number((await query('select coin_balance from users where id=$1', [user.id])).rows[0].coin_balance);
  const res = await resultP;
  check('ประกาศผลรอบได้ (roundResult)', res.event === 'roundResult', JSON.stringify(res).slice(0, 200));
  check('ผลรอบบอกคำของทั้งสองฝั่ง', Boolean(res.payload?.majorityWord && res.payload?.blacksheepWord), JSON.stringify(res.payload || {}).slice(0, 200));
  check('roundResult ที่ broadcast ไม่มี coinAwards ของคนอื่นปน', !('coinAwards' in (res.payload || {})));

  // ── 9.5) เล่นจบ **ไม่ได้เหรียญ** (T-1501 · design.md CF-10/CF-11) แต่สถิติยังบันทึก (invariant §2.3) ──
  console.log('\n[9.5] เล่นจบไม่ได้เหรียญ');
  const earned = await coinsEarnedP;
  check('ไม่มี event coinsEarned ยิงให้ host หลังเกมจบ (ท่อเหรียญจากเกมถูกตัด)', earned.__timeout === true, JSON.stringify(earned));
  const afterGame = await query('select coin_balance from users where id=$1', [user.id]);
  check('ยอดเหรียญของ host ไม่ขยับหลังเกมจบ', Number(afterGame.rows[0].coin_balance) === balanceBeforeGame, `${balanceBeforeGame} -> ${afterGame.rows[0].coin_balance}`);
  const gameRewardRow = await query("select count(*)::int c from coin_transactions where user_id=$1 and reason='game_reward'", [user.id]);
  check('ไม่มีบรรทัด game_reward ในสมุดบัญชี', gameRewardRow.rows[0].c === 0, JSON.stringify(gameRewardRow.rows));

  console.log(`  [วัดจริง] จำนวน event ที่ผู้เล่นหนึ่งคนยิงตลอดเกม: host=${host.eventCounter}, p2=${p2.eventCounter}, p3=${p3.eventCounter} (เพดานต่อการเชื่อมต่อ = 120/นาที)`);
  check('เกมจริงยิง event ต่ำกว่าเพดาน 120/นาที มาก', Math.max(host.eventCounter, p2.eventCounter, p3.eventCounter) < 40,
    `สูงสุด ${Math.max(host.eventCounter, p2.eventCounter, p3.eventCounter)}`);

  // ── 10) สถิติผูกกับบัญชี ไม่ใช่ชื่อเล่น ──────────────────────────────────
  // สถิติย้ายไป player_season_stats ที่คีย์ด้วย user_id + season_id — ของสมาชิกต้องลงฤดูกาลที่เปิดอยู่
  // ส่วน "guest ต้องไม่มีสถิติ" (RK-12) เดิมตรวจด้วยผู้เล่นที่ไม่มีบัญชี — ตอนนี้ทุก socket มีบัญชี และบัญชี guest เป็นงาน T-1401
  // จึงย้ายไปเทสต์ของ T-1402 (TP-1904 ข้อ 13 · R-16: recordGameResults ต้องกรองด้วย account_kind ไม่ใช่การมี userId)
  console.log('\n[10] สถิติผูกกับบัญชี ไม่ใช่ชื่อเล่น');
  const seasonRow = await query('select id from seasons where ended_at is null');
  check('มีฤดูกาลเปิดอยู่ 1 ฤดูกาลพอดี', seasonRow.rowCount === 1, `เจอ ${seasonRow.rowCount} แถว`);

  const hostStats = await query(
    'select games_played, games_won from player_season_stats where user_id=$1 and season_id=$2',
    [createdUserIds[0], seasonRow.rows[0]?.id]
  );
  check('สถิติของสมาชิกลงที่ (user_id, season_id) จริง',
    hostStats.rowCount === 1 && hostStats.rows[0].games_played >= 1, JSON.stringify(hostStats.rows));

  const p2Stats = await query('select games_played from player_season_stats where user_id=$1 and season_id=$2', [m2.user.id, seasonRow.rows[0]?.id]);
  check('สมาชิกที่เล่นจบในห้องเดียวกันก็มีสถิติของตัวเอง (บัญชีเดียวต่อหนึ่งแถว)', p2Stats.rowCount === 1 && p2Stats.rows[0].games_played >= 1, JSON.stringify(p2Stats.rows));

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

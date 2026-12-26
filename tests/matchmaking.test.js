// เฟส 11 (plan.md T-1108) — คิวสุ่มหาผู้เล่น (design.md §3.11 MM-1…MM-12 · requirement.md F-11)
//
// ต้องมี Postgres จริง · ใช้ MATCH_SIZE=3 / MATCH_ENTRY_COINS=2 ตามค่าตั้งต้น (ตั้งไว้ในเทสต์เพื่อไม่ขึ้นกับ .env)
process.env.RELEASE_MODE = process.env.RELEASE_MODE || 'full'; // ชุดนี้ทดสอบเส้นทางเต็ม (design.md RM-12) — ต้องตั้งก่อน require โค้ด server
process.env.MATCH_SIZE = '3';
process.env.MATCH_ENTRY_COINS = '2';
process.env.MATCH_CLUE_ROUNDS = '1'; // ให้เกมในเทสต์จบเร็ว (ค่าจริง 3 รอบ)

const http = require('http');
const ROOT = require('path').join(__dirname, '..');
const { io: ioClient } = require('socket.io-client');
const createApp = require(ROOT + '/server/src/app');
const createRealtimeServer = require(ROOT + '/server/src/realtime');
const { query, closePool, withTransaction } = require(ROOT + '/server/src/db/pool');
const authService = require(ROOT + '/server/src/auth/authService');
const { signAuthToken } = require(ROOT + '/server/src/auth/tokens');
const walletRepository = require(ROOT + '/server/src/db/repositories/walletRepository');
const { features, releaseMode } = require(ROOT + '/server/src/config/features');
// beta: คิวฟรี ไม่มีสมุดบัญชี ไม่บันทึกสถิติ (design.md §3.17) · full: หัก 2/คน — ชุดนี้ตรวจตามโหมดที่รัน
const PAID = features.queueFee;

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => {
  if (ok) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' :: ' + extra : '')); }
};
const rid = Math.random().toString(36).slice(2, 8);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const createdUserIds = [];
const createdSeasonIds = [];
let suspendedSeasonId = null;

function connect(port, token) {
  return new Promise((resolve, reject) => {
    const s = ioClient(`http://127.0.0.1:${port}`, { transports: ['websocket'], reconnection: false, auth: token ? { token: token } : {} });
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
async function member(tag, coins = 10) {
  const u = await authService.loginWithGoogle({ googleId: `qa-mm-${tag}-${rid}`, email: `qa-mm-${tag}-${rid}@example.test`, displayName: `QA mm ${tag}` });
  createdUserIds.push(u.id);
  await query('update users set public_name = $2, public_name_set_at = now() where id = $1', [u.id, `mm_${tag}_${rid}`]);
  const diff = features.economy ? coins - Number(u.coin_balance) : 0; // beta: เขียนสมุดบัญชีไม่ได้ (RM-5)
  if (diff > 0) await walletRepository.credit(u.id, diff, 'admin_adjust', `qa-mm-${tag}-${rid}`);
  if (diff < 0) await walletRepository.debit(u.id, -diff, 'admin_adjust', `qa-mm-${tag}-${rid}`);
  return { ...u, token: signAuthToken(u) };
}
const balanceOf = async (id) => Number((await query('select coin_balance from users where id=$1', [id])).rows[0].coin_balance);
async function cleanup() {
  await query('delete from coin_transactions where user_id = any($1::bigint[])', [createdUserIds]);
  await query('delete from users where id = any($1::bigint[])', [createdUserIds]);
  if (createdSeasonIds.length > 0) {
    await query('delete from season_game_results where season_id = any($1::int[])', [createdSeasonIds]);
    await query('delete from player_season_stats where season_id = any($1::int[])', [createdSeasonIds]);
    await query('delete from seasons where id = any($1::int[])', [createdSeasonIds]);
    createdSeasonIds.length = 0;
  }
  if (suspendedSeasonId !== null) { await query('update seasons set ended_at = null where id = $1', [suspendedSeasonId]); suspendedSeasonId = null; }
}

(async () => {
  console.log(`RELEASE_MODE=${releaseMode}`);
  const server = http.createServer(createApp());
  createRealtimeServer(server);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const socks = [];
  const open = (s) => { socks.push(s); return s; };
  try {
    const realSeason = (await query('select id from seasons where ended_at is null')).rows[0];
    suspendedSeasonId = realSeason.id;
    await query('update seasons set ended_at = now() where id = $1', [realSeason.id]);
    const season = (await query("insert into seasons (name_th) values ('ฤดูกาลทดสอบคิว (qa)') returning id")).rows[0];
    createdSeasonIds.push(season.id);

    // ── 1) guest เข้าคิวไม่ได้ (MM-2) · เหรียญไม่พอเข้าคิวไม่ได้ (MM-11) ──
    console.log('\n[1] ประตูเข้าคิว');
    // เดิมข้อนี้ตรวจ "guest (socket ไม่ล็อกอิน) เข้าคิวไม่ได้" (MM-2) — ไม่มี socket ไม่ล็อกอินแล้ว (T-1304: ทุก socket ต้องมี token)
    // ด่านคิวสมาชิกเท่านั้นสำหรับบัญชี guest ต้องเช็ก account_kind (GA-4 · R-16) ซึ่งเป็นงาน T-1402 — เคสย้ายไปเทสต์ของ T-1402/TP-1405
    const noToken = await connect(port).then((s) => { open(s); return null; }, (e) => e);
    check('socket ไม่มี token → handshake ถูกปฏิเสธ (เข้าคิวไม่ได้ตั้งแต่ต้น)', noToken && noToken.message === 'unauthorized', String(noToken && noToken.message));
    const poor = await member('poor', 1);
    const sPoor = open(await connect(port, poor.token));
    sPoor.emit('joinQueue', { pid: `qa-mm-poor-${rid}` });
    const poorRes = await race(sPoor, ['queueUpdate', 'gameError']);
    if (PAID) {
      check('เหรียญ 1 (< 2) → เข้าคิวไม่ได้เลย (MM-11)', poorRes.event === 'gameError' && /เหรียญไม่พอ/.test(poorRes.payload?.message || ''), JSON.stringify(poorRes));
    } else {
      check('beta: ยอดต่ำกว่าค่าเข้าก็เข้าคิวได้ · entryCoins = 0 (RM-5)', poorRes.event === 'queueUpdate' && poorRes.payload.entryCoins === 0, JSON.stringify(poorRes));
      sPoor.emit('leaveQueue'); await race(sPoor, ['queueLeft']);
    }
    // MM-1: มีแค่ standard (hard = หลัง MVP) — ชื่ออื่นต้องไม่ตกไปเข้าคิว standard เงียบ ๆ
    const R = await member('r');
    const sR = open(await connect(port, R.token));
    for (const name of ['hard', 'vip', 5]) {
      const res = race(sR, ['queueUpdate', 'gameError']);
      sR.emit('joinQueue', { pid: `qa-mm-r-${rid}`, queue: name });
      check(`joinQueue queue=${JSON.stringify(name)} → gameError ไม่เข้าคิว`, (await res).event === 'gameError');
    }
    const std = race(sR, ['queueUpdate', 'gameError']);
    sR.emit('joinQueue', { pid: `qa-mm-r-${rid}`, queue: 'standard' });
    const stdRes = await std;
    check("queue='standard' → เข้าคิวได้ เป็นคนแรก (คำสั่งที่ถูกปฏิเสธไม่ค้างในคิว)", stdRes.event === 'queueUpdate' && stdRes.payload.waiting === 1, JSON.stringify(stdRes));
    sR.emit('leaveQueue'); await race(sR, ['queueLeft']);

    // T-1104 / MM-10: ถังของคิวแยกจาก createRoom — กดเข้าคิวรัวจนเต็มถังแล้วยังสร้างห้องได้
    const errors = [];
    const onErr = (p) => errors.push(p.message);
    sR.on('gameError', onErr);
    for (let i = 0; i < 25; i++) sR.emit('joinQueue', { pid: `qa-mm-r-${rid}`, queue: 'vip' });
    for (let i = 0; i < 30 && errors.length < 25; i++) await sleep(100);
    sR.off('gameError', onErr);
    check('เข้าคิวรัวเกินถังของตัวเอง → ถูกปฏิเสธ "เข้าคิวถี่เกินไป"', errors.some((m) => /เข้าคิวถี่เกินไป/.test(m)), JSON.stringify([...new Set(errors)]));
    const madeP = race(sR, ['roomCreated', 'gameError']);
    sR.emit('createRoom', { pid: `qa-mm-r-${rid}`, mode: 'blacksheep', clueRounds: 1 });
    const made = await madeP;
    check('ถังคิวเต็มแล้วยังสร้างห้องได้ (ไม่กินโควตา createRoom)', made.event === 'roomCreated', JSON.stringify(made));
    sR.emit('leaveRoom');

    // ── 2) รอคิวแล้วออก — ไม่เสียเหรียญ (MM-3) ──
    console.log('\n[2] รอคิวฟรี');
    const A = await member('a'), B = await member('b'), C = await member('c');
    const sA = open(await connect(port, A.token));
    sA.emit('joinQueue', { pid: `qa-mm-a-${rid}` });
    const qa1 = await race(sA, ['queueUpdate', 'gameError']);
    check('A เข้าคิว ได้ queueUpdate waiting=1 needed=3', qa1.event === 'queueUpdate' && qa1.payload.waiting === 1 && qa1.payload.needed === 3, JSON.stringify(qa1));
    sA.emit('joinQueue', { pid: `qa-mm-a-${rid}` });
    check('เข้าซ้ำ → gameError อยู่ในคิวแล้ว', (await race(sA, ['queueUpdate', 'gameError'])).event === 'gameError');
    const leftP = race(sA, ['queueLeft']);
    sA.emit('leaveQueue');
    check('ออกจากคิวได้ (queueLeft)', (await leftP).event === 'queueLeft');
    check('ยอด A ไม่เปลี่ยน — รอคิว/ออกไม่หัก (MM-3)', (await balanceOf(A.id)) === (PAID ? 10 : Number(A.coin_balance)));

    // ── 3) จับคู่ได้แล้วมีคนหนีก่อนเกมเริ่ม — ไม่มีใครเสียเหรียญ (MM-4) ──
    console.log('\n[3] คนหลุดระหว่างจับคู่');
    const sB = open(await connect(port, B.token));
    const sC = open(await connect(port, C.token));
    sA.emit('joinQueue', { pid: `qa-mm-a-${rid}` }); await race(sA, ['queueUpdate']);
    sB.emit('joinQueue', { pid: `qa-mm-b-${rid}` }); await race(sB, ['queueUpdate']);
    // ฟังผลก่อนให้คนที่ 3 เข้า — matchFound ยิงทันทีที่ครบ
    const pA = race(sA, ['matchFound', 'matchFailed'], 6000);
    const pB = race(sB, ['matchFound', 'matchFailed'], 6000);
    const pC = race(sC, ['matchFound', 'matchFailed'], 6000);
    const gameStartedA = race(sA, ['gameStarted'], 8000);
    sC.emit('joinQueue', { pid: `qa-mm-c-${rid}` });
    const [resA, resB, resC] = await Promise.all([pA, pB, pC]);
    check('ครบ 3 คน → ทุกคนได้ matchFound', [resA, resB, resC].every((r) => r.event === 'matchFound'), JSON.stringify([resA.event, resB.event, resC.event]));
    const code = resA.payload?.code;
    check(PAID ? 'payload มี code/nickname และ balance = 8 (หัก 2 ตอนเกมเริ่ม)' : 'beta: payload มี code/nickname · entryCoins = 0 · balance = null', typeof code === 'string' && resA.payload.nickname === `mm_a_${rid}` && (PAID ? resA.payload.balance === 8 : resA.payload.balance === null && resA.payload.entryCoins === 0), JSON.stringify(resA.payload));
    check('ชื่อในเกม = public_name (MM-8)', resB.payload?.players?.some((p) => p.nickname === `mm_b_${rid}`));
    check('difficulty=standard (MM-1)', resA.payload?.difficulty === 'standard');
    const startedA = await gameStartedA;
    check('เกมเริ่มเองโดยไม่มีใครกด (MM-7)', startedA.event === 'gameStarted' && typeof startedA.payload?.yourWord === 'string');
    const balances = await Promise.all([A, B, C].map((u) => balanceOf(u.id)));
    const afterStart = PAID ? 8 : Number(A.coin_balance);
    check(PAID ? 'ทั้งสามคนถูกหัก 2 (10 → 8) ในทรานแซกชันเดียว (MM-5)' : 'beta: ไม่มีใครถูกหัก', balances.every((b) => b === afterStart), JSON.stringify(balances));
    const refs = await query("select user_id, reference from coin_transactions where reason='match_entry' and user_id = any($1::bigint[]) order by user_id", [[A.id, B.id, C.id]]);
    check(PAID ? 'reason=match_entry reference=match:<code>:user:<id> (MM-6)' : 'beta: ไม่มีแถว match_entry', PAID ? refs.rowCount === 3 && refs.rows.every((r) => r.reference === `match:${code}:user:${r.user_id}`) : refs.rowCount === 0, JSON.stringify(refs.rows));

    // เล่นให้จบ 1 รอบ → นับสถิติ + ได้เหรียญตามปกติ (MM-9) · เหรียญจากเกมคิวนับรวมเพดาน 10/วัน
    const socksByPid = { [`qa-mm-a-${rid}`]: sA, [`qa-mm-b-${rid}`]: sB, [`qa-mm-c-${rid}`]: sC };
    let turn = startedA.payload.currentTurnId;
    const cluePhase = race(sA, ['cluePhaseComplete'], 10000);
    for (let i = 0; i < 6 && turn; i++) {
      const next = new Promise((resolve) => { const h = (p) => { sA.off('clueSubmitted', h); resolve(p.currentTurnId); }; sA.on('clueSubmitted', h); setTimeout(() => { sA.off('clueSubmitted', h); resolve(null); }, 2500); });
      socksByPid[turn].emit('submitClue', `ใบ้${i}`);
      turn = await next;
    }
    await cluePhase;
    const resultP = race(sA, ['roundResult', 'votingInconclusive'], 8000);
    const coinP = race(sA, ['coinsEarned'], 2000);
    sA.emit('submitVote', `qa-mm-c-${rid}`); sB.emit('submitVote', `qa-mm-c-${rid}`); sC.emit('submitVote', `qa-mm-b-${rid}`);
    const result = await resultP;
    check('เกมจากคิวประกาศผลได้', result.event === 'roundResult');
    const earned = await coinP;
    check('เกมจากคิวเล่นจบไม่ได้เหรียญ (CF-10 · เดิม MM-9/CF-1 ตกไปแล้ว) ไม่มี event coinsEarned', earned.event === '__timeout', JSON.stringify(earned));
    check('ยอดของ A ยังเท่ากับหลังหักค่าเข้าคิว (8) ไม่มีเหรียญเพิ่มจากเกมจบ', Number((await query('select coin_balance from users where id=$1', [A.id])).rows[0].coin_balance) === afterStart);
    const statA = await query('select games_played from player_season_stats where user_id=$1 and season_id=$2', [A.id, season.id]);
    check(features.seasonStats ? 'สถิติของเกมจากคิวถูกบันทึก' : 'beta: ไม่บันทึกสถิติฤดูกาล', features.seasonStats ? statA.rows[0]?.games_played === 1 : statA.rowCount === 0, JSON.stringify(statA.rows));
    check('ค่าเข้าคิว (หัก) ไม่นับในเพดานเหรียญฟรี (นับเฉพาะ amount > 0) และเล่นจบไม่เพิ่มเพดาน → 0', (await walletRepository.earnedFreeToday(A.id)) === 0);
    for (const s of [sA, sB, sC]) s.emit('leaveRoom');
    await sleep(300);

    if (PAID) {
      // ── 4) ยอดตกระหว่างรอคิว → error case ไม่มีใครถูกหัก (MM-12) ──
      console.log('\n[4] MM-12 — ยอดตกระหว่างรอ');
      const D = await member('d'), E = await member('e'), F = await member('f');
      const sD = open(await connect(port, D.token)), sE = open(await connect(port, E.token)), sF = open(await connect(port, F.token));
      sD.emit('joinQueue', { pid: `qa-mm-d-${rid}` }); await race(sD, ['queueUpdate']);
      sE.emit('joinQueue', { pid: `qa-mm-e-${rid}` }); await race(sE, ['queueUpdate']);
      // D ผ่านด่านเข้าคิวแล้ว แต่ไปใช้เหรียญที่อื่นจนเหลือ 1 ก่อน F มาเติมให้ครบ
      await walletRepository.debit(D.id, 9, 'admin_adjust', `qa-mm-d-drain-${rid}`);
      const fD = race(sD, ['matchFound', 'matchFailed'], 6000), fE = race(sE, ['matchFound', 'matchFailed'], 6000), fF = race(sF, ['matchFound', 'matchFailed'], 6000);
      sF.emit('joinQueue', { pid: `qa-mm-f-${rid}` });
      const [rD, rE, rF] = await Promise.all([fD, fE, fF]);
      check('ทุกคนได้ matchFailed (เกมไม่เริ่ม)', [rD, rE, rF].every((r) => r.event === 'matchFailed'), JSON.stringify([rD.event, rE.event, rF.event]));
      check('D (คนที่เหรียญไม่พอ) ได้ข้อความ "เหรียญไม่พอ" · คนอื่นได้ข้อความจับคู่ไม่สำเร็จ', /เหรียญไม่พอ/.test(rD.payload?.message || '') && /ไม่มีใครเสียเหรียญ/.test(rE.payload?.message || ''), JSON.stringify([rD.payload, rE.payload]));
      const after = await Promise.all([D, E, F].map((u) => balanceOf(u.id)));
      check('ไม่มีใครถูกหัก (D=1, E=10, F=10) — ทรานแซกชันโรลแบ็กทั้งก้อน', after[0] === 1 && after[1] === 10 && after[2] === 10, JSON.stringify(after));
      check('ไม่มีบรรทัด match_entry ของสามคนนี้', (await query("select count(*)::int c from coin_transactions where reason='match_entry' and user_id = any($1::bigint[])", [[D.id, E.id, F.id]])).rows[0].c === 0);
      check('ไม่มีห้องค้าง (ห้องที่สร้างไว้ถูกลบ)', !rD.payload?.code);
    }

    // ── 5) คนหลุดหลังเข้าคิว → ถูกถอดจากคิว คนอื่นไม่ถูกจับคู่กับผี ──
    console.log('\n[5] disconnect ระหว่างรอ');
    const G2 = await member('g2'), H2 = await member('h2'), I2 = await member('i2');
    const sG = open(await connect(port, G2.token)), sH = open(await connect(port, H2.token));
    sG.emit('joinQueue', { pid: `qa-mm-g2-${rid}` }); await race(sG, ['queueUpdate']);
    sH.emit('joinQueue', { pid: `qa-mm-h2-${rid}` }); const upd = await race(sH, ['queueUpdate']);
    check('H เห็น waiting=2', upd.payload?.waiting === 2, JSON.stringify(upd.payload));
    sG.close(); await sleep(300);
    const sI = open(await connect(port, I2.token));
    sI.emit('joinQueue', { pid: `qa-mm-i2-${rid}` });
    const updI = await race(sI, ['queueUpdate', 'matchFound'], 3000);
    check('G หลุดแล้วถูกถอดจากคิว → I เข้ามาเป็นคนที่ 2 ไม่ใช่ครบ 3', updI.event === 'queueUpdate' && updI.payload.waiting === 2, JSON.stringify(updI));
    check('ไม่มีใครถูกหักเพราะ G หลุด', (await balanceOf(H2.id)) === (PAID ? 10 : Number(H2.coin_balance)) && (await balanceOf(I2.id)) === (PAID ? 10 : Number(I2.coin_balance)));
    // เก็บกวาดคิวก่อนไปหมวดถัดไป — H2/I2 ยังค้างอยู่ในคิว (ไม่ครบ 3 จึงไม่เคยจับคู่) ปล่อยไว้จะไปปนกับหมวดถัดไป
    sH.emit('leaveQueue'); await race(sH, ['queueLeft']);
    sI.emit('leaveQueue'); await race(sI, ['queueLeft']);

    // ── 6) pid ซ้ำเข้าคิวพร้อมกัน (security.md #13 — เดิมทำให้ RoomManager.joinRoom throw แบบไม่มี try/catch
    //     ห่อ พอคิวจับคู่ครบ → ห้องค้างในหน่วยความจำ + ผู้เล่นที่ไม่ได้ทำอะไรผิดไม่ได้รับ event ไหนเลย) ──
    console.log('\n[6] pid ซ้ำเข้าคิวพร้อมกัน');
    const J = await member('j'), K = await member('k');
    const sJ = open(await connect(port, J.token));
    const dupPid = `qa-mm-dup-${rid}`;
    sJ.emit('joinQueue', { pid: dupPid });
    const jRes = await race(sJ, ['queueUpdate']);
    check('J เข้าคิวด้วย pid ปกติได้', jRes.event === 'queueUpdate', JSON.stringify(jRes));
    const sK = open(await connect(port, K.token));
    sK.emit('joinQueue', { pid: dupPid }); // ตั้งใจใช้ pid ซ้ำกับ J — คนละบัญชีกันจริง
    const kRes = await race(sK, ['queueUpdate', 'gameError']);
    check('K ใช้ pid ซ้ำกับ J → ถูกปฏิเสธด้วย gameError ตั้งแต่ตอนเข้าคิว ไม่ใช่ปล่อยให้เข้าคิวสำเร็จ', kRes.event === 'gameError', JSON.stringify(kRes));
    check('K ไม่ถูกหักเหรียญ (ปฏิเสธก่อนเข้าคิว จึงไม่มีทางเข้าไปให้จับคู่ได้เลย)', (await balanceOf(K.id)) === (PAID ? 10 : Number(K.coin_balance)));
    // ต้องไม่มีสถานะค้างฝั่ง K — ลองเข้าคิวใหม่ด้วย pid ของตัวเองต้องได้ตามปกติ ระบบต้องใช้งานต่อได้
    sK.emit('joinQueue', { pid: `qa-mm-k-${rid}` });
    const kRetry = await race(sK, ['queueUpdate', 'gameError']);
    check('K ลองใหม่ด้วย pid ของตัวเอง → เข้าคิวได้ปกติ ไม่มีสถานะค้างจากครั้งที่ถูกปฏิเสธ', kRetry.event === 'queueUpdate', JSON.stringify(kRetry));
    sJ.emit('leaveQueue'); await race(sJ, ['queueLeft']);
    sK.emit('leaveQueue'); await race(sK, ['queueLeft']);

    // ── 7) เข้าห้องอื่นระหว่างรอคิว → ไม่ถูกดึงจากห้องนั้นไปเข้าเกมของคิว ──
    console.log('\n[7] สร้างห้องเองระหว่างรอคิว');
    const L = await member('l'), M2 = await member('m2'), N = await member('n');
    const sL = open(await connect(port, L.token)), sM = open(await connect(port, M2.token)), sN = open(await connect(port, N.token));
    sL.emit('joinQueue', { pid: `qa-mm-l-${rid}` }); await race(sL, ['queueUpdate']);
    const left = race(sL, ['queueLeft'], 3000);
    const own = race(sL, ['roomCreated', 'gameError']);
    sL.emit('createRoom', { pid: `qa-mm-l-${rid}`, mode: 'blacksheep', clueRounds: 1 });
    check('fixture: L สร้างห้องเองขณะยังอยู่ในคิว', (await own).event === 'roomCreated');
    check('สร้างห้องแล้วถูกถอนจากคิวทันที (queueLeft · review.md #129)', (await left).event === 'queueLeft');
    sM.emit('joinQueue', { pid: `qa-mm-m2-${rid}` }); await race(sM, ['queueUpdate']);
    const early = race(sM, ['matchFound', 'matchFailed'], 1500);
    sN.emit('joinQueue', { pid: `qa-mm-n-${rid}` });
    check('L ไม่ถูกนับในคิวแล้ว: สองคนที่เหลือยังรอต่อ ไม่จับคู่และไม่ล้ม', (await early).event === '__timeout');
    // ด่านสำรองของการแข่งกัน: แถวคิวของคนที่อยู่ในห้องแล้วยังหลงอยู่ตอนครบคน → ไม่ดึงออกจากห้อง · คนอื่นได้ matchFailed
    sN.emit('leaveQueue'); await race(sN, ['queueLeft']);
    const matchmaking = require(ROOT + '/server/src/game/matchmaking'); // server อยู่ในกระบวนการเดียวกัน
    matchmaking.enqueue({ userId: L.id, pid: `qa-mm-l-${rid}`, socketId: sL.id, publicName: L.public_name, avatar: null });
    check('fixture: ใส่แถวคิวค้างของ L กลับเข้าไป', matchmaking.snapshot().length === 2);
    const fL = race(sL, ['matchFound'], 1500), fM = race(sM, ['matchFailed', 'matchFound'], 6000), fN = race(sN, ['matchFailed', 'matchFound'], 6000);
    sN.emit('joinQueue', { pid: `qa-mm-n-${rid}` });
    const [rL, rM, rN] = await Promise.all([fL, fM, fN]);
    check('L ที่อยู่ในห้องแล้วไม่ได้ matchFound · อีกสองคนได้ matchFailed', rL.event === '__timeout' && rM.event === 'matchFailed' && rN.event === 'matchFailed', JSON.stringify([rL.event, rM.event, rN.event]));
    check('ไม่มีใครถูกหัก', (await balanceOf(M2.id)) === (PAID ? 10 : Number(M2.coin_balance)) && (await balanceOf(L.id)) === (PAID ? 10 : Number(L.coin_balance)));
    sL.emit('leaveRoom'); await sleep(200);

    // ── 8) leaveQueue จาก socket เก่าที่ถูกรับช่วงแล้ว (review.md #145) ──
    console.log('\n[8] leaveQueue จาก socket เก่า/ใหม่');
    for (const s of [sM, sN]) { s.emit('leaveQueue'); await race(s, ['queueLeft']); }
    const U = await member('u');
    const sU1 = open(await connect(port, U.token)), sU2 = open(await connect(port, U.token));
    const rowOfU = () => matchmaking.snapshot().find((q) => String(q.userId) === String(U.id));
    sU1.emit('joinQueue', { pid: `qa-mm-u-${rid}` }); await race(sU1, ['queueUpdate']);
    const taken = race(sU1, ['queueLeft']);
    sU2.emit('joinQueue', { pid: `qa-mm-u-${rid}` }); await race(sU2, ['queueUpdate']);
    await taken;
    sU1.emit('leaveQueue'); await race(sU1, ['queueLeft']);
    check('socket เก่ากดออกคิว → แถวของ socket ใหม่ยังอยู่', rowOfU()?.socketId === sU2.id, JSON.stringify(rowOfU()));
    const sU3 = open(await connect(port, U.token));
    sU3.emit('leaveQueue'); await race(sU3, ['queueLeft']);
    check('socket ที่ต่อใหม่ (ไม่เคยเข้าคิว) กดออกคิว → ถอนแถวของบัญชีได้ตามเดิม', !rowOfU(), JSON.stringify(rowOfU()));

    // ── 9) คำสั่งซ้อนระหว่างหักเหรียญ (review.md #145) — ล็อกแถวผู้ใช้ในฐานให้การหักค้างจริง ──
    // beta ไม่มีการหัก จึงไม่มีช่วงรอนี้
    if (PAID) {
      console.log('\n[9] คำสั่งซ้อนระหว่างหักเหรียญ');
      const trio = async (tag) => {
        const users = [await member(`${tag}1`), await member(`${tag}2`), await member(`${tag}3`)];
        const list = [];
        for (const u of users) list.push(open(await connect(port, u.token)));
        return { users, list };
      };
      const entries = async (id) => (await query("select count(*)::int c from coin_transactions where user_id = $1 and reason = 'match_entry'", [id])).rows[0].c;
      // ล็อกแถวของคนแรกไว้ → คนที่สามเข้าคิว → การหักค้างรอล็อก · คืนฟังก์ชันปล่อยล็อก
      const holdCharge = async (t, inside = async (_c) => {}) => {
        let release;
        const gate = new Promise((r) => { release = r; });
        let locked;
        const isLocked = new Promise((r) => { locked = r; });
        const tx = withTransaction(async (client) => {
          await client.query('select id from users where id = $1 for update', [t.users[0].id]);
          locked();
          await gate;
          await inside(client);
        });
        await isLocked;
        for (let i = 0; i < 3; i += 1) {
          t.list[i].emit('joinQueue', { pid: `qa-mm-${t.users[i].id}` });
          if (i < 2) await race(t.list[i], ['queueUpdate']);
        }
        await sleep(500);
        return async () => { release(); await tx; };
      };

      const host = await member('rt');
      const sHost = open(await connect(port, host.token));
      sHost.emit('createRoom', { pid: `qa-mm-${host.id}`, mode: 'blacksheep', clueRounds: 1 });
      const hostRoom = (await race(sHost, ['roomCreated'])).payload;

      const t = await trio('c');
      const found = t.list.map((s) => race(s, ['matchFound', 'matchFailed'], 15000));
      const release = await holdCharge(t);
      const [s1, s2] = t.list;
      const [u1, u2] = t.users;
      const busy = async (sock, event, payload) => { const p = race(sock, ['gameError', 'queueUpdate', 'roomCreated', 'roomJoined'], 3000); sock.emit(event, payload); return p; };
      const refused = (r) => r.event === 'gameError' && /กำลังจับคู่/.test(r.payload?.message || '');
      const dup = await busy(s1, 'joinQueue', { pid: `qa-mm-${u1.id}` });
      const s2b = open(await connect(port, u2.token));
      const dup2 = await busy(s2b, 'joinQueue', { pid: `qa-mm-${u2.id}-b` });
      const made = await busy(s1, 'createRoom', { pid: `qa-mm-${u1.id}`, mode: 'blacksheep', clueRounds: 1 });
      const joined = await busy(s2, 'joinRoom', { code: hostRoom.code, pid: `qa-mm-${u2.id}` });
      check('ระหว่างหักเหรียญ: เข้าคิวซ้ำ (socket เดิม/socket ใหม่ของบัญชีเดิม) ถูกปฏิเสธ', refused(dup) && refused(dup2), JSON.stringify([dup, dup2]));
      check('ระหว่างหักเหรียญ: สร้างห้อง/เข้าห้องจาก socket ที่กำลังจับคู่ถูกปฏิเสธ', refused(made) && refused(joined), JSON.stringify([made, joined]));
      const back = race(s2, ['rejoinFailed', 'rejoined'], 3000);
      s2.emit('rejoinRoom', { code: hostRoom.code, pid: `qa-mm-${host.id}`, rejoinToken: 'changeme' }); // ค่าหลอกของเทสต์ ไม่ใช่ความลับ
      const rj = await back;
      check('ระหว่างหักเหรียญ: rejoinRoom จาก socket ที่กำลังจับคู่ถูกปฏิเสธก่อนแตะห้อง', rj.event === 'rejoinFailed' && /กำลังจับคู่/.test(rj.payload?.message || ''), JSON.stringify(rj));
      check('ไม่มีแถวคิวค้าง', matchmaking.snapshot().length === 0, JSON.stringify(matchmaking.snapshot()));
      await release();
      const results = await Promise.all(found);
      check('ปล่อยล็อกแล้วทั้งสามคนได้ matchFound', results.every((r) => r.event === 'matchFound'), JSON.stringify(results.map((r) => r.event)));
      await sleep(300);
      const paid = await Promise.all(t.users.map((u) => entries(u.id)));
      const left = await Promise.all(t.users.map((u) => balanceOf(u.id)));
      check('หักคนละครั้งเดียว (10 → 8) · ไม่มีแถวคิวค้าง', paid.every((c) => c === 1) && left.every((b) => b === 8) && matchmaking.snapshot().length === 0, JSON.stringify([paid, left]));
      s1.emit('leaveRoom'); await sleep(200);
      const after = await busy(s1, 'joinQueue', { pid: `qa-mm-${u1.id}` });
      check('ตั้งเกมเสร็จแล้วเข้าคิวใหม่ได้', after.event === 'queueUpdate', JSON.stringify(after));
      s1.emit('leaveQueue'); await race(s1, ['queueLeft']);
      for (const s of t.list) s.emit('leaveRoom');
      await sleep(200);

      // การหักล้ม (เหรียญหายระหว่างรอ) → ด่านต้องถูกปลดด้วย
      const f = await trio('f');
      const failed = f.list.map((s) => race(s, ['matchFound', 'matchFailed'], 15000));
      const releaseFail = await holdCharge(f, async (client) => { await client.query('update users set coin_balance = 0 where id = $1', [f.users[0].id]); });
      await releaseFail();
      const out = await Promise.all(failed);
      const retry = race(f.list[1], ['queueUpdate', 'gameError']);
      f.list[1].emit('joinQueue', { pid: `qa-mm-${f.users[1].id}` });
      const again = await retry;
      check('การหักล้ม: matchFailed ทุกคน แล้วเข้าคิวใหม่ได้', out.every((r) => r.event === 'matchFailed') && again.event === 'queueUpdate', JSON.stringify([out.map((r) => r.event), again]));
      f.list[1].emit('leaveQueue'); await race(f.list[1], ['queueLeft']);
    }
  } finally {
    for (const s of socks) { try { s.close(); } catch (_) { /* ปิดไปแล้ว */ } }
    server.close();
    await sleep(300);
    console.log('\n[cleanup]');
    await cleanup();
    check('ลบข้อมูลทดสอบออกหมดแล้ว', (await query('select count(*)::int c from users where id = any($1::bigint[])', [createdUserIds])).rows[0].c === 0);
    check('ฤดูกาลจริงกลับมาเปิด 1 ฤดูกาลพอดี', (await query('select count(*)::int c from seasons where ended_at is null')).rows[0].c === 1);
    await closePool();
  }
  console.log(`\nรวม: ${pass} ผ่าน / ${fail} ไม่ผ่าน`);
  process.exit(fail === 0 ? 0 : 1);
})().catch(async (e) => {
  console.error('ล้มระหว่างเทสต์:', e);
  try { await cleanup(); await closePool(); } catch (_) { /* ไม่มีอะไรทำต่อ */ }
  process.exit(1);
});

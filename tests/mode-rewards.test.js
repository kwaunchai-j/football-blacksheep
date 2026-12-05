// สถิติผลเกมของโหมดทายคำถาม + ใครคือใคร ("ชนะ" = คะแนนสูงสุด · ผู้ใช้เคาะ 2026-09-20)
//
// [แก้ 2026-11-25 · T-1501] เล่นเกมจบ **ไม่ได้เหรียญ** แล้ว (CF-10/CF-11) — ส่วนที่เดิมยืนยัน coinsAwarded / event coinsEarned
// ถูกกลับด้านเป็นยืนยันว่า "ยอดเหรียญไม่ขยับ · ไม่มี event coinsEarned" ส่วนสถิติ (games_won / games_played) ยังตรวจครบเหมือนเดิม
//
// ต้องมี Postgres จริง · ใช้ฤดูกาลทดสอบแยกเหมือน ranking.test.js/coin-faucet.test.js
//
// [1]-[5]: เรียก quizMode.persistOutcome/whoamiMode.persistOutcome ตรง ๆ ด้วย Room ที่สร้างเอง — ครอบตรรกะ
//          คะแนน/ผู้ชนะ/เสมอ ให้ครบทุกเคสโดยไม่ต้องรอ timer จริงของแต่ละโหมด (quiz reveal 4s/ข้อ × 8 ข้อ
//          ช้าเกินไปสำหรับทุกเคส — ใช้ในหมวด [6]/[7] เพื่อพิสูจน์การเดินสายจริงผ่าน socket)
//    [5] เป็นเคสกันถอยหลังของ Open Issue #31 โดยตรง: เล่น "เกมที่ 2" ในห้องเดิม (จำลองด้วย snapshotScoresForRound()
//        แบบเดียวกับที่ quizMode/whoamiMode.startRound เรียกจริง) แล้วพิสูจน์ว่าคนที่นำคะแนนสะสมจากเกมก่อน
//        (room.scores) แต่แพ้เกมนี้ ต้องถูกบันทึกว่า "แพ้เกมนี้" ไม่ใช่ "ชนะ" ตามคะแนนสะสม
// [6]-[7]: เกมจริงผ่าน socket พิสูจน์ว่า quizFlow.js/whoamiFlow.js เรียก persistOutcome จริงตอนจบเกม
//    [6] whoami 1 รอบ (เดิม) · [7] quiz **สองเกมติดกันในห้องเดียว** (เดิมไม่มีเกม quiz ผ่าน socket เลย ดู #32) —
//        คนละคนชนะแต่ละเกม พิสูจน์ตรงกับผลจริงในฐานว่า `season_game_results.won` ของเกมที่ 2 ไม่ได้ถูกคะแนน
//        สะสมของเกมที่ 1 ในห้องเดียวกันมากลบล้าง (regression ของ Open Issue #31 ผ่าน socket จริง)
process.env.RELEASE_MODE = process.env.RELEASE_MODE || 'full'; // ชุดนี้ทดสอบเส้นทางเต็ม (design.md RM-12) — ต้องตั้งก่อน require โค้ด server
const http = require('http');
const ROOT = require('path').join(__dirname, '..');
const { io: ioClient } = require('socket.io-client');
const createApp = require(ROOT + '/server/src/app');
const createRealtimeServer = require(ROOT + '/server/src/realtime');
const { query, closePool } = require(ROOT + '/server/src/db/pool');
const authService = require(ROOT + '/server/src/auth/authService');
const { signAuthToken } = require(ROOT + '/server/src/auth/tokens');
const walletRepository = require(ROOT + '/server/src/db/repositories/walletRepository');
const gameRepository = require(ROOT + '/server/src/db/repositories/gameRepository');
const Room = require(ROOT + '/server/src/game/Room');
const { quizMode, whoamiMode } = require(ROOT + '/server/src/game/modes');
const { QUIZ_CHOICES, QUIZ_QUESTION_COUNT } = require(ROOT + '/server/src/game/constants');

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
    const t = setTimeout(() => { cleanupH(); resolve({ event: '__timeout' }); }, timeoutMs);
    const cleanupH = () => hs.forEach(([e, h]) => sock.off(e, h));
    for (const e of events) {
      const h = (payload) => { clearTimeout(t); cleanupH(); resolve({ event: e, payload }); };
      hs.push([e, h]); sock.on(e, h);
    }
  });
}
async function member(tag, coins = 10) {
  const u = await authService.loginWithGoogle({ googleId: `qa-mr-${tag}-${rid}`, email: `qa-mr-${tag}-${rid}@example.test`, displayName: `QA mr ${tag}` });
  createdUserIds.push(u.id);
  await query('update users set public_name = $2, public_name_set_at = now() where id = $1', [u.id, `mr_${tag}_${rid}`]);
  const diff = coins - Number(u.coin_balance);
  if (diff > 0) await walletRepository.credit(u.id, diff, 'admin_adjust', `qa-mr-${tag}-${rid}`);
  if (diff < 0) await walletRepository.debit(u.id, -diff, 'admin_adjust', `qa-mr-${tag}-${rid}`);
  return u;
}
const balanceOf = async (id) => Number((await query('select coin_balance from users where id=$1', [id])).rows[0].coin_balance);
const gamesWonOf = async (id, seasonId) =>
  (await query('select games_won, games_played from player_season_stats where user_id=$1 and season_id=$2', [id, seasonId])).rows[0];

// Room ปลอมสำหรับเรียก persistOutcome ตรง ๆ — ไม่ผ่าน RoomManager/socket เลย (ครอบแค่ตรรกะคะแนน/ผู้ชนะ)
function fakeRoom(code, memberIds) {
  const room = new Room({
    code, hostId: 'p0', hostNickname: 'p0', hostSocketId: null, hostRejoinToken: 't0',
    hostUserId: memberIds[0], hostAvatar: null, mode: 'quiz', initialClueRounds: 1,
  });
  for (let i = 1; i < memberIds.length; i++) {
    room.players.set(`p${i}`, { nickname: `p${i}`, rejoinToken: `t${i}`, userId: memberIds[i], avatar: null });
  }
  return room;
}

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
  const server = http.createServer(createApp());
  // เก็บ ctx ไว้ด้วย — หมวด [7] ใช้ ctx.rooms.getRoom(code) แอบดู correct_choice ของคำถามปัจจุบัน
  // เพื่อคุมว่าใครควรตอบถูก/ผิด โดยไม่ต้องแก้โค้ดจริงให้ส่งเฉลยก่อนเวลา (payloads.js#quizQuestionPayload ตั้งใจไม่ส่ง)
  const { ctx } = createRealtimeServer(server);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const socks = [];
  const open = (s) => { socks.push(s); return s; };
  try {
    const realSeason = (await query('select id from seasons where ended_at is null')).rows[0];
    suspendedSeasonId = realSeason.id;
    await query('update seasons set ended_at = now() where id = $1', [realSeason.id]);
    const season = (await query("insert into seasons (name_th) values ('ฤดูกาลทดสอบ mode-rewards (qa)') returning id")).rows[0];
    createdSeasonIds.push(season.id);

    // ── 1) quizMode.persistOutcome — คะแนนสูงสุดชนะ ไม่มีใครได้เหรียญ ──
    console.log('\n[1] quiz — คะแนนสูงสุดชนะ');
    const A = await member('a'), B = await member('b'), C = await member('c');
    const room1 = fakeRoom('QZ001', [A.id, B.id, C.id]);
    room1.gameId = await gameRepository.createGame(room1.code);
    room1.scores.set('p0', 1500); // A ชนะ
    room1.scores.set('p1', 900);
    room1.scores.set('p2', 300);
    const awards1 = await quizMode.persistOutcome(room1);
    check('persistOutcome ไม่คืนเหรียญที่แจก (CF-10 — เล่นจบไม่ได้เหรียญ ไม่ว่าจะชนะหรือแพ้)', awards1 === undefined, JSON.stringify(awards1));
    check('A (คะแนนสูงสุด) ได้ games_won=1', (await gamesWonOf(A.id, season.id)).games_won === 1);
    const statsB = await gamesWonOf(B.id, season.id);
    check('B แพ้ → games_won=0 games_played=1', statsB.games_won === 0 && statsB.games_played === 1, JSON.stringify(statsB));
    check('ยอดเหรียญ A/B/C ไม่ขยับ (ยังเท่าค่าตั้งต้น 10)', (await balanceOf(A.id)) === 10 && (await balanceOf(B.id)) === 10 && (await balanceOf(C.id)) === 10);
    check('ไม่มีบรรทัด game_reward ในสมุดบัญชีของ A/B/C', (await query("select count(*)::int c from coin_transactions where user_id = any($1::bigint[]) and reason='game_reward'", [[A.id, B.id, C.id]])).rows[0].c === 0);

    // ── 2) quizMode.persistOutcome — เสมอกันที่คะแนนสูงสุด = ชนะร่วมกันทุกคน (สมมติฐานของ DEV) ──
    console.log('\n[2] quiz — เสมอกันที่คะแนนสูงสุด');
    const D = await member('d'), E = await member('e');
    const room2 = fakeRoom('QZ002', [D.id, E.id]);
    room2.gameId = await gameRepository.createGame(room2.code);
    room2.scores.set('p0', 700);
    room2.scores.set('p1', 700);
    await quizMode.persistOutcome(room2);
    check('เสมอกันที่คะแนนสูงสุด → ชนะร่วมกันทั้งคู่', (await gamesWonOf(D.id, season.id)).games_won === 1 && (await gamesWonOf(E.id, season.id)).games_won === 1);

    // ── 3) quizMode.persistOutcome — ไม่มีใครตอบถูกเลย (คะแนน 0 ทุกคน) = ไม่มีใครชนะ แต่สถิติยังบันทึก ──
    console.log('\n[3] quiz — คะแนน 0 ทุกคน ไม่มีใครชนะ');
    const F = await member('f'), G = await member('g'), H = await member('h');
    const room3 = fakeRoom('QZ003', [F.id, G.id, H.id]);
    room3.gameId = await gameRepository.createGame(room3.code);
    // ไม่ตั้งคะแนนเลย (ทุกคน 0)
    await quizMode.persistOutcome(room3);
    check('ไม่มีใครชนะเมื่อคะแนน 0 ทุกคน (ไม่ใช่ "ทุกคนชนะร่วมกันที่ 0")', (await gamesWonOf(F.id, season.id)).games_won === 0 && (await gamesWonOf(G.id, season.id)).games_won === 0 && (await gamesWonOf(H.id, season.id)).games_won === 0);
    check('แต่สถิติยังบันทึกครบทุกคน (เล่นจบ ≠ ต้องชนะ)', (await gamesWonOf(F.id, season.id)).games_played === 1 && (await gamesWonOf(G.id, season.id)).games_played === 1 && (await gamesWonOf(H.id, season.id)).games_played === 1);

    // ── 4) whoamiMode.persistOutcome — คนที่ใช้คำถามน้อยกว่าจนทายถูก = คะแนนสูงกว่า = ชนะ ──
    console.log('\n[4] whoami — คะแนนสูงสุดชนะ (guest ถูกข้าม)');
    const I = await member('i'), J = await member('j');
    const room4 = fakeRoom('WM001', [I.id, J.id]);
    room4.players.set('p2', { nickname: 'guest', rejoinToken: 't2', userId: null, avatar: null }); // guest ไม่มีบัญชี
    room4.gameId = await gameRepository.createGame(room4.code);
    room4.scores.set('p0', 900); // I ทายถูกไวกว่า
    room4.scores.set('p1', 600);
    // p2 (guest) ไม่มีคะแนน — ไม่ควรพังอะไรแม้ userId เป็น null
    await whoamiMode.persistOutcome(room4);
    check('I (คะแนนสูงสุด) ชนะ', (await gamesWonOf(I.id, season.id)).games_won === 1);
    check('J แพ้', (await gamesWonOf(J.id, season.id)).games_won === 0);
    check('guest ถูกข้าม ไม่มีสถิติ (บันทึกแค่ 2 คนที่เป็นสมาชิก)', (await query('select count(*)::int c from season_game_results where game_id = $1', [room4.gameId])).rows[0].c === 2);

    // ── 5) เกมที่ 2 ในห้องเดิม — คนที่นำคะแนนสะสมจากเกม 1 แพ้เกม 2 ต้องถูกบันทึกว่า "แพ้เกมนี้" (Open Issue #31) ──
    // จำลองสองเกมติดกันในห้องเดียวโดยไม่ผ่าน socket/RoomManager — เรียก snapshotScoresForRound() ตรงจุดเดียวกัน
    // ที่ quizMode.startRound เรียกจริงตอนเริ่มเกมใหม่ในห้องเดิม (Room.js/quizMode.js#startRound)
    console.log('\n[5] quiz — เกมที่ 2 ในห้องเดิม: ผู้นำคะแนนสะสมจากเกม 1 แพ้เกม 2 ต้องถูกบันทึกว่าแพ้ (#31)');
    const N2 = await member('n2'), O2 = await member('o2');
    const room5 = fakeRoom('QZ005', [N2.id, O2.id]);
    room5.gameId = await gameRepository.createGame(room5.code);

    // เกม 1: N2 ชนะขาด (5000 vs 1000)
    room5.snapshotScoresForRound(); // เทียบเท่า startRound ของเกม 1 (เส้นฐานว่าง)
    room5.addPoints('p0', 5000);
    room5.addPoints('p1', 1000);
    await quizMode.persistOutcome(room5);
    check('เกม 1: N2 (คะแนนสูงสุด) ชนะ', (await gamesWonOf(N2.id, season.id)).games_won === 1);
    check('เกม 1: O2 แพ้', (await gamesWonOf(O2.id, season.id)).games_won === 0);

    // เกม 2 ในห้องเดิม (room.scores สะสมของเกม 1 ยังอยู่ตาม design — resetRoundState ไม่ล้าง scores):
    // N2 ได้ 0 แต้มในเกมนี้ (แต่คะแนนสะสมรวมยังนำอยู่ 5000), O2 ตอบถูกได้ 800 แต้มในเกมนี้ = ชนะเกม 2 จริง
    room5.snapshotScoresForRound(); // เทียบเท่า startRound ของเกม 2 — เส้นฐานใหม่ = คะแนนสะสมล่าสุด (5000/1000)
    room5.addPoints('p1', 800); // N2 ไม่ได้แต้มเพิ่มเลยในเกมนี้
    await quizMode.persistOutcome(room5);
    const n2AfterGame2 = await gamesWonOf(N2.id, season.id);
    const o2AfterGame2 = await gamesWonOf(O2.id, season.id);
    check(
      'เกม 2: N2 ยังนำคะแนนสะสมทั้งห้อง (5000 > 1800) แต่ได้ 0 แต้มในเกมนี้ → games_won ต้องไม่ขยับจาก 1 (ไม่ใช่ 2)',
      n2AfterGame2.games_won === 1 && n2AfterGame2.games_played === 2,
      JSON.stringify(n2AfterGame2)
    );
    check(
      'เกม 2: O2 ทำคะแนนสูงสุด**ของเกมนี้**จริง (800 > 0) → ต้องถูกบันทึกว่าชนะเกมนี้ games_won=1',
      o2AfterGame2.games_won === 1 && o2AfterGame2.games_played === 2,
      JSON.stringify(o2AfterGame2)
    );

    // ── 6) เกมใครคือใครจริงผ่าน socket 1 รอบ — พิสูจน์การเดินสายจริงของ whoamiFlow.js ──
    console.log('\n[6] whoami เกมจริงผ่าน socket — จบรอบด้วยการใช้ครบ WHOAMI_MAX_TURNS (ไม่มีใครทายถูกเลย)');
    const K = await member('k'), L = await member('l'), M = await member('m');
    const [sK, sL, sM] = await Promise.all([K, L, M].map(async (u) => open(await connect(port, signAuthToken(u)))));
    sK.emit('createRoom', { pid: `qa-mr-k-${rid}`, mode: 'whoami', clueRounds: 1 });
    const created = await race(sK, ['roomCreated']);
    check('K สร้างห้องได้', created.event === 'roomCreated', JSON.stringify(created));
    const code = created.payload.code;
    sL.emit('joinRoom', { code, pid: `qa-mr-l-${rid}` });
    const joinedL = await race(sL, ['roomJoined', 'gameError']);
    check('L เข้าห้องได้', joinedL.event === 'roomJoined', JSON.stringify(joinedL));
    sM.emit('joinRoom', { code, pid: `qa-mr-m-${rid}` });
    const joinedM = await race(sM, ['roomJoined', 'gameError']);
    check('M เข้าห้องได้', joinedM.event === 'roomJoined', JSON.stringify(joinedM));

    // ฟัง whoamiRoundStarted ทั้งสามคนพร้อมกัน (แต่ละคนได้ entityChoices ของตัวเอง ใช้เดา guess ได้เลย
    // โดยไม่ต้องรู้ตัวตนจริงของตัวเอง — ทายผิดก็ได้ จุดประสงค์แค่ให้ตาเดินไปจนจบเกม ไม่ใช่ทดสอบความแม่นของการทาย)
    const bySock = new Map([[`qa-mr-k-${rid}`, sK], [`qa-mr-l-${rid}`, sL], [`qa-mr-m-${rid}`, sM]]);
    const startedPromises = [sK, sL, sM].map((s) => race(s, ['whoamiRoundStarted'], 4000));
    sK.emit('startRound');
    const [startedK] = await Promise.all(startedPromises);
    check('เกมใครคือใครเริ่มได้', startedK.event === 'whoamiRoundStarted', JSON.stringify(startedK));
    const guessChoiceIdOf = new Map();
    for (const s of [sK, sL, sM]) guessChoiceIdOf.set(s, startedK.payload.entityChoices[0]?.id);

    // whoamiTurnUpdate เป็น broadcast ทั้งห้อง — ทุก socket เห็นทุกตา ไม่ใช่แค่คนที่เพิ่งกระทำ ถ้าฟังจาก
    // "คนล่าสุดที่กระทำ" แต่ละรอบ อาจไปเจอสำเนา broadcast เก่าของตาก่อนหน้าที่ยังมาไม่ถึง socket นั้น (race
    // ข้ามการเชื่อมต่อจริง) จึงฟังจาก sK ตัวเดียวตลอด (อยู่ในห้องตั้งแต่ต้นจนจบ) แล้วกรองด้วย meta.pid ให้ตรง
    // กับคนที่เพิ่งสั่งไปจริง ๆ ทิ้ง event ที่ไม่ตรง (เป็นแค่การแจ้งเตือนตาของคนอื่นที่มาไม่ตรงจังหวะ)
    function waitForOwnTurnUpdate(actorPid, timeoutMs = 4000) {
      return new Promise((resolve) => {
        const deadline = Date.now() + timeoutMs;
        const onUpdate = (payload) => { if (payload?.meta?.pid === actorPid) settle({ event: 'whoamiTurnUpdate', payload }); };
        const onReveal = (payload) => settle({ event: 'whoamiReveal', payload });
        const onError = (payload) => settle({ event: 'gameError', payload });
        let t;
        const settle = (result) => { clearTimeout(t); sK.off('whoamiTurnUpdate', onUpdate); sK.off('whoamiReveal', onReveal); sK.off('gameError', onError); resolve(result); };
        const arm = () => { t = setTimeout(() => settle({ event: '__timeout' }), Math.max(0, deadline - Date.now())); };
        sK.on('whoamiTurnUpdate', onUpdate); sK.on('whoamiReveal', onReveal); sK.on('gameError', onError);
        arm();
      });
    }

    // ทุกตาถึงใครก็ให้คนนั้น "ทาย" ทันที (ผิดก็ได้ — ไม่ต้องรอ timer จริง เพราะ submitGuess เดินตาเองไม่ต้องรอคนอื่นตอบ)
    // จบรอบได้สองทาง: ทายถูกครบทุกคน หรือใช้ครบ WHOAMI_MAX_TURNS (15) — ทางไหนก็พิสูจน์ได้ว่า wiring ทำงานจริง
    let turnInfo = startedK.payload;
    let revealPayload = null;
    for (let i = 0; i < 20 && !revealPayload; i++) {
      const actorPid = turnInfo.currentTurnId;
      const askerSock = bySock.get(actorPid);
      askerSock.emit('whoamiSubmitGuess', guessChoiceIdOf.get(askerSock));
      const afterGuess = await waitForOwnTurnUpdate(actorPid);
      if (afterGuess.event === 'whoamiReveal') { revealPayload = afterGuess.payload; break; }
      if (afterGuess.event !== 'whoamiTurnUpdate') break;
      turnInfo = afterGuess.payload;
    }
    check('รอบจบด้วย whoamiReveal จริง (ครบ WHOAMI_MAX_TURNS)', revealPayload !== null, JSON.stringify(revealPayload));

    // รอสักครู่ให้ persistOutcome (async) เขียนฐานเสร็จ — และพิสูจน์ว่าไม่มี event เหรียญยิงออกมา
    const coinsK = await race(sK, ['coinsEarned'], 1500);
    check('K ไม่ได้ event coinsEarned หลังเกมจบ (CF-10 — เล่นจบไม่ได้เหรียญ)', coinsK.event === '__timeout', JSON.stringify(coinsK));
    await sleep(300);
    const statsK = await gamesWonOf(K.id, season.id);
    check('สถิติของ K ถูกบันทึกลงฐานจริงจากเกมที่เล่นผ่าน socket', statsK.games_played === 1, JSON.stringify(statsK));

    // ── 7) สองเกมทายคำถามติดกันในห้องเดียวผ่าน socket จริง — คนละคนชนะแต่ละเกม (regression ของ #31/#32) ──
    // ก่อนแก้ #31: ผู้เล่นที่นำคะแนนสะสมจากเกม 1 จะถูกบันทึกว่าชนะเกม 2 ต่อไปแม้ทำ 0 แต้มในเกมนั้น
    console.log('\n[7] quiz เกมจริงผ่าน socket — 2 เกมติดกันในห้องเดียว คนละคนชนะแต่ละเกม');
    const Q1 = await member('q1'), Q2 = await member('q2'), Q3 = await member('q3');
    const [sQ1, sQ2, sQ3] = await Promise.all(
      [Q1, Q2, Q3].map(async (u) => open(await connect(port, signAuthToken(u))))
    );
    const pidQ1 = `qa-mr-q1-${rid}`, pidQ2 = `qa-mr-q2-${rid}`, pidQ3 = `qa-mr-q3-${rid}`;
    sQ1.emit('createRoom', { pid: pidQ1, mode: 'quiz', clueRounds: 1 });
    const createdQ = await race(sQ1, ['roomCreated']);
    check('Q1 สร้างห้อง quiz ได้', createdQ.event === 'roomCreated', JSON.stringify(createdQ));
    const codeQ = createdQ.payload.code;
    sQ2.emit('joinRoom', { code: codeQ, pid: pidQ2 });
    const joinedQ2 = await race(sQ2, ['roomJoined', 'gameError']);
    check('Q2 เข้าห้องได้', joinedQ2.event === 'roomJoined', JSON.stringify(joinedQ2));
    sQ3.emit('joinRoom', { code: codeQ, pid: pidQ3 });
    const joinedQ3 = await race(sQ3, ['roomJoined', 'gameError']);
    check('Q3 เข้าห้องได้', joinedQ3.event === 'roomJoined', JSON.stringify(joinedQ3));

    const pidToSockQ = new Map([[pidQ1, sQ1], [pidQ2, sQ2], [pidQ3, sQ3]]);

    // เล่นเกมเดียวให้จบเต็ม 8 ข้อ ผ่าน socket จริง — correctPid ตอบถูกทุกข้อ (ชนะขาด) คนอื่นตอบผิดตั้งใจทุกข้อ
    // (แพ้ชัด ๆ ไม่มีทางเสมอ) ดู correct_choice จาก ctx.rooms.getRoom(code) ตรงๆ เพราะ payload ที่ client
    // เห็นไม่มีเฉลยก่อนเวลา (payloads.js#quizQuestionPayload ตั้งใจไม่ส่ง)
    // firstQuestionEvent = payload ของคำถามข้อแรกที่ได้จากการเริ่มเกม (เริ่มนับจากตรงนั้น ไม่ใช่รอ 'quizQuestion'
    // ซ้ำอีกรอบ เพราะ broadcast แรกถูกใช้ไปแล้วตอนยืนยันว่าเกมเริ่มสำเร็จ — รออีกทีจะ timeout เพราะไม่มีรอบใหม่มาซ้ำ)
    async function playFullQuizGameViaSocket(observerSock, correctPid, firstQuestionEvent) {
      let qEvent = firstQuestionEvent;
      for (let q = 0; q < QUIZ_QUESTION_COUNT; q++) {
        if (!qEvent || qEvent.event !== 'quizQuestion') return { ok: false, stage: `question ${q}`, qEvent };
        const room = ctx.rooms.getRoom(codeQ);
        const correctChoice = room.quizQuestions[room.quizIndex].correct_choice;
        const wrongChoice = QUIZ_CHOICES.find((c) => c !== correctChoice);
        for (const [pid, sock] of pidToSockQ) {
          sock.emit('submitAnswer', pid === correctPid ? correctChoice : wrongChoice);
        }
        const revealEvent = await race(observerSock, ['quizQuestionReveal'], 4000);
        if (revealEvent.event !== 'quizQuestionReveal') return { ok: false, stage: `reveal ${q}`, revealEvent };
        if (q < QUIZ_QUESTION_COUNT - 1) {
          qEvent = await race(observerSock, ['quizQuestion'], 6000);
        }
      }
      const finishedEvent = await race(observerSock, ['quizFinished'], 6000);
      return { ok: finishedEvent.event === 'quizFinished', finishedEvent };
    }

    // เกม 1: Q1 ตอบถูกทุกข้อ ชนะขาด
    const startedQPromises = [sQ1, sQ2, sQ3].map((s) => race(s, ['quizQuestion'], 4000));
    sQ1.emit('startRound');
    const [startedQ1] = await Promise.all(startedQPromises);
    check('เกม 1 quiz เริ่มได้', startedQ1.event === 'quizQuestion', JSON.stringify(startedQ1));
    const game1Result = await playFullQuizGameViaSocket(sQ1, pidQ1, startedQ1);
    check('เกม 1 (quiz ผ่าน socket จริง) เล่นจบครบ 8 ข้อ', game1Result.ok, JSON.stringify(game1Result));
    await sleep(300); // ให้ persistOutcome (async) ของเกม 1 เขียนฐานเสร็จก่อนอ่าน
    const q1AfterGame1 = await gamesWonOf(Q1.id, season.id);
    const q2AfterGame1 = await gamesWonOf(Q2.id, season.id);
    check('เกม 1: Q1 (ตอบถูกทุกข้อ) ชนะ games_won=1', q1AfterGame1.games_won === 1, JSON.stringify(q1AfterGame1));
    check('เกม 1: Q2 (ตอบผิดทุกข้อ) แพ้ games_won=0', q2AfterGame1.games_won === 0, JSON.stringify(q2AfterGame1));

    // กลับห้องรอแล้วเริ่มเกม 2 ในห้องเดิม — คราวนี้ Q2 ตอบถูกทุกข้อแทน (Q1 คือผู้นำคะแนนสะสมจากเกม 1 แต่ต้องแพ้เกมนี้)
    sQ1.emit('playAgain');
    const backToLobbyEvent = await race(sQ1, ['backToLobby'], 4000);
    check('กลับห้องรอได้หลังเกม 1 จบ', backToLobbyEvent.event === 'backToLobby', JSON.stringify(backToLobbyEvent));
    const startedQ2Promises = [sQ1, sQ2, sQ3].map((s) => race(s, ['quizQuestion'], 4000));
    sQ1.emit('startRound');
    const [startedQ2] = await Promise.all(startedQ2Promises);
    check('เกม 2 quiz เริ่มได้ในห้องเดิม', startedQ2.event === 'quizQuestion', JSON.stringify(startedQ2));
    const game2Result = await playFullQuizGameViaSocket(sQ1, pidQ2, startedQ2);
    check('เกม 2 (ในห้องเดิม ผ่าน socket จริง) เล่นจบครบ 8 ข้อ', game2Result.ok, JSON.stringify(game2Result));
    await sleep(300);
    const q1AfterGame2 = await gamesWonOf(Q1.id, season.id);
    const q2AfterGame2 = await gamesWonOf(Q2.id, season.id);
    check(
      'เกม 2: Q1 ยังนำคะแนนสะสมทั้งห้องจากเกม 1 แต่ตอบผิดทุกข้อในเกมนี้ → games_won ต้องไม่ขยับจาก 1 (แก้ Open Issue #31)',
      q1AfterGame2.games_won === 1 && q1AfterGame2.games_played === 2,
      JSON.stringify(q1AfterGame2)
    );
    check(
      'เกม 2: Q2 ตอบถูกทุกข้อในเกมนี้จริง → ต้องถูกบันทึกว่าชนะเกมนี้ games_won=1',
      q2AfterGame2.games_won === 1 && q2AfterGame2.games_played === 2,
      JSON.stringify(q2AfterGame2)
    );
    check(
      'เล่น quiz จบ 2 เกมผ่าน socket จริงแล้ว ยอดเหรียญ Q1/Q2/Q3 ไม่ขยับ และไม่มีบรรทัด game_reward (CF-10)',
      (await balanceOf(Q1.id)) === 10 && (await balanceOf(Q2.id)) === 10 && (await balanceOf(Q3.id)) === 10
        && (await query("select count(*)::int c from coin_transactions where user_id = any($1::bigint[]) and reason='game_reward'", [[Q1.id, Q2.id, Q3.id]])).rows[0].c === 0
    );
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
  console.error('เทสต์พังกลางทาง:', e);
  try { await cleanup(); await closePool(); } catch (_) { /* ไม่มีอะไรทำต่อ */ }
  process.exit(1);
});

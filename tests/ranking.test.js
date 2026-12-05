// เฟส 2 (plan.md T-205, T-206) — อันดับฤดูกาลด้วยตัวตัดเสมอ "ใครทำสถิติได้ก่อน" (design.md §3.4 RK-1…RK-6)
//
// ต้องมี Postgres จริง (ใช้ .env ของเครื่อง) และต้องรัน migration 2026-09-12-membership-rules.sql แล้ว
//
// สิ่งที่พิสูจน์:
//   · RK-2  คนที่ไปถึงยอดชนะปัจจุบัน "ก่อน" ได้อันดับดีกว่า เมื่อ games_won และ games_played เท่ากัน
//   · RK-3  finished_at เท่ากันเป๊ะ → user_id ASC (ผลคงที่เมื่อรันซ้ำ)
//   · RK-4  เกณฑ์ที่ตารางคะแนนแสดง (findLeaderboard) กับเกณฑ์ที่ใช้แจกกรอบ (rollover) ตรงกันทุกตำแหน่ง —
//           เทียบผลจริงของสองฟังก์ชัน ไม่ใช่เชื่อคำบรรยาย (design.md R-2)
//   · RK-5  บัญชี is_active=false ถูกคัดออกทั้งสองที่ แม้สถิติจะดีที่สุด
//   · RK-6  กรอบรางวัลแจกอันดับ 1/2/3 คนละแบบ (rank_1_s / rank_2_s / rank_3_s) และกรอบเก่า champion_s/top_ten_s ไม่ถูกแจก
//   · §2.3  invariant: player_season_stats ต้องเท่ากับยอดนับจาก season_game_results (คิวรีสอบทานต้องได้ 0 แถว)
//   · §2.2  CHECK (NOT blacksheep_won OR was_blacksheep) ทำงานจริงที่ระดับฐานข้อมูล
//   · #35   เกมที่จบพร้อมกันและมีสมาชิกซ้ำกัน 2 คนในลำดับสลับกัน ต้อง commit ครบทุกเกม (ไม่ deadlock 40P01 → สถิติไม่หาย)
//
// ใช้วิธีเดียวกับ profile-frames.test.js: พักฤดูกาลจริง → เปิดฤดูกาลทดสอบ → ใส่ผลเฉพาะ fixture → rollover →
// เก็บกวาด → คืนฤดูกาลจริง · ห้ามให้เทสต์แตะสถิติหรือกรอบของบัญชีจริง
process.env.RELEASE_MODE = process.env.RELEASE_MODE || 'full'; // ชุดนี้ทดสอบเส้นทางเต็ม (design.md RM-12) — ต้องตั้งก่อน require โค้ด server
const ROOT = require('path').join(__dirname, '..');
const { query, closePool } = require(ROOT + '/server/src/db/pool');
const authService = require(ROOT + '/server/src/auth/authService');
const playerRepository = require(ROOT + '/server/src/db/repositories/playerRepository');
const seasonRepository = require(ROOT + '/server/src/db/repositories/seasonRepository');
const { STATS_LOG_MISMATCH_SQL } = require(ROOT + '/server/src/db/rankingQuery');

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => {
  if (ok) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' :: ' + extra : '')); }
};
const rid = Math.random().toString(36).slice(2, 8);

const createdUserIds = [];
const createdSeasonIds = [];
const createdGameIds = [];
let suspendedSeasonId = null;

async function cleanup() {
  await query('delete from coin_transactions where user_id = any($1::bigint[])', [createdUserIds]);
  await query('delete from users where id = any($1::bigint[])', [createdUserIds]);
  if (createdSeasonIds.length > 0) {
    await query('delete from user_frames where season_id = any($1::int[])', [createdSeasonIds]);
    await query('delete from season_game_results where season_id = any($1::int[])', [createdSeasonIds]);
    await query('delete from player_season_stats where season_id = any($1::int[])', [createdSeasonIds]);
    await query('delete from seasons where id = any($1::int[])', [createdSeasonIds]);
    createdSeasonIds.length = 0;
  }
  // games ต้องลบหลัง season_game_results (FK ON DELETE SET NULL จึงไม่พังถ้าลำดับสลับ แต่ลบหลังให้ชัด) — ห้ามทิ้งแถวไว้ในฐาน dev
  if (createdGameIds.length > 0) {
    await query('delete from games where id = any($1::int[])', [createdGameIds]);
    createdGameIds.length = 0;
  }
  if (suspendedSeasonId !== null) {
    await query('update seasons set ended_at = null where id = $1', [suspendedSeasonId]);
    suspendedSeasonId = null;
  }
}

async function newUser(tag) {
  const u = await authService.loginWithGoogle({
    googleId: `qa-rank-${tag}-${rid}`, email: `qa-rank-${tag}-${rid}@example.test`, displayName: `QA rank ${tag}`,
  });
  createdUserIds.push(u.id);
  return u.id;
}

// บันทึกผล 1 เกมผ่านเส้นทางจริง แล้วตรึง finished_at ให้เป็นค่าที่กำหนด เพื่อให้ลำดับเวลาในเทสต์ไม่ขึ้นกับนาฬิกาเครื่อง
async function playGame(results, finishedAt) {
  const written = await playerRepository.recordGameResults(null, results);
  await query('update season_game_results set finished_at = $1 where id = any($2::bigint[])', [finishedAt, written.map((w) => w.resultId)]);
  return written;
}

const T = (min) => new Date(Date.UTC(2026, 8, 13, 10, min, 0));

(async () => {
  try {
    const realSeason = (await query('select id from seasons where ended_at is null')).rows[0];
    if (!realSeason) throw new Error('ไม่มีฤดูกาลเปิดอยู่ — รัน db:migrate ก่อน');
    suspendedSeasonId = realSeason.id;
    await query('update seasons set ended_at = now() where id = $1', [realSeason.id]);
    const season = (await query("insert into seasons (name_th) values ('ฤดูกาลทดสอบอันดับ (qa)') returning id")).rows[0];
    createdSeasonIds.push(season.id);

    const A = await newUser('a');
    const B = await newUser('b');
    const C = await newUser('c');
    const D = await newUser('d'); // จะถูกปิดบัญชี
    const guest = null;

    // ── 1) ทรานแซกชันเดียว + guest ถูกข้าม ─────────────────────────────────
    console.log('\n[1] recordGameResults เขียนสองตารางพร้อมกัน');
    const g1 = await playGame([
      { userId: A, won: true, wasBlacksheep: false, blacksheepWon: false },
      { userId: B, won: false, wasBlacksheep: true, blacksheepWon: false },
      { userId: guest, won: false, wasBlacksheep: false, blacksheepWon: false },
    ], T(1));
    check('คืน resultId เฉพาะสมาชิก (guest ถูกข้าม)', g1.length === 2 && g1.every((w) => w.resultId), JSON.stringify(g1));
    const logA = await query('select count(*)::int c from season_game_results where user_id=$1 and season_id=$2', [A, season.id]);
    const statA = await query('select games_played, games_won from player_season_stats where user_id=$1 and season_id=$2', [A, season.id]);
    check('log 1 แถว และยอดรวม played=1 won=1 ในคราวเดียว', logA.rows[0].c === 1 && statA.rows[0].games_played === 1 && statA.rows[0].games_won === 1, JSON.stringify(statA.rows));
    const statB = await query('select times_as_blacksheep, blacksheep_wins from player_season_stats where user_id=$1 and season_id=$2', [B, season.id]);
    check('แกะดำที่แพ้: times_as_blacksheep=1 blacksheep_wins=0', statB.rows[0].times_as_blacksheep === 1 && statB.rows[0].blacksheep_wins === 0, JSON.stringify(statB.rows));

    let bad = null;
    try {
      await query("insert into season_game_results (season_id, user_id, won, was_blacksheep, blacksheep_won) values ($1, $2, true, false, true)", [season.id, A]);
    } catch (e) { bad = e; }
    check('CHECK: blacksheep_won โดยไม่เป็นแกะดำ ถูกปฏิเสธที่ระดับฐานข้อมูล', bad && bad.code === '23514', bad?.message);

    // ── 2) RK-2 ตัวตัดเสมอ "ใครถึงก่อน" ─────────────────────────────────────
    console.log('\n[2] RK-2 — เสมอกันทุกอย่าง คนที่ถึงยอดชนะก่อนได้อันดับดีกว่า');
    // เกม 2: B ชนะ (B: played 2 won 1) · A แพ้ (A: played 2 won 1) → เสมอกันหมด แต่ A ชนะครั้งแรกตั้งแต่เกม 1
    await playGame([
      { userId: A, won: false, wasBlacksheep: false, blacksheepWon: false },
      { userId: B, won: true, wasBlacksheep: false, blacksheepWon: false },
    ], T(2));
    let board = await playerRepository.findLeaderboard(20);
    const names = (rows) => rows.map((r) => r.publicName);
    const nameOf = async (id) => (await query('select public_name n from users where id=$1', [id])).rows[0].n;
    const [nA, nB, nC, nD] = await Promise.all([A, B, C, D].map(nameOf));
    check('A (ถึง 1 ชนะตอน 10:01) นำ B (ถึง 1 ชนะตอน 10:02) แม้ยอดเท่ากัน', names(board).indexOf(nA) < names(board).indexOf(nB), JSON.stringify(names(board)));
    check('rank ที่ server ส่งมาเป็น 1,2 ตามลำดับ', board[0].rank === 1 && board[1].rank === 2, JSON.stringify(board.map((r) => r.rank)));

    // เกม 3: B ชนะครั้งที่ 2 (10:03) · เกม 4: A ชนะครั้งที่ 2 (10:04) → played 3 won 2 ทั้งคู่ แต่ B ถึง 2 ชนะก่อน
    await playGame([
      { userId: A, won: false, wasBlacksheep: false, blacksheepWon: false },
      { userId: B, won: true, wasBlacksheep: false, blacksheepWon: false },
    ], T(3));
    await playGame([
      { userId: A, won: true, wasBlacksheep: false, blacksheepWon: false },
      { userId: B, won: false, wasBlacksheep: false, blacksheepWon: false },
    ], T(4));
    board = await playerRepository.findLeaderboard(20);
    check('ยอดกลับมาเท่ากัน (3/2) แต่ตอนนี้ B ถึง 2 ชนะก่อน → B นำ A (ตัวตัดเสมอดูเวลาของชัยชนะลำดับที่ games_won ไม่ใช่ครั้งแรก)',
      names(board).indexOf(nB) < names(board).indexOf(nA), JSON.stringify(board.map((r) => [r.publicName, r.gamesPlayed, r.gamesWon])));

    // ── 3) RK-3 finished_at เท่ากันเป๊ะ → user_id ASC ─────────────────────
    console.log('\n[3] RK-3 — เวลาเท่ากันเป๊ะ ตัดด้วย user_id เพื่อให้ผลคงที่');
    await playGame([
      { userId: C, won: true, wasBlacksheep: false, blacksheepWon: false },
      { userId: D, won: true, wasBlacksheep: false, blacksheepWon: false },
    ], T(5));
    board = await playerRepository.findLeaderboard(20);
    const iC = names(board).indexOf(nC), iD = names(board).indexOf(nD);
    check('C และ D ชนะเกมเดียวกันเวลาเดียวกัน → คน user_id น้อยกว่ามาก่อน', (C < D ? iC < iD : iD < iC), JSON.stringify(names(board)));
    const twice = await playerRepository.findLeaderboard(20);
    check('รันซ้ำได้ลำดับเดิมทุกตำแหน่ง', JSON.stringify(names(twice)) === JSON.stringify(names(board)));

    // ── 4) RK-5 บัญชีปิดถูกคัดออกทั้งสองที่ ─────────────────────────────
    console.log('\n[4] RK-5 — is_active=false ไม่กินสล็อตอันดับ');
    // ให้ D เก่งที่สุดก่อน แล้วปิดบัญชี
    await playGame([{ userId: D, won: true, wasBlacksheep: false, blacksheepWon: false }], T(6));
    await playGame([{ userId: D, won: true, wasBlacksheep: false, blacksheepWon: false }], T(7));
    await playGame([{ userId: D, won: true, wasBlacksheep: false, blacksheepWon: false }], T(8));
    board = await playerRepository.findLeaderboard(20);
    check('ก่อนปิดบัญชี D (4 ชนะ) อยู่อันดับ 1', board[0].publicName === nD, JSON.stringify(names(board)));
    await query('update users set is_active = false where id = $1', [D]);
    board = await playerRepository.findLeaderboard(20);
    check('ปิดบัญชีแล้ว D หายจากตารางคะแนน', !names(board).includes(nD), JSON.stringify(names(board)));
    check('อันดับของคนที่เหลือเลื่อนขึ้นต่อเนื่อง 1,2,3 ไม่มีรูโหว่', board.map((r) => r.rank).join(',') === '1,2,3', JSON.stringify(board.map((r) => r.rank)));

    // ── 5) RK-4 + RK-6 — ตอนแสดงกับตอนแจกตรงกัน · top 3 คนละกรอบ ────────
    console.log('\n[5] RK-4/RK-6 — rollover แจกกรอบตามอันดับเดียวกับที่ตารางแสดง');
    // สภาพตอนนี้: B (3/2 ถึงก่อน) · A (3/2) · C (1/1) · D ปิดบัญชี
    const shown = board.map((r) => r.publicName);
    const strays = await query('select user_id from player_season_stats where season_id = $1 and user_id <> all($2::bigint[])', [season.id, [A, B, C, D]]);
    if (strays.rowCount > 0) throw new Error('ฤดูกาลทดสอบมีสถิติของบัญชีอื่นปนอยู่ — หยุดก่อนแจกกรอบ');

    const dry = await seasonRepository.rollover({ force: true, dryRun: true });
    check('dry-run ได้ 3 รางวัล', dry.status === 'dry_run' && dry.awards.length === 3, JSON.stringify(dry.awards));
    const awardedNames = await Promise.all(dry.awards.sort((x, y) => x.rank - y.rank).map((a) => nameOf(a.userId)));
    check('ลำดับที่แจกตรงกับลำดับที่ตารางแสดง ทุกตำแหน่ง', JSON.stringify(awardedNames) === JSON.stringify(shown), `แจก ${JSON.stringify(awardedNames)} vs แสดง ${JSON.stringify(shown)}`);
    const codes = dry.awards.sort((x, y) => x.rank - y.rank).map((a) => a.code);
    check('อันดับ 1/2/3 ได้ rank_1_s / rank_2_s / rank_3_s คนละแบบ', codes.join(',') === 'rank_1_s,rank_2_s,rank_3_s', codes.join(','));
    check('กรอบเก่า champion_s / top_ten_s ไม่ถูกแจก', !codes.includes('champion_s') && !codes.includes('top_ten_s'));
    check('D ที่ถูกปิดบัญชีไม่ได้กรอบแม้ยอดดีที่สุด', !dry.awards.some((a) => String(a.userId) === String(D)));

    const rolled = await seasonRepository.rollover({ force: true });
    check('ปิดฤดูกาลทดสอบได้', rolled.status === 'rolled', JSON.stringify(rolled));
    if (rolled.opened) createdSeasonIds.push(rolled.opened.id);
    const frames = await query("select user_id, frame_code from user_frames where season_id=$1 and source='rank' order by frame_code", [season.id]);
    check('user_frames มี 3 แถวตรงกับ dry-run', frames.rowCount === 3 && frames.rows.map((r) => r.frame_code).join(',') === 'rank_1_s,rank_2_s,rank_3_s', JSON.stringify(frames.rows));

    // ── 6) §2.3 invariant ────────────────────────────────────────────────
    console.log('\n[6] invariant — ยอดรวมต้องเท่ากับ log');
    const mismatch = await query(STATS_LOG_MISMATCH_SQL);
    check('คิวรีสอบทานได้ 0 แถว (ทั้งฐาน ไม่ใช่แค่ฤดูกาลทดสอบ)', mismatch.rowCount === 0, JSON.stringify(mismatch.rows));
    // ทำให้ผิดโดยตั้งใจ แล้วดูว่าคิวรีจับได้
    await query('update player_season_stats set games_won = games_won + 1 where user_id=$1 and season_id=$2', [A, season.id]);
    const caught = await query(STATS_LOG_MISMATCH_SQL);
    check('เขียนยอดรวมเบี้ยวโดยไม่มี log → คิวรีสอบทานจับได้', caught.rowCount === 1 && String(caught.rows[0].user_id) === String(A), JSON.stringify(caught.rows));
    await query('update player_season_stats set games_won = games_won - 1 where user_id=$1 and season_id=$2', [A, season.id]);

    // ── 7) #35 เกมที่จบพร้อมกัน สมาชิกซ้ำกัน 2 คนในลำดับสลับกัน ──────────────
    console.log('\n[7] #35 — จบพร้อมกัน 20 เกม สมาชิก A/B ลำดับสลับกัน ต้อง commit ครบ ไม่ deadlock');
    // หลัง rollover ข้างบน ฤดูกาลที่เปิดอยู่คือฤดูกาลใหม่ที่ rollover เปิดให้ (อยู่ใน createdSeasonIds แล้ว เก็บกวาดได้)
    const raceSeasonId = await playerRepository.currentSeasonId();
    check('มีฤดูกาลเปิดอยู่ และเป็นฤดูกาลของเทสต์ (ไม่ใช่ฤดูกาลจริง)', raceSeasonId !== null && createdSeasonIds.includes(raceSeasonId), String(raceSeasonId));
    const RACE_N = 20;
    const gameIds = [];
    for (let i = 0; i < RACE_N; i++) {
      const g = await query("insert into games (room_code) values ($1) returning id", [`QA${rid}${i}`.slice(0, 12)]);
      createdGameIds.push(g.rows[0].id);
      gameIds.push(g.rows[0].id);
    }
    const [lo, hi] = A < B ? [A, B] : [B, A];
    const member = (userId) => ({ userId, won: false, wasBlacksheep: false, blacksheepWon: false });
    const settled = await Promise.allSettled(gameIds.map((gid, i) =>
      // เกมคู่ = lo,hi · เกมคี่ = hi,lo — เหมือน turnOrder จริงที่ต่างห้องเรียงผู้เล่นคนละแบบ
      playerRepository.recordGameResults(gid, i % 2 === 0 ? [member(lo), member(hi)] : [member(hi), member(lo)])
    ));
    const rejected = settled.filter((s) => s.status === 'rejected');
    check(`ทั้ง ${RACE_N} เกม commit สำเร็จ (ไม่มีตัวไหนถูกตัดด้วย deadlock)`, rejected.length === 0,
      `${rejected.length} ล้ม · code=${[...new Set(rejected.map((r) => r.reason?.code))].join(',')}`);
    const fulfilled = settled.filter((s) => s.status === 'fulfilled').map((s) => s.value);
    check('ทุกเกมคืน resultId ครบ 2 คน เรียงตาม userId ขึ้น',
      fulfilled.length === RACE_N && fulfilled.every((w) => w.length === 2 && w[0].resultId && w[1].resultId && BigInt(w[0].userId) < BigInt(w[1].userId)), JSON.stringify(fulfilled[0]));
    const perGame = await query('select game_id, count(*)::int c from season_game_results where game_id = any($1::int[]) group by game_id', [gameIds]);
    check('log รายเกมครบ: ทุก game_id มี 2 แถว', perGame.rowCount === RACE_N && perGame.rows.every((r) => r.c === 2), JSON.stringify(perGame.rows.filter((r) => r.c !== 2)));
    const raceStats = await query('select user_id, games_played from player_season_stats where season_id=$1 and user_id = any($2::bigint[])', [raceSeasonId, [A, B]]);
    check(`ยอดรวมของ A และ B เพิ่ม ${RACE_N} เกมเท่ากัน`, raceStats.rowCount === 2 && raceStats.rows.every((r) => r.games_played === RACE_N), JSON.stringify(raceStats.rows));
    const raceMismatch = await query(STATS_LOG_MISMATCH_SQL);
    check('invariant §2.3 ยังได้ 0 แถวหลังเขียนพร้อมกัน', raceMismatch.rowCount === 0, JSON.stringify(raceMismatch.rows));
  } finally {
    console.log('\n[cleanup]');
    const allGameIds = [...createdGameIds];
    await cleanup();
    const leftover = await query('select count(*)::int c from users where id = any($1::bigint[])', [createdUserIds]);
    check('ลบข้อมูลทดสอบออกหมดแล้ว', leftover.rows[0].c === 0);
    const leftGames = await query('select count(*)::int c from games where id = any($1::int[])', [allGameIds]);
    check('แถว games ที่เทสต์สร้างถูกลบหมด', leftGames.rows[0].c === 0, String(leftGames.rows[0].c));
    const openCount = await query('select count(*)::int c from seasons where ended_at is null');
    check('ฤดูกาลจริงกลับมาเปิด 1 ฤดูกาลพอดี', openCount.rows[0].c === 1, String(openCount.rows[0].c));
    await closePool();
  }
  console.log(`\nรวม: ${pass} ผ่าน / ${fail} ไม่ผ่าน`);
  process.exit(fail === 0 ? 0 : 1);
})().catch(async (e) => {
  console.error('ล้มระหว่างเทสต์:', e);
  try { await cleanup(); await closePool(); } catch (_) { /* ไม่มีอะไรทำต่อ */ }
  process.exit(1);
});

// เพดานเหรียญฟรี + ประวัติเหรียญ (design.md §3.9 CF-4/CF-5/CF-10/CF-11/CF-12 · §3.10 CH-1…CH-5)
//
// [แก้ 2026-11-25 · T-1501] ท่อ "เล่นเกมจบ 1 เหรียญ" (CF-1…CF-9 ฉบับเดิม) ถูกตัดทั้งหมด (CF-10) — ข้อ [1]–[2] เดิมถูกกลับด้านเป็น
// "เล่นเกมจบไม่ได้เหรียญแต่สถิติยังบันทึก" · เพดาน 10/วันนับจากสมุดบัญชีด้วย FREE_COIN_REASONS = ['ad_reward'] ตัวเดียว (CF-4/CF-5)
// ส่วนข้อ [7] "label ของ coinReasons.js ต้องตรงกับ CHECK" คงไว้ (T-1302 พึ่ง)
//
// ต้องมี Postgres จริง และรัน migration 2026-09-12-membership-rules.sql แล้ว
// เรียก playerRepository.recordGameResults ตรง ๆ (เส้นที่ blacksheepMode.persistOutcome ใช้) — ส่วน "เกมจริงผ่าน socket"
// อยู่ใน coins-regression.test.js ข้อ [9.5]
//
// ใช้ฤดูกาลทดสอบแยกเหมือน ranking.test.js เพื่อไม่แตะสถิติของบัญชีจริง
//
// [T-402 · TP-402] ข้อ [2.5]: ขอบเขตวันไทย 23:59:59 / 00:00:00 · reason อื่นและยอดลบไม่นับ · ไม่มีตัวนับแยก
// [T-404 · TP-404] ข้อ [6.5]: ชุดคีย์ตรงสัญญา CH-2 · สแกน payload ไม่มี reference · cursor ตอน created_at เท่ากัน · ไม่ใช้ OFFSET
process.env.RELEASE_MODE = process.env.RELEASE_MODE || 'full'; // ชุดนี้ทดสอบเส้นทางเต็ม (design.md RM-12) — ต้องตั้งก่อน require โค้ด server
const http = require('http');
const fs = require('fs');
const ROOT = require('path').join(__dirname, '..');
const createApp = require(ROOT + '/server/src/app');
const { query, closePool } = require(ROOT + '/server/src/db/pool');
const authService = require(ROOT + '/server/src/auth/authService');
const { signAuthToken } = require(ROOT + '/server/src/auth/tokens');
const playerRepository = require(ROOT + '/server/src/db/repositories/playerRepository');
const walletRepository = require(ROOT + '/server/src/db/repositories/walletRepository');
const { COIN_REASON_LABELS, FREE_COIN_REASONS } = require(ROOT + '/server/src/shared/coinReasons');
const { env } = require(ROOT + '/server/src/config/env');

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => {
  if (ok) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' :: ' + extra : '')); }
};
const rid = Math.random().toString(36).slice(2, 8);
const createdUserIds = [];
const createdSeasonIds = [];
let suspendedSeasonId = null;

async function cleanup() {
  await query('delete from coin_transactions where user_id = any($1::bigint[])', [createdUserIds]);
  await query('delete from users where id = any($1::bigint[])', [createdUserIds]);
  if (createdSeasonIds.length > 0) {
    await query('delete from season_game_results where season_id = any($1::int[])', [createdSeasonIds]);
    await query('delete from player_season_stats where season_id = any($1::int[])', [createdSeasonIds]);
    await query('delete from seasons where id = any($1::int[])', [createdSeasonIds]);
    createdSeasonIds.length = 0;
  }
  if (suspendedSeasonId !== null) {
    await query('update seasons set ended_at = null where id = $1', [suspendedSeasonId]);
    suspendedSeasonId = null;
  }
}

async function newUser(tag) {
  const u = await authService.loginWithGoogle({
    googleId: `qa-coin-${tag}-${rid}`, email: `qa-coin-${tag}-${rid}@example.test`, displayName: `QA coin ${tag}`,
  });
  createdUserIds.push(u.id);
  return u;
}
const play = (userId, won = true) => playerRepository.recordGameResults(null, [{ userId, won, wasBlacksheep: false, blacksheepWon: false }]);
const balanceOf = async (id) => Number((await query('select coin_balance from users where id=$1', [id])).rows[0].coin_balance);
const gameRewardCount = async (id) => (await query("select count(*)::int c from coin_transactions where user_id=$1 and reason='game_reward'", [id])).rows[0].c;
const adReward = (userId, n) => walletRepository.credit(userId, 1, 'ad_reward', `qa-ad-${rid}-${userId}-${n}`);

async function get(port, path, token) {
  const res = await fetch(`http://127.0.0.1:${port}${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  return { status: res.status, body: await res.json().catch(() => null) };
}

(async () => {
  const server = http.createServer(createApp());
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  try {
    const realSeason = (await query('select id from seasons where ended_at is null')).rows[0];
    suspendedSeasonId = realSeason.id;
    await query('update seasons set ended_at = now() where id = $1', [realSeason.id]);
    const season = (await query("insert into seasons (name_th) values ('ฤดูกาลทดสอบเหรียญ (qa)') returning id")).rows[0];
    createdSeasonIds.push(season.id);
    const CAP = env.coins.dailyFreeCap;
    check(`คอนฟิกที่ใช้เทสต์: dailyFreeCap=${CAP}`, CAP === 10, 'เทสต์นี้เขียนโดยสมมติค่าตั้งต้น 10');
    check("FREE_COIN_REASONS = ['ad_reward'] (CF-11)", JSON.stringify(FREE_COIN_REASONS) === JSON.stringify(['ad_reward']), JSON.stringify(FREE_COIN_REASONS));
    check('env.coins ไม่มี gameReward แล้ว (ถอด COIN_GAME_REWARD)', !('gameReward' in env.coins), JSON.stringify(env.coins));

    // ── 1) เล่นจบ = ไม่ได้เหรียญ แต่สถิติยังบันทึกครบ (CF-10/CF-11 · invariant §2.3) ──
    console.log('\n[1] CF-10/CF-11 — เล่นเกมจบไม่ได้เหรียญ สถิติยังขึ้น');
    const U = await newUser('u');
    const start = await balanceOf(U.id);
    const w1 = await play(U.id);
    check('recordGameResults คืนแค่ { userId, resultId } ไม่มี coinsAwarded/balance', w1.length === 1 && w1[0].userId === U.id && typeof w1[0].resultId !== 'undefined' && !('coinsAwarded' in w1[0]) && !('balance' in w1[0]), JSON.stringify(w1));
    for (let i = 0; i < CAP + 1; i++) await play(U.id, i % 2 === 0); // รวม 12 เกม เกินเพดานเดิมไปแล้ว
    check('ยอดเหรียญไม่ขยับเลยหลังเล่น 12 เกม', (await balanceOf(U.id)) === start, `${start} -> ${await balanceOf(U.id)}`);
    check('ไม่มีบรรทัด game_reward เขียนใหม่ในสมุดบัญชี', (await gameRewardCount(U.id)) === 0);
    check('earnedFreeToday = 0', (await walletRepository.earnedFreeToday(U.id)) === 0);
    const stat = await query('select games_played, games_won from player_season_stats where user_id=$1 and season_id=$2', [U.id, season.id]);
    const logs = await query('select count(*)::int c from season_game_results where user_id=$1 and season_id=$2', [U.id, season.id]);
    check('สถิติยังบันทึกครบ (played=12 · log=12 ตรงกัน)', stat.rows[0].games_played === CAP + 2 && logs.rows[0].c === CAP + 2, JSON.stringify([stat.rows, logs.rows]));
    check('games_won ตรงกับ log (invariant §2.3)', stat.rows[0].games_won === (await query('select count(*)::int c from season_game_results where user_id=$1 and season_id=$2 and won', [U.id, season.id])).rows[0].c);

    // ── 2) เพดานรวมนับจากสมุดบัญชี ad_reward ตัวเดียว (CF-4/CF-12) ──
    console.log('\n[2] CF-4/CF-12 — เพดานนับ ad_reward เท่านั้น');
    const V = await newUser('v');
    await walletRepository.credit(V.id, 3, 'game_reward', `qa-legacy-${rid}`); // แถวเก่าจากกติกาเดิม — มีอยู่ในฐานจริงได้
    check('แถว game_reward เก่าไม่นับในเพดานแล้ว', (await walletRepository.earnedFreeToday(V.id)) === 0);
    for (let i = 0; i < 4; i++) await adReward(V.id, i);
    check('ad_reward 4 เหรียญ → earnedFreeToday = 4', (await walletRepository.earnedFreeToday(V.id)) === 4);
    await walletRepository.credit(V.id, 500, 'topup', `qa-topup-${rid}`);
    check('topup 500 ไม่นับในเพดาน (CF-12)', (await walletRepository.earnedFreeToday(V.id)) === 4);
    // ถ้ามีเกมที่เล่นจบ ก็ไม่ทำให้เพดานขยับ
    await play(V.id);
    check('เล่นจบไม่ทำให้ earnedFreeToday ขยับ', (await walletRepository.earnedFreeToday(V.id)) === 4);

    // ── 3) รีเซ็ตตามวันปฏิทินไทย ไม่ใช่ 24 ชม. หมุน (CF-5) ──
    console.log('\n[3] CF-5 — วันปฏิทิน Asia/Bangkok');
    const W = await newUser('w');
    for (let i = 0; i < CAP; i++) await adReward(W.id, i);
    check('W ครบเพดาน (earnedFreeToday = 10)', (await walletRepository.earnedFreeToday(W.id)) === CAP);
    // ย้ายบรรทัด ad_reward ทั้งหมดไปเป็น "เมื่อวาน 23:59 เวลาไทย" — ยังอยู่ใน 24 ชม. ที่ผ่านมา แต่เป็นคนละวันปฏิทิน
    await query(
      `update coin_transactions set created_at = ((now() at time zone 'Asia/Bangkok')::date at time zone 'Asia/Bangkok') - interval '1 minute'
        where user_id=$1 and reason='ad_reward'`,
      [W.id]
    );
    check('earnedFreeToday กลับเป็น 0 แม้ยังอยู่ใน 24 ชม.', (await walletRepository.earnedFreeToday(W.id)) === 0);

    // ── 2.5) TP-402 ข้อ 2–4: ขอบเขตวันแบบเป๊ะ · reason อื่น/ยอดลบไม่นับ · ไม่มีตัวนับแยก ──
    console.log('\n[2.5] TP-402 — ขอบเขตวัน · reason อื่น · ไม่มีตัวนับแยก');
    const X = await newUser('x');
    await adReward(X.id, 0);
    await adReward(X.id, 1);
    await adReward(X.id, 2);
    const bkkMidnight = "((now() at time zone 'Asia/Bangkok')::date at time zone 'Asia/Bangkok')";
    // แถวที่ 1 = 00:00:00 ไทยของวันนี้พอดี → นับเป็นวันนี้ · แถวที่ 2 = 23:59:59 ของเมื่อวาน → นับเป็นเมื่อวาน · แถวที่ 3 = 00:00:01 วันนี้
    const xRows = (await query("select id from coin_transactions where user_id=$1 and reason='ad_reward' order by id", [X.id])).rows;
    await query(`update coin_transactions set created_at = ${bkkMidnight} where id = $1`, [xRows[0].id]);
    await query(`update coin_transactions set created_at = ${bkkMidnight} - interval '1 second' where id = $1`, [xRows[1].id]);
    await query(`update coin_transactions set created_at = ${bkkMidnight} + interval '1 second' where id = $1`, [xRows[2].id]);
    check('00:00:00 ไทยนับเป็นวันนี้ · 23:59:59 เมื่อวานไม่นับ · 00:00:01 นับ → earnedFreeToday = 2', (await walletRepository.earnedFreeToday(X.id)) === 2, String(await walletRepository.earnedFreeToday(X.id)));
    // ยอดลบของ reason เดียวกัน (amount > 0 ในคิวรี) ไม่ถูกนับเป็นเหรียญที่ได้
    await walletRepository.debit(X.id, 1, 'ad_reward', `qa-neg-${rid}`);
    check('แถว ad_reward ที่ amount < 0 ไม่นับ (earnedFreeToday ยัง = 2)', (await walletRepository.earnedFreeToday(X.id)) === 2, String(await walletRepository.earnedFreeToday(X.id)));
    // reason ที่ไม่ใช่ท่อฟรี (CF-12) — signup_bonus มีอยู่แล้วจากการสมัคร · ที่เหลือใส่เพิ่ม
    const signup = (await query("select count(*)::int c, coalesce(sum(amount),0)::int s from coin_transactions where user_id=$1 and reason='signup_bonus'", [X.id])).rows[0];
    check('signup_bonus มีแถวจริงในสมุดบัญชีแต่ไม่นับในเพดาน (CF-12)', signup.c === 1 && signup.s > 0, JSON.stringify(signup));
    await walletRepository.credit(X.id, 7, 'item_purchase', `qa-ip-${rid}`);
    await walletRepository.credit(X.id, 7, 'admin_adjust', `qa-adj-${rid}`);
    check('item_purchase / admin_adjust ไม่นับ', (await walletRepository.earnedFreeToday(X.id)) === 2);
    // 0002_mobile_app (T-1301) เพิ่ม iap_purchase · merge_in ใน CHECK แล้ว — แทรกจริงได้ ต้องไม่นับในเพดานเหรียญฟรี (CF-12 · ท่อฟรีมีแต่ ad_reward)
    await walletRepository.credit(X.id, 5, 'iap_purchase', `qa-iap-${rid}`);
    await walletRepository.credit(X.id, 5, 'merge_in', `qa-merge-${rid}`);
    check('iap_purchase / merge_in (ค่าใหม่ใน CHECK) ไม่นับในเพดานเหรียญฟรี', (await walletRepository.earnedFreeToday(X.id)) === 2, String(await walletRepository.earnedFreeToday(X.id)));
    check('iap_purchase · merge_in · signup_bonus · topup ไม่อยู่ใน FREE_COIN_REASONS (CF-12)', ['iap_purchase', 'merge_in', 'signup_bonus', 'topup'].every((r) => !FREE_COIN_REASONS.includes(r)));
    // [R] ไม่มีตารางหรือตัวนับแยก — แหล่งความจริงเดียวคือสมุดบัญชี
    const counterTables = (await query(
      `select table_name from information_schema.tables
        where table_schema = 'public' and table_name ~* '(faucet|quota|daily|free_?coin|earned)'`
    )).rows.map((r) => r.table_name);
    check('[R] ไม่มีตารางตัวนับเพดานแยกในฐาน', counterTables.length === 0, counterTables.join(','));
    const counterCols = (await query(
      `select table_name, column_name from information_schema.columns
        where table_schema = 'public' and column_name ~* '(earned_?(free_)?today|daily_?(free_?)?(count|earned)|free_?coins?_?(today|count))'`
    )).rows;
    check('[R] ไม่มีคอลัมน์ตัวนับเพดานแยกในตารางไหน', counterCols.length === 0, JSON.stringify(counterCols));
    const walletSrc = fs.readFileSync(ROOT + '/server/src/db/repositories/walletRepository.js', 'utf8');
    check('[R] earnedFreeToday อ่านจาก coin_transactions เท่านั้น', /FROM coin_transactions/.test(walletSrc.slice(walletSrc.indexOf('async function earnedFreeToday'), walletSrc.indexOf('async function listHistory'))));

    // ── 4) guest ไม่ได้อะไร ──
    console.log('\n[4] guest');
    const g = await playerRepository.recordGameResults(null, [{ userId: null, won: true, wasBlacksheep: false, blacksheepWon: false }]);
    check('เกมที่มีแต่ guest → [] ไม่มีแถวอะไร', Array.isArray(g) && g.length === 0);

    // เตรียมประวัติของ U สำหรับข้อ [6]: แถวเก่า game_reward 1 แถว + ad_reward ครบเพดาน (ใหม่สุด)
    await walletRepository.credit(U.id, 1, 'game_reward', `qa-legacy-u-${rid}`);
    for (let i = 0; i < CAP; i++) await adReward(U.id, i);

    // ── 6) GET /api/wallet/history (CH-1…CH-5) ──
    console.log('\n[6] ประวัติเหรียญ');
    const token = signAuthToken({ id: U.id, token_version: 0 });
    const anon = await get(port, '/api/wallet/history');
    check('ไม่ล็อกอิน → 401 (CH-1)', anon.status === 401, String(anon.status));
    const h1 = await get(port, '/api/wallet/history?limit=5', token);
    check('ตอบ 200 มี balance/items/nextCursor', h1.status === 200 && Array.isArray(h1.body?.items) && typeof h1.body.balance === 'number', JSON.stringify(h1.body).slice(0, 200));
    check('balance = users.coin_balance (CH-5)', h1.body.balance === (await balanceOf(U.id)));
    check('limit=5 ได้ 5 รายการ + nextCursor', h1.body.items.length === 5 && typeof h1.body.nextCursor === 'string');
    const item = h1.body.items[0];
    check('ฟิลด์: amount reason reasonLabel balanceAfter createdAt — ไม่มี reference (CH-2)',
      'amount' in item && 'reasonLabel' in item && 'balanceAfter' in item && 'createdAt' in item && !('reference' in item), JSON.stringify(item));
    check('reasonLabel เป็นไทยที่ server แปล (CH-3)', item.reasonLabel === 'ดูโฆษณา', item.reasonLabel);
    const fullHistory = await get(port, '/api/wallet/history?limit=50', token);
    const legacyItem = fullHistory.body?.items?.find((t) => t.reason === 'game_reward');
    check('แถว game_reward เก่ายังอ่านออกในประวัติ (label กติกาเก่า)', legacyItem?.reasonLabel === 'เล่นเกมจบ (กติกาเก่า)', JSON.stringify(legacyItem));
    check('ไม่มีรายการไหนหลุด reference ออกมาเลย', h1.body.items.every((t) => !('reference' in t)));
    check('earnedFreeToday/dailyFreeCap ส่งมาให้ UI วาดหลอด (นับ ad_reward เท่านั้น — แถว game_reward เก่าไม่นับ)', h1.body.earnedFreeToday === CAP && h1.body.dailyFreeCap === CAP, JSON.stringify([h1.body.earnedFreeToday, h1.body.dailyFreeCap]));
    const h2 = await get(port, `/api/wallet/history?limit=5&cursor=${encodeURIComponent(h1.body.nextCursor)}`, token);
    // items ไม่มี id (CH-2) — แถวหนึ่งระบุตัวด้วย balanceAfter + amount + reason + createdAt (balanceAfter ขยับทุกบรรทัดของบัญชีเดียวกัน)
    const sig = (t) => `${t.balanceAfter}|${t.amount}|${t.reason}|${t.createdAt}`;
    const sigs1 = new Set(h1.body.items.map(sig));
    check('หน้า 2 ต่อจากหน้า 1 ไม่ซ้ำ ไม่ข้าม (CH-4)', h2.status === 200 && h2.body.items.length === 5 && h2.body.items.every((t) => !sigs1.has(sig(t))), JSON.stringify(h2.body?.items?.map(sig)));
    const all = [...h1.body.items, ...h2.body.items];
    check('เรียงใหม่→เก่าต่อเนื่องข้ามหน้า', all.every((t, i) => i === 0 || new Date(t.createdAt) <= new Date(all[i - 1].createdAt)));
    const bad = await get(port, '/api/wallet/history?cursor=%%%', token);
    check('cursor พัง → 400 ไม่ใช่ 500', bad.status === 400, String(bad.status));
    const other = await newUser('other');
    const otherToken = signAuthToken({ id: other.id, token_version: 0 });
    const hOther = await get(port, '/api/wallet/history', otherToken);
    check('คนอื่นเห็นแต่ของตัวเอง (เห็นแค่โบนัสสมัคร 1 รายการ)', hOther.body.items.length === 1 && hOther.body.items[0].reason === 'signup_bonus', JSON.stringify(hOther.body.items));

    // ── 6.5) TP-404 ข้อ 2–4: ชุดคีย์เป๊ะ · สแกน payload ไม่มี reference · cursor ตอน created_at เท่ากัน ──
    console.log('\n[6.5] TP-404 — ชุดคีย์ตามสัญญา CH-2 · ไม่มี reference · cursor');
    const Y = await newUser('y');
    const yFrameRef = `user:${Y.id}:frame:ring_bronze`;
    const yTicketRef = `ticket:qa-secret-ticket-${rid}`;
    const yIapRef = `iap:apple:qa-txn-${rid}`;
    await walletRepository.credit(Y.id, 5, 'frame_purchase', yFrameRef);
    await walletRepository.credit(Y.id, 1, 'ad_reward', yTicketRef);
    await walletRepository.credit(Y.id, 5, 'admin_adjust', yIapRef);
    const yToken = signAuthToken({ id: Y.id, token_version: 0 });
    const yRes = await fetch(`http://127.0.0.1:${port}/api/wallet/history?limit=50`, { headers: { Authorization: `Bearer ${yToken}` } });
    const yText = await yRes.text();
    const yBody = JSON.parse(yText);
    check('สแกนทั้ง payload ดิบ: ไม่มีคำว่า reference และไม่มีค่า reference ใด ๆ หลุด',
      yRes.status === 200 && !/reference/i.test(yText) && ![yFrameRef, yTicketRef, yIapRef, 'ticket:', 'frame:', 'iap:'].some((r) => yText.includes(r)), yText.slice(0, 300));
    check('ชุดคีย์ระดับบนตรงเป๊ะ: balance dailyFreeCap earnedFreeToday items nextCursor',
      JSON.stringify(Object.keys(yBody).sort()) === JSON.stringify(['balance', 'dailyFreeCap', 'earnedFreeToday', 'items', 'nextCursor']), Object.keys(yBody).join(','));
    check('ชุดคีย์ของแต่ละ item ตรงเป๊ะ: amount reason reasonLabel balanceAfter createdAt (ไม่มี id)',
      yBody.items.length >= 4 && yBody.items.every((t) => JSON.stringify(Object.keys(t).sort()) === JSON.stringify(['amount', 'balanceAfter', 'createdAt', 'reason', 'reasonLabel'])), JSON.stringify(yBody.items[0]));
    check('nextCursor เป็น null เมื่อหมดหน้า (ไม่ใช่ undefined/สตริงว่าง)', yBody.nextCursor === null, JSON.stringify(yBody.nextCursor));
    check('earnedFreeToday = ผลคิวรีเพดาน (ad_reward 1 เหรียญ)', yBody.earnedFreeToday === 1 && yBody.earnedFreeToday === (await walletRepository.earnedFreeToday(Y.id)), String(yBody.earnedFreeToday));
    // แถวหลายแถว created_at เท่ากันเป๊ะ → cursor บน (created_at, id) ต้องไม่ซ้ำ ไม่ตกหล่นข้ามหน้า
    const sameTs = new Date().toISOString();
    for (let i = 0; i < 7; i++) await walletRepository.credit(Y.id, 1, 'admin_adjust', `qa-tie-${rid}-${i}`);
    await query('update coin_transactions set created_at = $2::timestamptz where user_id = $1 and reference like $3', [Y.id, sameTs, `qa-tie-${rid}-%`]);
    const tieBalances = (await query('select balance_after from coin_transactions where user_id = $1 and reference like $2 order by balance_after', [Y.id, `qa-tie-${rid}-%`])).rows.map((r) => r.balance_after);
    const paged = [];
    let cursor = null;
    let pages = 0;
    do {
      const r = await get(port, `/api/wallet/history?limit=2${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`, yToken);
      paged.push(...r.body.items);
      cursor = r.body.nextCursor;
      pages++;
    } while (cursor && pages < 20);
    const tiedPaged = paged.filter((t) => t.createdAt === sameTs).map((t) => t.balanceAfter).sort((a, b) => a - b);
    check('cursor: 7 แถวที่ created_at เท่ากันเดินครบทุกหน้า ไม่ซ้ำ ไม่ตกหล่น', JSON.stringify(tiedPaged) === JSON.stringify(tieBalances) && tiedPaged.length === 7, `${tiedPaged} vs ${tieBalances}`);
    check('เดินครบทั้งสมุดบัญชีของ Y ไม่ซ้ำ (รวมทุกหน้า = จำนวนแถวจริง)',
      paged.length === (await query('select count(*)::int c from coin_transactions where user_id = $1', [Y.id])).rows[0].c && new Set(paged.map(sig)).size === paged.length, String(paged.length));
    const histSrc = fs.readFileSync(ROOT + '/server/src/db/repositories/walletRepository.js', 'utf8');
    const listHistorySrc = histSrc.slice(histSrc.indexOf('async function listHistory'), histSrc.indexOf('async function getBalance'));
    check('[R] listHistory ไม่ใช้ OFFSET · ใช้ (created_at, id) เป็น cursor', !/\bOFFSET\b/i.test(listHistorySrc) && /\(created_at, id\) </.test(listHistorySrc));
    check('[R] คิวรีของ history ไม่ SELECT reference', !/SELECT[^;`]*\breference\b/i.test(listHistorySrc.replace(/\/\/.*$/gm, '')));

    // ── 7) ตารางแปล reason ครอบทุกค่าใน CHECK ของฐาน ──
    console.log('\n[7] CH-3 — ตารางแปลตรงกับ CHECK');
    const def = (await query("select pg_get_constraintdef(oid) d from pg_constraint where conname='coin_transactions_reason_check'")).rows[0].d;
    const dbReasons = [...def.matchAll(/'([a-z_]+)'::text/g)].map((m) => m[1]);
    const missing = dbReasons.filter((r) => !(r in COIN_REASON_LABELS));
    check(`ทุกค่าใน CHECK (${dbReasons.length} ค่า) มีคำแปลไทย`, dbReasons.length >= 10 && missing.length === 0, `ขาด: ${missing.join(',')}`);
  } finally {
    server.close();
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

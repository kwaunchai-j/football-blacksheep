// T-1602 🔒 — ตั๋ว rewarded · เพดานรายวันจากสมุดบัญชี (วันไทย) · poll สถานะ · walletUpdated · ถอด claim/โควตา 24 ชม.
// (design.md AD-2 AD-3 AD-8 AD-9 AD-13 · CF-4 CF-5 · TP-1606 ข้อ 5 · 6 · 8 · 9 · 10 ในส่วนที่ไม่ต้องมี SSV callback)
//
// ขอบเขต: ไม่ทดสอบการให้เหรียญจาก SSV (T-1603) — ตรงนี้พิสูจน์ว่า "ที่นี่ไม่มีทางให้เหรียญ" และเพดานนับจากสมุดบัญชีจริง
// ต้องมี Postgres จริง (ฐาน dev เดิม · ไม่รัน migration) · ใช้ผู้ใช้ทดสอบของตัวเองและล้างใน finally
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
const walletRepository = require(ROOT + '/server/src/db/repositories/walletRepository');
const adTicketRepository = require(ROOT + '/server/src/db/repositories/adTicketRepository');
const walletNotifier = require(ROOT + '/server/src/ads/walletNotifier');
const { SERVER_EVENTS } = require(ROOT + '/server/src/realtime/events');
const adRewardService = require(ROOT + '/server/src/ads/adRewardService');
const { env } = require(ROOT + '/server/src/config/env');

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => {
  if (ok) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' :: ' + extra : '')); }
};
const rid = Math.random().toString(36).slice(2, 8);
const createdUserIds = [];
const BKK_MIDNIGHT = "((now() at time zone 'Asia/Bangkok')::date at time zone 'Asia/Bangkok')";

async function call(port, method, path, token) {
  const res = await fetch(`http://127.0.0.1:${port}${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: method === 'POST' ? '{}' : undefined,
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}
const post = (port, path, token) => call(port, 'POST', path, token);
const get = (port, path, token) => call(port, 'GET', path, token);

async function makeMember(tag) {
  const u = await authService.loginWithGoogle({ googleId: `qa-tk-${tag}-${rid}`, email: `qa-tk-${tag}-${rid}@example.test`, displayName: `QA tk ${tag}` });
  createdUserIds.push(u.id);
  return { user: u, token: signAuthToken(u) };
}
async function makeGuest(tag) {
  const r = await query(
    "INSERT INTO users (account_kind, guest_device_hash, public_name) VALUES ('guest', $1, 'guest' || nextval('guest_name_seq')) RETURNING id",
    [`hash-tk-${tag}-${rid}`]
  );
  createdUserIds.push(r.rows[0].id);
  const user = await authService.resolveUserFromClaims({ sub: String(r.rows[0].id), tv: 0 });
  return { user, token: signAuthToken(user) };
}
let refSeq = 0;
// ลงบรรทัดสมุดบัญชี ad_reward จริงผ่าน walletRepository (ทางเดียวกับที่ T-1603 จะใช้) แล้วย้อนเวลาได้
async function seedAdRewards(userId, n, { createdAtSql = 'now()' } = {}) {
  for (let i = 0; i < n; i++) {
    await walletRepository.credit(userId, env.coins.adReward, 'ad_reward', `qa-tk-${rid}-${refSeq++}`);
  }
  if (createdAtSql !== 'now()') {
    await query(`UPDATE coin_transactions SET created_at = ${createdAtSql} WHERE user_id = $1 AND reason = 'ad_reward' AND reference LIKE $2`, [userId, `qa-tk-${rid}-%`]);
  }
}
const clearLedger = (userId) => query("DELETE FROM coin_transactions WHERE user_id = $1 AND reason = 'ad_reward'", [userId]);
const ticketRow = async (ticket) => (await query('SELECT * FROM ad_reward_tickets WHERE ticket = $1', [ticket])).rows[0];

function connect(port, token) {
  return new Promise((resolve, reject) => {
    const s = ioClient(`http://127.0.0.1:${port}`, { transports: ['websocket'], reconnection: false, auth: { token } });
    s.on('connect', () => resolve(s));
    s.on('connect_error', reject);
  });
}

async function cleanup() {
  if (createdUserIds.length === 0) return;
  await query('DELETE FROM coin_transactions WHERE user_id = ANY($1::bigint[])', [createdUserIds]);
  await query('DELETE FROM ad_reward_tickets WHERE user_id = ANY($1::bigint[])', [createdUserIds]);
  await query('DELETE FROM users WHERE id = ANY($1::bigint[])', [createdUserIds]);
}

(async () => {
  const server = http.createServer(createApp());
  const { io } = createRealtimeServer(server);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  const cap = env.coins.dailyFreeCap;
  const clips = Math.floor(cap / env.coins.adReward);
  const sockets = [];

  try {
    const A = await makeMember('a');
    const G = await makeGuest('g');
    const B = await makeMember('b');

    console.log('[1] ออกตั๋ว — สมาชิกและ guest (AD-3 · AD-13) · ต้องมี token · สวิตช์ปิด → 503');
    const ta = await post(port, '/api/ads/rewarded/ticket', A.token);
    check('สมาชิกขอตั๋วได้ · ticket เป็น hex 48 ตัว · provider=admob', ta.status === 200 && /^[a-f0-9]{48}$/.test(ta.body?.ticket) && ta.body.provider === 'admob' && ta.body.coins === env.coins.adReward, JSON.stringify(ta));
    check(`remainingToday เริ่ม = ${clips} คลิป (เพดาน ${cap} เหรียญ ÷ ${env.coins.adReward} เหรียญ/คลิป)`, ta.body?.remainingToday === clips, String(ta.body?.remainingToday));
    const rowA = await ticketRow(ta.body.ticket);
    check('แถวตั๋วใน DB: user_id ตรง · status=issued · provider=admob · มี expires_at', rowA && String(rowA.user_id) === String(A.user.id) && rowA.status === 'issued' && rowA.provider === 'admob' && rowA.expires_at, JSON.stringify(rowA));
    check('response ไม่มี minWatchSeconds / ไม่มี field ภายใน (user_id · ip)', !('minWatchSeconds' in ta.body) && !('user_id' in ta.body) && !('ip' in ta.body), JSON.stringify(Object.keys(ta.body)));
    const tg = await post(port, '/api/ads/rewarded/ticket', G.token);
    const rowG = tg.body?.ticket && await ticketRow(tg.body.ticket);
    check('guest ขอตั๋วได้ (AD-13) · ตั๋วชี้แถว guest', tg.status === 200 && rowG && String(rowG.user_id) === String(G.user.id), JSON.stringify(tg));
    check('ไม่มี token → 401 · token มั่ว → 401', (await post(port, '/api/ads/rewarded/ticket')).status === 401 && (await post(port, '/api/ads/rewarded/ticket', 'not.a.jwt')).status === 401);
    env.ads.rewardedEnabled = false;
    const off = await post(port, '/api/ads/rewarded/ticket', A.token);
    env.ads.rewardedEnabled = true;
    check('สวิตช์ ADS_REWARDED_ENABLED ปิด → 503 ไม่ออกตั๋ว (AD-1)', off.status === 503, JSON.stringify(off));

    console.log('[2] ถอด claim และโควตา 24 ชม. หมุน (AD-2 · CF-5)');
    check('POST /api/ads/rewarded/claim → 404 (มี token ก็ 404)', (await post(port, '/api/ads/rewarded/claim', A.token)).status === 404);
    check('ไม่มี token ก็ 404 (ไม่ใช่ 401 — เส้นไม่มีอยู่แล้ว)', (await post(port, '/api/ads/rewarded/claim')).status === 404);
    check('adTicketRepository ไม่มี claimTicket / countRewardedWithin แล้ว', !('claimTicket' in adTicketRepository) && !('countRewardedWithin' in adTicketRepository), Object.keys(adTicketRepository).join(','));
    check('adRewardService ไม่มี claimReward แล้ว', !('claimReward' in adRewardService));
    check('env.ads ไม่มี rewardDailyCap (โควตา 24 ชม. หมุนถอดแล้ว) · cooldown default = 0 (AD-9)', !('rewardDailyCap' in env.ads) && env.ads.rewardCooldownSeconds === 0, JSON.stringify({ cap: env.ads.rewardDailyCap, cd: env.ads.rewardCooldownSeconds }));
    const cfg = await get(port, '/api/ads/config', A.token);
    check('GET /api/ads/config: dailyCap = เพดานเหรียญฟรี (coins.dailyFreeCap) · cooldownSeconds = 0', cfg.body?.rewarded?.dailyCap === cap && cfg.body?.rewarded?.cooldownSeconds === 0, JSON.stringify(cfg.body?.rewarded));

    console.log('[3] เพดานรายวันนับจากสมุดบัญชี ไม่ใช่ตัวนับแยก (CF-4 · CF-12 · TP-1606.6)');
    const bonusRows = Number((await query("SELECT count(*)::int c FROM coin_transactions WHERE user_id=$1 AND reason='signup_bonus'", [A.user.id])).rows[0].c);
    check('signup_bonus อยู่ในสมุดบัญชีของ A แต่ไม่นับเป็นเหรียญฟรี: earnedFreeToday = 0 (CF-12)', bonusRows === 1 && (await walletRepository.earnedFreeToday(A.user.id)) === 0, `${bonusRows} / ${await walletRepository.earnedFreeToday(A.user.id)}`);
    // ตั๋วที่ออกแล้วแต่ยังไม่เครดิตไม่นับ — ออกค้างหลายใบได้ (AD-8: ด่านจริงอยู่ที่ callback)
    let allOk = true;
    for (let i = 0; i < clips + 2; i++) allOk = allOk && (await post(port, '/api/ads/rewarded/ticket', G.token)).status === 200;
    check(`ตั๋วที่ยังไม่เครดิตไม่นับเพดาน — ออกค้างได้เกิน ${clips} ใบ`, allOk);

    await seedAdRewards(A.user.id, clips - 1);
    const near = await post(port, '/api/ads/rewarded/ticket', A.token);
    check(`ได้ ad_reward ${clips - 1} ครั้งแล้ว → ยังขอได้อีก 1 · remainingToday = 1`, near.status === 200 && near.body?.remainingToday === 1, JSON.stringify(near));
    await seedAdRewards(A.user.id, 1);
    const full = await post(port, '/api/ads/rewarded/ticket', A.token);
    check(`ครบ ${cap} เหรียญวันนี้ → 429 ไม่ออกตั๋ว`, full.status === 429 && !full.body?.ticket, JSON.stringify(full));
    const earnedA = await walletRepository.earnedFreeToday(A.user.id);
    check('ยอดที่นับ = จากสมุดบัญชีด้วย earnedFreeToday ตัวเดียวกับ §3.9 (= เพดานพอดี ไม่บวกเพิ่ม)', earnedA === cap, String(earnedA));

    console.log('[4] ขอบเขตวันปฏิทินไทย — ไม่ใช่ 24 ชม. หมุน (CF-5)');
    await clearLedger(A.user.id);
    await seedAdRewards(A.user.id, clips, { createdAtSql: `${BKK_MIDNIGHT} - interval '1 minute'` });
    const yesterday = await post(port, '/api/ads/rewarded/ticket', A.token);
    check('ครบเพดานเมื่อ 23:59 ของ "เมื่อวาน" (เวลาไทย) → วันนี้ขอได้ใหม่ remainingToday เต็ม', yesterday.status === 200 && yesterday.body?.remainingToday === clips, JSON.stringify(yesterday));
    await clearLedger(A.user.id);
    await seedAdRewards(A.user.id, clips, { createdAtSql: `${BKK_MIDNIGHT} + interval '1 second'` });
    const today = await post(port, '/api/ads/rewarded/ticket', A.token);
    check('ครบเพดานเมื่อ 00:00:01 ของ "วันนี้" (เวลาไทย) → 429', today.status === 429, JSON.stringify(today));
    await clearLedger(A.user.id);

    console.log('[5] cooldown — default 0 ไม่บังคับ · ตั้ง > 0 จึงบังคับ (AD-9)');
    const c1 = await post(port, '/api/ads/rewarded/ticket', B.token);
    const c2 = await post(port, '/api/ads/rewarded/ticket', B.token);
    check('ติดกันสองใบได้ (ไม่มี cooldown)', c1.status === 200 && c2.status === 200);
    await query("UPDATE ad_reward_tickets SET status = 'rewarded', rewarded_at = now() WHERE ticket = $1", [c1.body.ticket]);
    env.ads.rewardCooldownSeconds = 60;
    const cd = await post(port, '/api/ads/rewarded/ticket', B.token);
    env.ads.rewardCooldownSeconds = 0;
    check('ตั้ง AD_REWARD_COOLDOWN_SECONDS=60 + เพิ่งได้เหรียญ → 429', cd.status === 429, JSON.stringify(cd));

    console.log('[6] poll สถานะตั๋ว — เฉพาะของเจ้าของ (AD-3 · TP-1606.9)');
    const p0 = await get(port, `/api/ads/rewarded/ticket/${ta.body.ticket}`, A.token);
    check('เจ้าของ poll → issued · มี coins/expiresAt/rewardedAt=null', p0.status === 200 && p0.body?.status === 'issued' && p0.body.coins === env.coins.adReward && p0.body.expiresAt && p0.body.rewardedAt === null, JSON.stringify(p0));
    check('response มีแค่ status/coins/expiresAt/rewardedAt (ไม่คืน ticket · user_id · reference)', JSON.stringify(Object.keys(p0.body).sort()) === JSON.stringify(['coins', 'expiresAt', 'rewardedAt', 'status']), JSON.stringify(Object.keys(p0.body)));
    const other = await get(port, `/api/ads/rewarded/ticket/${ta.body.ticket}`, B.token);
    check('ตั๋วของคนอื่น → 404 (ตอบเหมือนตั๋วที่ไม่มี)', other.status === 404, JSON.stringify(other));
    const gOnA = await get(port, `/api/ads/rewarded/ticket/${ta.body.ticket}`, G.token);
    check('guest เปิดตั๋วของสมาชิกไม่ได้ → 404', gOnA.status === 404);
    const none = await get(port, `/api/ads/rewarded/ticket/${'a'.repeat(48)}`, A.token);
    check('ตั๋วที่ไม่มีอยู่ → 404', none.status === 404 && none.body?.error === other.body?.error, JSON.stringify(none));
    check('รูปตั๋วผิด → 400 · ไม่มี token → 401', (await get(port, '/api/ads/rewarded/ticket/NOT-HEX!', A.token)).status === 400 && (await get(port, `/api/ads/rewarded/ticket/${ta.body.ticket}`)).status === 401);
    await query("UPDATE ad_reward_tickets SET expires_at = now() - interval '1 second' WHERE ticket = $1", [ta.body.ticket]);
    check('ตั๋วหมดอายุ (ยัง issued) → status = expired', (await get(port, `/api/ads/rewarded/ticket/${ta.body.ticket}`, A.token)).body?.status === 'expired');
    await query("UPDATE ad_reward_tickets SET status = 'rewarded', rewarded_at = now(), expires_at = now() + interval '10 minutes' WHERE ticket = $1", [ta.body.ticket]);
    const pr = await get(port, `/api/ads/rewarded/ticket/${ta.body.ticket}`, A.token);
    check('ตั๋วที่ถูกให้เหรียญแล้ว → status = rewarded + rewardedAt', pr.body?.status === 'rewarded' && pr.body.rewardedAt, JSON.stringify(pr));
    await query("UPDATE ad_reward_tickets SET status = 'rejected' WHERE ticket = $1", [ta.body.ticket]);
    check('ตั๋วที่ถูกปฏิเสธ (quota_full) → status = rejected', (await get(port, `/api/ads/rewarded/ticket/${ta.body.ticket}`, A.token)).body?.status === 'rejected');

    console.log('[7] walletUpdated — ถึงเจ้าของตั๋วคนเดียว (TP-1606.10)');
    check('ชื่อ event อยู่ใน SERVER_EVENTS (WALLET_UPDATED = walletUpdated)', SERVER_EVENTS.WALLET_UPDATED === 'walletUpdated' && walletNotifier.WALLET_UPDATED === 'walletUpdated');
    // io ถูก attach โดย createRealtimeServer เอง (realtime/index.js) — เทสต์ไม่เรียก attachIo ให้ ถ้าลืมต่อสายข้อนี้ต้องแดง
    const sa = await connect(port, A.token); sockets.push(sa);
    const sb = await connect(port, B.token); sockets.push(sb);
    const gotA = [], gotB = [];
    sa.on('walletUpdated', (p) => gotA.push(p));
    sb.on('walletUpdated', (p) => gotB.push(p));
    await new Promise((r) => setTimeout(r, 200));
    const delivered = walletNotifier.emitWalletUpdated(A.user.id, { balance: 42, coins: 1, ticket: 'secret', reference: 'ticket:x' });
    await new Promise((r) => setTimeout(r, 300));
    check('คืน true เมื่อมี io รับไปส่ง', delivered === true);
    check('socket ของเจ้าของ (A) ได้ event เดียว มีแค่ balance/coins (ไม่หลุด ticket/reference)', gotA.length === 1 && JSON.stringify(gotA[0]) === JSON.stringify({ balance: 42, coins: 1 }), JSON.stringify(gotA));
    check('socket ของผู้ใช้อื่น (B) ไม่ได้อะไรเลย', gotB.length === 0, JSON.stringify(gotB));
    const sa2 = await connect(port, A.token); sockets.push(sa2);
    const gotA2 = [];
    sa2.on('walletUpdated', (p) => gotA2.push(p));
    await new Promise((r) => setTimeout(r, 200));
    walletNotifier.emitWalletUpdated(A.user.id, { balance: 7 });
    await new Promise((r) => setTimeout(r, 300));
    check('เจ้าของต่อหลาย socket (เครื่องเดียวกันเปิดสองการเชื่อมต่อ) → ทุกตัวของเจ้าของได้ · B ยังไม่ได้', gotA2.length === 1 && gotA.length === 2 && gotB.length === 0, JSON.stringify({ gotA: gotA.length, gotA2: gotA2.length, gotB: gotB.length }));
  } finally {
    for (const s of sockets) s.close();
    server.close();
    io.close();
    await cleanup();
    await closePool();
  }

  console.log(`\nผ่าน ${pass} · ไม่ผ่าน ${fail}`);
  process.exit(fail === 0 ? 0 : 1);
})().catch(async (e) => { console.error(e); try { await cleanup(); await closePool(); } catch { /* ไม่มีอะไรทำต่อ */ } process.exit(1); });

// T-1402 🔒 · TP-1405 ข้อ 3 · 11 · 12 (design.md GA-4 · IT-8 · RK-12 · LB-5 · MM-2 · R-16 · security.md #24)
// guest เป็นแถวใน users (มี userId เหมือนสมาชิก) — ทุกด่านสิทธิ์ต้องตัดสินจาก account_kind ไม่ใช่ "มี userId"
//
// ต้องมี Postgres จริง (migration ถึง 0002_mobile_app) · ใช้แถว guest ที่ INSERT ตรง ๆ (guest จากเส้นจริงทดสอบใน guest-account.test.js)
// แล้วเซ็น token ด้วย signAuthToken เหมือน fixture อื่น · ลบทุกแถวที่สร้าง (รวมแถวสินค้าชั่วคราว) ใน finally
process.env.RELEASE_MODE = process.env.RELEASE_MODE || 'full'; // ชุดนี้ทดสอบเส้นทางเต็ม (design.md RM-12) — ต้องตั้งก่อน require โค้ด server
const fs = require('fs');
const http = require('http');
const path = require('path');
const { io: ioClient } = require('socket.io-client');
const ROOT = path.join(__dirname, '..');
const createApp = require(ROOT + '/server/src/app');
const createRealtimeServer = require(ROOT + '/server/src/realtime');
const { query, closePool } = require(ROOT + '/server/src/db/pool');
const authService = require(ROOT + '/server/src/auth/authService');
const { signAuthToken } = require(ROOT + '/server/src/auth/tokens');
const { isMember, requireMember } = require(ROOT + '/server/src/auth/membership');
const walletRepository = require(ROOT + '/server/src/db/repositories/walletRepository');
const itemRepository = require(ROOT + '/server/src/db/repositories/itemRepository');
const playerRepository = require(ROOT + '/server/src/db/repositories/playerRepository');
const { RANKED_SEASON_CTE } = require(ROOT + '/server/src/db/rankingQuery');
const hardMode = require(ROOT + '/server/src/game/hardMode');
const headsupRepository = require(ROOT + '/server/src/db/repositories/headsupRepository');
const { AVATAR_PRESETS, isValidPreset } = require(ROOT + '/server/src/config/avatarPresets');

let pass = 0;
let fail = 0;
const check = (name, ok, extra = '') => {
  if (ok) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' :: ' + extra : '')); }
};
const section = (t) => console.log(`\n[${t}]`);
const rid = Math.random().toString(36).slice(2, 8);
const createdUserIds = [];
const NO_ITEM = `qa_gg_no_${rid}`; // guest_allowed = false
const YES_ITEM = `headsup_cat_qagg_${rid}`; // guest_allowed = true (รูปเดียวกับหมวดของเกมทายนักเตะบนหัว)
const CAT_CODE = `qaggc${rid}`; // หมวดที่สร้างผ่านเส้นทางแอดมินจริง (headsupRepository.create)
let createdCategoryId = null;

let port = 0;
async function call(method, p, { token, headers = {}, body } = {}) {
  const res = await fetch(`http://127.0.0.1:${port}${p}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* ไม่ใช่ JSON */ }
  return { status: res.status, body: json };
}
function connect(token) {
  return new Promise((resolve, reject) => {
    const s = ioClient(`http://127.0.0.1:${port}`, { transports: ['websocket'], reconnection: false, auth: { token } });
    s.on('connect', () => resolve(s));
    s.on('connect_error', reject);
  });
}
function race(sock, events, timeoutMs = 4000) {
  return new Promise((resolve) => {
    const hs = [];
    const cleanup = () => hs.forEach(([e, h]) => sock.off(e, h));
    const t = setTimeout(() => { cleanup(); resolve({ event: '__timeout' }); }, timeoutMs);
    for (const e of events) {
      const h = (payload) => { clearTimeout(t); cleanup(); resolve({ event: e, payload }); };
      hs.push([e, h]); sock.on(e, h);
    }
  });
}

async function makeMember(tag, coins = 0) {
  const u = await authService.loginWithGoogle({ googleId: `qa-gg-${tag}-${rid}`, email: `qa-gg-${tag}-${rid}@example.test`, displayName: `QA gg ${tag}` });
  createdUserIds.push(u.id);
  if (coins > 0) await walletRepository.credit(u.id, coins, 'admin_adjust', `qa-gg-m-${tag}-${rid}`);
  return u;
}
async function makeGuest(tag, coins = 0) {
  const { rows } = await query(
    "INSERT INTO users (account_kind, guest_device_hash, public_name) VALUES ('guest', $1, 'guest' || nextval('guest_name_seq')) RETURNING id",
    [`hash-gg-${tag}-${rid}`]
  );
  createdUserIds.push(rows[0].id);
  if (coins > 0) await walletRepository.credit(rows[0].id, coins, 'admin_adjust', `qa-gg-g-${tag}-${rid}`);
  return authService.resolveUserFromClaims({ sub: String(rows[0].id), tv: 0 });
}
// ภาพรวมของสิ่งที่ "ต้องไม่ขยับ" เมื่อถูกปฏิเสธ
async function stateOf(id) {
  const u = (await query('SELECT coin_balance, avatar_kind, avatar_ref, equipped_frame_code, public_name FROM users WHERE id = $1', [id])).rows[0];
  const n = async (sql) => (await query(sql, [id])).rows[0].c;
  return JSON.stringify({
    ...u,
    frames: await n('SELECT count(*)::int c FROM user_frames WHERE user_id = $1'),
    items: await n('SELECT coalesce(sum(qty),0)::int c FROM user_items WHERE user_id = $1'),
    tx: await n('SELECT count(*)::int c FROM coin_transactions WHERE user_id = $1'),
  });
}

async function cleanup() {
  if (createdUserIds.length) {
    await query('DELETE FROM season_game_results WHERE user_id = ANY($1::bigint[])', [createdUserIds]);
    await query('DELETE FROM player_season_stats WHERE user_id = ANY($1::bigint[])', [createdUserIds]);
    await query('DELETE FROM coin_transactions WHERE user_id = ANY($1::bigint[])', [createdUserIds]);
    await query('DELETE FROM users WHERE id = ANY($1::bigint[])', [createdUserIds]); // user_items · user_frames ลบตาม cascade
  }
  if (createdCategoryId !== null) await headsupRepository.remove(createdCategoryId);
  createdCategoryId = null;
  await query('DELETE FROM item_catalog WHERE code = ANY($1::text[])', [[NO_ITEM, YES_ITEM, headsupRepository.itemCodeOf(CAT_CODE)]]);
}

(async () => {
  const server = http.createServer(createApp());
  createRealtimeServer(server);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  port = server.address().port;
  const socks = [];
  try {
    section('0. ตัวช่วย isMember — ปิดเมื่อสงสัย (fail-closed)');
    const notMembers = [null, undefined, {}, { account_kind: null }, { account_kind: '' }, { account_kind: 'guest' }, { account_kind: 'vip' }, { account_kind: 'Member' }, { kind: 'member' }];
    check('ทุกค่าที่ไม่ใช่ account_kind="member" ตรงตัว → ไม่ใช่สมาชิก', notMembers.every((u) => isMember(u) === false));
    check('account_kind="member" → สมาชิก', isMember({ account_kind: 'member' }) === true);
    check('requireMember โยน 403 เมื่อไม่ใช่สมาชิก · ไม่โยนเมื่อใช่', (() => {
      try { requireMember({ account_kind: 'guest' }); return false; } catch (e) { if (e.statusCode !== 403) return false; }
      requireMember({ account_kind: 'member' });
      return true;
    })());

    await query("INSERT INTO item_catalog (code, name_th, price_coins, repeatable, guest_allowed) VALUES ($1, 'qa gg no', 3, true, false), ($2, 'qa gg yes', 3, false, true)", [NO_ITEM, YES_ITEM]);
    const coinFrame = (await query("SELECT code, price_coins FROM frames WHERE source = 'coin' AND is_active ORDER BY price_coins, code LIMIT 1")).rows[0];
    const G = await makeGuest('rest', 500);
    const M = await makeMember('rest', 500);
    const tokenG = signAuthToken(G);
    const tokenM = signAuthToken(M);
    const preset = AVATAR_PRESETS.map((p) => (typeof p === 'string' ? p : p.ref ?? p.emoji ?? p.value)).find((v) => isValidPreset(v));

    // ── 1) โปรไฟล์: กรอบ · รูป · ชื่อ ──
    section('1. guest: กรอบ / รูปโปรไฟล์ / ชื่อ → 403 และไม่มีผลข้างเคียง (security.md ตาราง 5 เส้น)');
    const before = await stateOf(G.id);
    const profileCases = [
      ['POST', `/api/profile/frames/${coinFrame.code}/purchase`, {}],
      ['POST', '/api/profile/frames/no_such_frame/purchase', {}],
      ['PUT', '/api/profile/frame', { code: null }],
      ['PUT', '/api/profile/frame', { code: coinFrame.code }],
      ['PUT', '/api/profile/avatar', { kind: 'letter' }],
      ['PUT', '/api/profile/avatar', { kind: 'preset', ref: preset }],
      ['PUT', '/api/profile/avatar', { kind: 'google' }],
      ['PUT', '/api/profile/name', { name: `gg_${rid}` }],
    ];
    for (const [method, p, body] of profileCases) {
      const r = await call(method, p, { token: tokenG, body });
      check(`guest ${method} ${p} ${JSON.stringify(body)} → 403`, r.status === 403, `${r.status} ${JSON.stringify(r.body)}`);
    }
    check('เหรียญ · กรอบ · ของ · สมุดบัญชี · รูป · ชื่อ ของ guest ไม่ขยับเลย', (await stateOf(G.id)) === before, `${before} -> ${await stateOf(G.id)}`);
    check('guest ยังอ่านตัวเลือกได้ (GET /api/profile/options → 200)', (await call('GET', '/api/profile/options', { token: tokenG })).status === 200);
    const mBuy = await call('POST', `/api/profile/frames/${coinFrame.code}/purchase`, { token: tokenM, body: {} });
    const mFrame = await call('PUT', '/api/profile/frame', { token: tokenM, body: { code: null } });
    const mAvatar = await call('PUT', '/api/profile/avatar', { token: tokenM, body: { kind: 'preset', ref: preset } });
    check('control: สมาชิกซื้อกรอบ · ถอดกรอบ · เปลี่ยนรูป ได้ตามเดิม (200)', mBuy.status === 200 && mFrame.status === 200 && mAvatar.status === 200, JSON.stringify([mBuy.status, mFrame.status, mAvatar.status]));

    // ── 2) ร้านค้า IT-8 ──
    section('2. guest: สินค้า guest_allowed=false → 403 · guest_allowed=true → ซื้อได้ (IT-8)');
    const buy = (token, code, key) => call('POST', `/api/items/${code}/purchase`, { token, body: {}, headers: { 'Idempotency-Key': key } });
    const beforeShop = await stateOf(G.id);
    for (const code of ['rename_card', 'hard_mode_unlock', NO_ITEM]) {
      const r = await buy(tokenG, code, `gg-${code.slice(0, 20)}-${rid}`);
      check(`guest ซื้อ ${code} → 403`, r.status === 403, `${r.status} ${JSON.stringify(r.body)}`);
    }
    check('guest ซื้อ hard_mode_pass ตรง (ป้ายราคา) → 400 ตามเดิม', (await buy(tokenG, 'hard_mode_pass', `gg-pass-${rid}`)).status === 400);
    check('การถูกปฏิเสธไม่หักเหรียญ ไม่ได้ของ ไม่มีบรรทัดสมุดบัญชี', (await stateOf(G.id)) === beforeShop, `${beforeShop} -> ${await stateOf(G.id)}`);
    const gBal = await walletRepository.getBalance(G.id);
    const ok = await buy(tokenG, YES_ITEM, `gg-yes-${rid}`);
    check('guest ซื้อแถว headsup_cat_* (guest_allowed=true) → 200 หักเหรียญ ได้ของ', ok.status === 200 && ok.body.ownedQty === 1 && (await walletRepository.getBalance(G.id)) === gBal - 3, `${ok.status} ${JSON.stringify(ok.body)}`);
    const again = await buy(tokenG, YES_ITEM, `gg-yes-${rid}`);
    check('key เดิมยิงซ้ำ → ผลเดิม ไม่หักซ้ำ', again.status === 200 && again.body.replayed === true && (await walletRepository.getBalance(G.id)) === gBal - 3);
    check('control: สมาชิกซื้อแถว guest_allowed=false ได้', (await buy(tokenM, NO_ITEM, `gg-m-${rid}`)).status === 200);

    // หมวดใหม่จากเส้นทางแอดมินจริง (ปิดไว้ isActive=false จึงไม่โผล่ให้ผู้เล่นคนอื่นเห็น) ต้องได้ guest_allowed=true ทั้งตอนสร้างและแก้
    const catData = { code: CAT_CODE, nameTh: 'qa gg หมวด', subtitle: '', isFree: false, isActive: false, sortOrder: 999, kitColor: '#000000', trimColor: '#000000', skinColor: '#000000', hairColor: '#000000', hairStyle: 'short', shirtNo: 1, priceCoins: 2, entityIds: [] };
    createdCategoryId = await headsupRepository.create(catData);
    const catItem = headsupRepository.itemCodeOf(CAT_CODE);
    const allowedOf = async () => (await query('SELECT guest_allowed FROM item_catalog WHERE code = $1', [catItem])).rows[0]?.guest_allowed;
    check('หมวด headsup ที่แอดมินสร้างใหม่ → guest_allowed = true', (await allowedOf()) === true, String(await allowedOf()));
    await query('UPDATE item_catalog SET guest_allowed = false WHERE code = $1', [catItem]);
    await headsupRepository.update(createdCategoryId, catData);
    check('แอดมินแก้หมวด → guest_allowed กลับเป็น true', (await allowedOf()) === true);
    const newCat = await buy(tokenG, catItem, `gg-cat-${rid}`);
    check('guest ซื้อหมวดที่สร้างใหม่ได้ (200)', newCat.status === 200, `${newCat.status} ${JSON.stringify(newCat.body)}`);

    // ── 3) โหมด Hard จ่ายต่อครั้ง (Q-12) ──
    section('3. โหมด Hard: guest จ่าย pass ได้ · ไม่ได้สิทธิ์จาก unlock · ปิด guest_allowed แล้วถูกปฏิเสธ');
    const price = await itemRepository.priceOf(itemRepository.ITEM.HARD_MODE_PASS);
    const room = { difficulty: 'hard', mode: 'blacksheep', code: `GG${rid}`, playerCount: () => 3 };
    const GH = await makeGuest('hard', price * 3);
    const c1 = await hardMode.chargeHost(room, GH);
    check('guest หัวห้อง Hard จ่าย hard_mode_pass ได้', c1.charged === true && c1.price === price && c1.balance === price * 2, JSON.stringify(c1));
    await query("INSERT INTO user_items (user_id, item_code, qty) VALUES ($1, 'hard_mode_unlock', 1)", [GH.id]);
    const c2 = await hardMode.chargeHost(room, GH);
    check('guest ที่มีแถว hard_mode_unlock ค้าง (ข้อมูลเก่า) ก็ยังถูกหักต่อครั้ง — สิทธิ์ถาวรเป็นของสมาชิกเท่านั้น', c2.charged === true && c2.balance === price, JSON.stringify(c2));
    const realGuestAllowed = itemRepository.guestAllowed;
    let rejected = null;
    try {
      itemRepository.guestAllowed = async () => false; // จำลองแถว pass ที่ปิดไม่ให้ guest (ไม่แตะแถวจริงในฐานที่ใช้ร่วมกัน)
      await hardMode.chargeHost(room, GH);
    } catch (e) { rejected = e; } finally { itemRepository.guestAllowed = realGuestAllowed; }
    check('guest_allowed=false → guest ถูกปฏิเสธ ไม่หักเหรียญ', rejected !== null && /guest/.test(rejected.message) && (await walletRepository.getBalance(GH.id)) === price, String(rejected && rejected.message));
    const MH = await makeMember('hard', 0);
    await query("INSERT INTO user_items (user_id, item_code, qty) VALUES ($1, 'hard_mode_unlock', 1)", [MH.id]);
    const c3 = await hardMode.chargeHost(room, MH);
    check('control: สมาชิกที่มี unlock ไม่ถูกหัก', c3.charged === false && c3.unlocked === true, JSON.stringify(c3));

    // ── 4) คิว standard (MM-2) ──
    section('4. คิว standard: guest เข้าได้ (MM-2 · GA-4)');
    const sg = await connect(signAuthToken(await makeGuest('queue', 50))); socks.push(sg);
    sg.emit('joinQueue', { pid: `qa-gg-q-${rid}` });
    const q = await race(sg, ['queueUpdate', 'gameError']);
    check('guest เข้าคิว standard ได้ (queueUpdate)', q.event === 'queueUpdate', JSON.stringify(q));
    sg.emit('leaveQueue');
    check('ออกจากคิวได้', (await race(sg, ['queueLeft', 'gameError'])).event === 'queueLeft');

    // ── 5) สถิติฤดูกาล RK-12 · ตารางคะแนน LB-5 ──
    section('5. RK-12 / LB-5: guest ไม่มีสถิติฤดูกาล ไม่ขึ้นตาราง ไม่ถูกจัดอันดับ');
    const seasonId = await playerRepository.currentSeasonId();
    check('fixture: มีฤดูกาลเปิดอยู่ในฐาน dev', seasonId !== null);
    const GS = await makeGuest('season');
    const MS = await makeMember('season');
    const written = await playerRepository.recordGameResults(null, [
      { userId: GS.id, won: true, wasBlacksheep: true, blacksheepWon: true },
      { userId: MS.id, won: true, wasBlacksheep: false, blacksheepWon: false },
      { userId: null, won: false, wasBlacksheep: false, blacksheepWon: false },
    ]);
    check('recordGameResults คืนผลเฉพาะของสมาชิก', written.length === 1 && String(written[0].userId) === String(MS.id), JSON.stringify(written));
    const rowsOf = async (id) => (await query('SELECT (SELECT count(*) FROM season_game_results WHERE user_id = $1)::int AS log, (SELECT count(*) FROM player_season_stats WHERE user_id = $1)::int AS stat', [id])).rows[0];
    const gRows = await rowsOf(GS.id);
    const mRows = await rowsOf(MS.id);
    check('guest ไม่มีแถว season_game_results / player_season_stats', gRows.log === 0 && gRows.stat === 0, JSON.stringify(gRows));
    check('สมาชิกในเกมเดียวกันยังถูกบันทึกครบ', mRows.log === 1 && mRows.stat === 1, JSON.stringify(mRows));
    check('เกมที่มีแต่ guest → ไม่เขียนอะไร', (await playerRepository.recordGameResults(null, [{ userId: GS.id, won: true }])).length === 0 && (await rowsOf(GS.id)).log === 0);
    // แถวสถิติค้างของ guest (ใส่มือ · ยอดสูงมาก) ต้องไม่ถูกจัดอันดับ — คิวรีเดียวกับที่แสดงตารางและแจกกรอบ (rollover)
    await query('INSERT INTO player_season_stats (user_id, season_id, games_played, games_won, times_as_blacksheep, blacksheep_wins) VALUES ($1, $2, 100000, 100000, 0, 0)', [GS.id, seasonId]);
    const ranked = (await query(`WITH ${RANKED_SEASON_CTE} SELECT user_id, rank FROM ranked`, [seasonId])).rows.map((r) => String(r.user_id));
    check('คิวรีอันดับ (ใช้ทั้งแสดงและแจกกรอบ) ไม่มี guest · มีสมาชิก', !ranked.includes(String(GS.id)) && ranked.includes(String(MS.id)));
    const board = await playerRepository.findLeaderboard(20);
    const lb = await call('GET', '/api/leaderboard', { token: tokenG });
    check('guest เปิดดูตารางได้ (200) แต่ชื่อ guest ไม่อยู่ในตาราง', lb.status === 200 && !board.some((r) => r.publicName === GS.public_name) && !lb.body.leaderboard.some((r) => r.publicName === GS.public_name));

    // ── 6) [R] ──
    section('6. [R] ด่านสิทธิ์ไม่ตัดสินแบบ "ไม่ใช่ guest"');
    const offenders = [];
    (function walk(dir) {
      for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, ent.name);
        if (ent.isDirectory()) { if (!['migrations', 'auth'].includes(ent.name)) walk(full); continue; }
        if (!ent.name.endsWith('.js')) continue;
        const code = fs.readFileSync(full, 'utf8').split('\n').filter((l) => !l.trim().startsWith('//'));
        if (code.some((l) => /account_kind\s*[!=]==?\s*'guest'/.test(l))) offenders.push(path.relative(ROOT, full));
      }
    })(path.join(ROOT, 'server', 'src'));
    check("นอก server/src/auth ไม่มีโค้ดที่ตัดสินด้วย account_kind === / !== 'guest'", offenders.length === 0, offenders.join(', '));
  } finally {
    for (const s of socks) s.close();
    server.close();
    console.log('\n[cleanup]');
    await cleanup();
    check('ลบข้อมูลทดสอบออกหมดแล้ว', (await query('SELECT (SELECT count(*) FROM users WHERE id = ANY($1::bigint[]))::int + (SELECT count(*) FROM item_catalog WHERE code = ANY($2::text[]))::int AS c', [createdUserIds, [NO_ITEM, YES_ITEM]])).rows[0].c === 0);
    await closePool();
  }
  console.log(`\nรวม: ${pass} ผ่าน / ${fail} ไม่ผ่าน`);
  process.exit(fail === 0 ? 0 : 1);
})().catch(async (e) => {
  console.error('ล้มระหว่างเทสต์:', e);
  try { await cleanup(); await closePool(); } catch { /* ไม่มีอะไรทำต่อ */ }
  process.exit(1);
});

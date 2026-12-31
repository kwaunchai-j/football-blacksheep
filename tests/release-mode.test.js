// เฟส 27 🔒 — โหมดปล่อย beta (design.md §3.17 RM-1…RM-17 · §2.15 · plan.md T-2701…T-2706 · T-2714 · T-2715 · T-2718 · T-1009)
// test-plan.md TP-RM · TP-2714 · TP-2715 · TP-1009
//
// ใช้ **ฐานชั่วคราว** fbs_rmtest_* ที่สร้าง/migrate (0001→0003 ผ่าน runner)/seed/ลบเอง — ไม่แตะฐาน dev เลย
// (ต้องมี role ที่ CREATEDB: ตั้ง MIGTEST_ADMIN_URL ให้ชี้ localhost · ไม่ตั้ง = ใช้ DATABASE_URL)
// โหมด beta ตั้งชัด ๆ ที่นี่เอง (ไม่รับค่าจากภายนอก) · ส่วน "กลับเป็น full" รันใน process ลูก
process.env.RELEASE_MODE = 'beta';
delete process.env.GAME_MODE_WHOAMI; // ชุดนี้ตรวจค่า auto ของ beta (whoami ปิด · RM-18) — ไม่รับสวิตช์จากภายนอก
process.env.MATCH_CLUE_ROUNDS = '1';
process.env.JWT_SECRET = require('crypto').randomBytes(36).toString('base64url');

const path = require('path');
const http = require('http');
const { spawnSync } = require('child_process');
const { Client } = require('pg');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const ROOT = path.join(__dirname, '..');
const rid = Math.random().toString(36).slice(2, 8);
const DB_NAME = `fbs_rmtest_${rid}`;
const adminUrl = new URL(process.env.MIGTEST_ADMIN_URL || process.env.DATABASE_URL);
adminUrl.pathname = '/postgres';
const tempUrl = new URL(adminUrl);
tempUrl.pathname = '/' + DB_NAME;
process.env.DATABASE_URL = tempUrl.toString(); // ต้องตั้งก่อน require โค้ด server

let pass = 0;
let fail = 0;
const check = (name, ok, extra = '') => {
  if (ok) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' :: ' + extra : '')); }
};
const section = (t) => console.log(`\n[${t}]`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rejects = async (fn) => { try { await fn(); return null; } catch (e) { return e; } };

async function admin(sql) {
  const c = new Client({ connectionString: adminUrl.toString() });
  await c.connect();
  try { return await c.query(sql); } finally { await c.end(); }
}
function script(name, args = [], extraEnv = {}) {
  const r = spawnSync(process.execPath, [path.join(ROOT, 'server', 'scripts', name), ...args], { env: { ...process.env, ...extraEnv }, encoding: 'utf8', cwd: ROOT, timeout: 120000 });
  return { status: r.status, out: `${r.stdout || ''}${r.stderr || ''}` };
}

(async () => {
  if (!['localhost', '127.0.0.1', '::1'].includes(adminUrl.hostname)) throw new Error('MIGTEST_ADMIN_URL / DATABASE_URL ต้องชี้ localhost');
  try {
    await admin(`CREATE DATABASE ${DB_NAME}`);
  } catch (err) {
    check('สร้างฐานชั่วคราวได้ (role ต้องมี CREATEDB — ตั้ง MIGTEST_ADMIN_URL)', false, err.message);
    console.log(`\nรวม: ${pass} ผ่าน / ${fail} ไม่ผ่าน`);
    process.exit(1);
  }

  let server;
  let closePool;
  const socks = [];
  try {
    const mig = script('db-migrate.js');
    check('0001 → 0002 → 0003 รันผ่าน runner บนฐานว่าง (ไม่ต้องมีธง irreversible)', mig.status === 0 && /0003_event_frames/.test(mig.out), mig.out.slice(-300));
    const again = script('db-migrate.js');
    check('รัน runner ซ้ำ → ไม่มีไฟล์ค้าง', again.status === 0 && again.out.includes('ไม่มีไฟล์ค้าง'), again.out.slice(-200));
    const seed = script('db-seed.js');
    check('seed คลังคำลงฐานชั่วคราวได้', seed.status === 0, seed.out.slice(-300));

    const createApp = require(ROOT + '/server/src/app');
    const createRealtimeServer = require(ROOT + '/server/src/realtime');
    const pool = require(ROOT + '/server/src/db/pool');
    closePool = pool.closePool;
    const { query } = pool;
    const { features, releaseMode } = require(ROOT + '/server/src/config/features');
    const authService = require(ROOT + '/server/src/auth/authService');
    const { signAuthToken } = require(ROOT + '/server/src/auth/tokens');
    const walletRepository = require(ROOT + '/server/src/db/repositories/walletRepository');
    const itemRepository = require(ROOT + '/server/src/db/repositories/itemRepository');
    const frameRepository = require(ROOT + '/server/src/db/repositories/frameRepository');
    const playerRepository = require(ROOT + '/server/src/db/repositories/playerRepository');
    const seasonRepository = require(ROOT + '/server/src/db/repositories/seasonRepository');
    const reportRepository = require(ROOT + '/server/src/db/repositories/reportRepository');
    const quizMode = require(ROOT + '/server/src/game/modes/quizMode');
    const whoamiMode = require(ROOT + '/server/src/game/modes/whoamiMode');
    const Room = require(ROOT + '/server/src/game/Room');
    const { env } = require(ROOT + '/server/src/config/env');
    const { io: ioClient } = require('socket.io-client');

    server = http.createServer(createApp());
    const realtime = createRealtimeServer(server);
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const port = server.address().port;

    const call = async (method, p, { token, headers = {}, body } = {}) => {
      const res = await fetch(`http://127.0.0.1:${port}${p}`, {
        method,
        headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      return { status: res.status, body: await res.json().catch(() => null) };
    };
    const connect = (token) => new Promise((resolve, reject) => {
      const s = ioClient(`http://127.0.0.1:${port}`, { transports: ['websocket'], reconnection: false, auth: { token } });
      s.on('connect', () => { socks.push(s); resolve(s); });
      s.on('connect_error', reject);
    });
    const race = (sock, events, ms = 5000) => new Promise((resolve) => {
      const hs = [];
      const off = () => hs.forEach(([e, h]) => sock.off(e, h));
      const t = setTimeout(() => { off(); resolve({ event: '__timeout' }); }, ms);
      for (const e of events) { const h = (payload) => { clearTimeout(t); off(); resolve({ event: e, payload }); }; hs.push([e, h]); sock.on(e, h); }
    });
    const member = (tag) => authService.loginWithGoogle({ googleId: `qa-rm-${tag}-${rid}`, email: `qa-rm-${tag}-${rid}@example.test`, displayName: `QA rm ${tag}` });
    const guest = async (tag) => {
      const { rows } = await query("INSERT INTO users (account_kind, guest_device_hash, public_name) VALUES ('guest', $1, 'guest' || nextval('guest_name_seq')) RETURNING id", [`hash-rm-${tag}-${rid}`]);
      return authService.resolveUserFromClaims({ sub: String(rows[0].id), tv: 0 });
    };
    const framesOf = async (id) => (await query("SELECT frame_code, source FROM user_frames WHERE user_id = $1 ORDER BY frame_code", [id])).rows;
    const equippedOf = async (id) => (await query('SELECT equipped_frame_code FROM users WHERE id = $1', [id])).rows[0].equipped_frame_code;
    const countOf = async (table) => (await query(`SELECT count(*)::int c FROM ${table}`)).rows[0].c;

    // ── 1) ความสามารถ + GET /api/app/config ──
    section('1. features 14 ค่า + GET /api/app/config (T-2701 · T-2705)');
    const EXPECT_BETA = { economy: false, ads: false, iap: false, shop: false, hard: false, queueFee: false, guestUpgrade: false, seasonFrames: false, headsup: true, betaFrame: true, leaderboard: false, seasonStats: false, whoami: false, whoamiWeb: false };
    check('releaseMode = beta · features ครบ 14 ค่าตาม RM-3 · RM-18 (เปิดเฉพาะ betaFrame · headsup (RM-19) · whoami ปิดตาม auto)', releaseMode === 'beta' && JSON.stringify(features) === JSON.stringify(EXPECT_BETA), JSON.stringify(features));
    check('features แก้ไม่ได้ขณะรัน (แช่แข็ง)', Object.isFrozen(features));
    const M = await member('cfg');
    const tokenM = signAuthToken(M);
    check('ไม่มี token → 401', (await call('GET', '/api/app/config')).status === 401);
    const cfg = await call('GET', '/api/app/config', { token: tokenM });
    check('มี Bearer → 200 { releaseMode, features } ตรงกับที่ server ใช้', cfg.status === 200 && cfg.body.releaseMode === 'beta' && JSON.stringify(cfg.body.features) === JSON.stringify(EXPECT_BETA) && Object.keys(cfg.body).length === 2, JSON.stringify(cfg.body));
    const spoof = await call('GET', '/api/app/config?releaseMode=full&economy=true', { token: tokenM, headers: { 'x-release-mode': 'full' } });
    check('query / header จากคำขอไม่มีผลกับ features (RM-7)', JSON.stringify(spoof.body) === JSON.stringify(cfg.body));

    // ── 2) HTTP 404 ──
    section('2. route ของความสามารถที่ปิดไม่เมานต์ → 404 ทั้งมีและไม่มี token (RM-4 ก)');
    const CLOSED = [
      ['GET', '/api/wallet'], ['GET', '/api/wallet/history'], ['GET', '/api/items'], ['POST', '/api/items/rename_card/purchase'],
      ['POST', '/api/profile/frames/ring_bronze/purchase'], ['GET', '/api/ads/config'], ['GET', '/api/ads/admob/ssv'], ['POST', '/api/ads/rewarded/ticket'],
      ['GET', '/api/leaderboard'], // headsup เปิดใน beta แล้ว (RM-19 · T-2721) — ตรวจแยกด้านล่าง
      ['POST', '/api/iap/verify'],
    ];
    env.adminKey = env.adminKey || 'changeme-admin-key-0123456789';
    const open = [];
    for (const [method, p] of CLOSED) {
      for (const [label, opts] of [['ไม่มี token', {}], ['มี token', { token: tokenM }], ['มี ADMIN_KEY', { headers: { 'x-admin-key': env.adminKey } }]]) {
        const r = await call(method, p, { ...opts, body: method === 'GET' ? undefined : {} });
        if (r.status !== 404) open.push(`${method} ${p} (${label}) → ${r.status}`);
      }
    }
    check(`ทุกเส้นที่ปิด (${CLOSED.length} เส้น × 3 แบบ) ตอบ 404`, open.length === 0, open.join(' | '));
    // RM-19 (T-2721): Heads Up เมานต์ใน beta — เส้นผู้เล่นต้องมี Bearer · เส้นแอดมินต้องมี ADMIN_KEY · /finish มีด้วย (รายละเอียดอยู่ใน headsup-finish.test.js)
    const huRes = {
      catAnon: (await call('GET', '/api/headsup/categories')).status,
      cat: (await call('GET', '/api/headsup/categories', { token: tokenM })).status,
      deckBadSeconds: (await call('POST', '/api/headsup/deck', { token: tokenM, body: { categories: ['x'], seconds: 45 } })).status,
      finishAnon: (await call('POST', '/api/headsup/finish', { body: {} })).status,
      finishBad: (await call('POST', '/api/headsup/finish', { token: tokenM, body: { deckToken: 'x' } })).status,
      adminAnon: (await call('GET', '/api/headsup/admin/categories')).status,
      adminKey: (await call('GET', '/api/headsup/admin/categories', { headers: { 'x-admin-key': env.adminKey } })).status,
    };
    check('beta: /api/headsup/* เมานต์ (ไม่ใช่ 404): ไม่มี token 401 · มี token 200 · seconds ผิด 400 · /finish 401/400 · แอดมิน 401/200', JSON.stringify(huRes) === JSON.stringify({ catAnon: 401, cat: 200, deckBadSeconds: 400, finishAnon: 401, finishBad: 400, adminAnon: 401, adminKey: 200 }), JSON.stringify(huRes));
    const framesAnon = await call('GET', '/api/frames');
    const frames = await call('GET', '/api/frames', { token: tokenM });
    const betaRow = frames.body?.frames?.find((f) => f.code === 'beta_tester');
    check('GET /api/frames ยังเมานต์: ไม่มี token → 401 · มี token → 200 และมีแถว beta_tester (source event · assetUrl null)', framesAnon.status === 401 && frames.status === 200 && betaRow?.source === 'event' && betaRow.assetUrl === null, `${framesAnon.status} ${frames.status} ${JSON.stringify(betaRow)}`);
    const Gp = await guest('put');
    const putGuest = await call('PUT', '/api/profile/frame', { token: signAuthToken(Gp), body: { code: 'beta_tester' } });
    check('PUT /api/profile/frame ยังเมานต์: guest → 403 (GA-4) · สมาชิกถอดกรอบได้ · กรอบที่ไม่มี → 403', putGuest.status === 403
      && (await call('PUT', '/api/profile/frame', { token: tokenM, body: { code: null } })).status === 200
      && (await call('PUT', '/api/profile/frame', { token: tokenM, body: { code: 'beta_tester' } })).status === 403, String(putGuest.status));
    check('/api/auth/me รูปเดิม (coins ยังคืน)', typeof (await call('GET', '/api/auth/me', { token: tokenM })).body?.user?.coins === 'number');

    // ── 3) ด่านชั้นข้อมูล ──
    section('3. ด่านชั้นข้อมูล (RM-4 ค · T-2703 · T-2718)');
    const throws = [];
    for (const reason of ['signup_bonus', 'ad_reward', 'item_purchase', 'frame_purchase', 'match_entry', 'topup', 'admin_adjust', 'refund']) {
      const e = await rejects(() => walletRepository.credit(M.id, 1, reason, `rm-${reason}-${rid}`));
      if (e?.statusCode !== 403) throws.push(reason);
    }
    check('applyDelta ปฏิเสธทุก reason รวม admin_adjust', throws.length === 0, throws.join(','));
    check('ไม่มีบรรทัดสมุดบัญชีเลย', (await countOf('coin_transactions')) === 0);
    check('itemRepository.purchase ถูกปฏิเสธ', (await rejects(() => itemRepository.purchase(M.id, 'hard_mode_unlock', `k-${rid}-123456`)))?.statusCode === 403);
    await query("INSERT INTO item_catalog (code, name_th, price_coins, repeatable) VALUES ('rename_card', 'qa', 5, true) ON CONFLICT (code) DO NOTHING");
    await query("INSERT INTO user_items (user_id, item_code, qty) VALUES ($1, 'rename_card', 1)", [M.id]);
    check('consumeOne คืน false และไม่เขียน user_items', (await itemRepository.consumeOne(M.id, 'rename_card')) === false && (await itemRepository.ownedQty(M.id, 'rename_card')) === 1);
    check('frameRepository.purchase (source=purchase) ถูกปฏิเสธ', (await rejects(() => frameRepository.purchase(M.id, 'ring_bronze')))?.statusCode === 403 && (await framesOf(M.id)).length === 0);
    check('recordGameResults ถูกปฏิเสธที่ repository (seasonStats ปิด)', (await rejects(() => playerRepository.recordGameResults(null, [{ userId: M.id, won: true }])))?.statusCode === 403
      && (await countOf('season_game_results')) === 0 && (await countOf('player_season_stats')) === 0);

    // ── 4) สิ่งที่ข้ามเงียบ ๆ ──
    section('4. ไม่มีโบนัสสมัคร · เปลี่ยนชื่อฟรีทุกคนรวม guest (RM-5 · ผู้ใช้สั่ง 2026-12-31)');
    const fresh = await member('bonus');
    check('สมาชิกใหม่ใน beta: ยอด 0 ไม่มีบรรทัด signup_bonus และ login ไม่ล้ม', fresh.coin_balance === 0 && (await countOf('coin_transactions')) === 0, String(fresh.coin_balance));
    const first = await call('PUT', '/api/profile/name', { token: signAuthToken(fresh), body: { name: `rm_a_${rid}` } });
    const second = await call('PUT', '/api/profile/name', { token: signAuthToken(fresh), body: { name: `rm_b_${rid}` } });
    check('สมาชิกเปลี่ยนชื่อได้ซ้ำโดยไม่ต้องมีการ์ด', first.status === 200 && second.status === 200 && second.body.user.publicName === `rm_b_${rid}`, `${first.status}/${second.status}`);
    const renamer = await guest('rename');
    const rename = (name, who = renamer) => call('PUT', '/api/profile/name', { token: signAuthToken(who), body: { name } });
    const g1 = await rename(`rm_g1_${rid}`);
    const g2 = await rename(`rm_g2_${rid}`);
    check('guest เปลี่ยนชื่อได้ซ้ำ · ยังเป็น guest และไม่ถูกบังคับตั้งชื่อ', g1.status === 200 && g2.status === 200 && g2.body.user.publicName === `rm_g2_${rid}` && g2.body.user.kind === 'guest' && g2.body.user.needsName === false, JSON.stringify(g2.body));
    const me = await call('GET', '/api/auth/me', { token: signAuthToken(renamer) });
    check('โหลดใหม่ยังเป็นชื่อใหม่', me.body.user.publicName === `rm_g2_${rid}`, JSON.stringify(me.body));
    check('ชื่อซ้ำกับคนอื่น (ไม่สนตัวพิมพ์) → 409', (await rename(`RM_B_${rid}`)).status === 409);
    for (const bad of ['ab', 'a b', 'guest42', 'fuck_1', 'ก'.repeat(21)]) check(`guest ตั้งชื่อ ${bad.slice(0, 8)} → 400`, (await rename(bad)).status === 400);
    check('ชื่อที่ถูกปฏิเสธไม่เปลี่ยนชื่อเดิม', (await query('SELECT public_name FROM users WHERE id = $1', [renamer.id])).rows[0].public_name === `rm_g2_${rid}`);
    check('ชื่อเก่าที่ปล่อยแล้วคนอื่นใช้ได้', (await rename(`rm_g1_${rid}`, await guest('rename2'))).status === 200);

    // ── 5) คิวฟรี + Hard ปิด ──
    section('5. คิวมาตรฐานฟรี: guest ยอด 0 เข้าคิวและเล่นได้ · Hard ถูกปฏิเสธ (RM-4 ข · RM-5)');
    const G1 = await guest('q1');
    const G2 = await guest('q2');
    const Q3 = await member('q3');
    const players = [G1, G2, Q3];
    const pids = players.map((_, i) => `qa-rm-p${i}-${rid}`);
    const s = [];
    for (const u of players) s.push(await connect(signAuthToken(u)));
    s[0].emit('createRoom', { pid: pids[0], mode: 'blacksheep', clueRounds: 1, difficulty: 'hard' });
    const hardRoom = await race(s[0], ['roomCreated', 'gameError']);
    check('createRoom แบบ Hard → gameError "ยังไม่เปิดในรุ่นนี้" ไม่สร้างห้อง', hardRoom.event === 'gameError' && hardRoom.payload.message === 'ยังไม่เปิดในรุ่นนี้' && realtime.ctx.rooms.rooms.size === 0, JSON.stringify(hardRoom));
    s[0].emit('joinQueue', { pid: pids[0], queue: 'hard' });
    const hardQueue = await race(s[0], ['queueUpdate', 'gameError']);
    check("joinQueue { queue: 'hard' } → gameError ไม่เข้าคิว", hardQueue.event === 'gameError' && hardQueue.payload.message === 'ยังไม่เปิดในรุ่นนี้', JSON.stringify(hardQueue));
    s[0].emit('joinQueue', { pid: pids[0] });
    const q1 = await race(s[0], ['queueUpdate', 'gameError']);
    check('guest ยอด 0 เข้าคิวได้ · entryCoins = 0', q1.event === 'queueUpdate' && q1.payload.entryCoins === 0 && q1.payload.waiting === 1, JSON.stringify(q1));
    const found = s.map((sock) => race(sock, ['matchFound', 'matchFailed', 'gameError'], 8000));
    const started = s.map((sock) => race(sock, ['gameStarted'], 8000));
    s[1].emit('joinQueue', { pid: pids[1] });
    await sleep(150);
    s[2].emit('joinQueue', { pid: pids[2] });
    const matched = await Promise.all(found);
    await Promise.all(started);
    check('ครบคน → matchFound ทุกคน · entryCoins 0 · balance null', matched.every((m) => m.event === 'matchFound' && m.payload.entryCoins === 0 && m.payload.balance === null), JSON.stringify(matched.map((m) => [m.event, m.payload?.entryCoins, m.payload?.balance])));
    check('ไม่มีบรรทัด match_entry / สมุดบัญชีใด ๆ', (await countOf('coin_transactions')) === 0);

    // ── 6) เกมแกะดำจริงจนจบ → กรอบ beta ──
    section('6. เล่นจบ 1 เกม (แกะดำ จากคิว) → ทุกคนได้กรอบ beta · ไม่มีสถิติฤดูกาล (T-2715 · T-2718)');
    const code = matched[0].payload.code;
    const room = realtime.ctx.rooms.getRoom(code);
    const sockOf = (pid) => s[pids.indexOf(pid)];
    for (let i = 0; i < 12 && room.status === 'clue'; i++) {
      const turn = room.turnOrder[room.currentTurnIndex % room.turnOrder.length];
      const before = room.clues.length;
      sockOf(turn).emit('submitClue', `ใบ้${i}`);
      for (let w = 0; w < 40 && room.clues.length === before && room.status === 'clue'; w++) await sleep(50);
    }
    check('จบช่วงคำใบ้ → เข้าสู่การโหวต', room.status === 'voting', room.status);
    const resultP = race(s[0], ['roundResult'], 8000);
    for (const pid of pids) {
      const target = pid === room.blacksheepId ? pids.find((p) => p !== pid) : room.blacksheepId;
      sockOf(pid).emit('submitVote', target);
      await sleep(80);
    }
    const result = await resultP;
    check('ประกาศผลเกมได้ตามปกติ', result.event === 'roundResult' && result.payload.inconclusive !== true && Boolean(result.payload.outcome), JSON.stringify([result.event, result.payload?.outcome, result.payload?.inconclusive]));
    const got = await Promise.all(players.map((u) => framesOf(u.id)));
    check('ผู้เล่นทุกคนรวม guest ได้แถว user_frames beta_tester (source event) คนละหนึ่ง', got.every((f) => f.length === 1 && f[0].frame_code === 'beta_tester' && f[0].source === 'event'), JSON.stringify(got));
    check('guest ถูกใส่กรอบให้อัตโนมัติ · สมาชิกไม่ถูกใส่', (await equippedOf(G1.id)) === 'beta_tester' && (await equippedOf(G2.id)) === 'beta_tester' && (await equippedOf(Q3.id)) === null);
    check('อวาตาร์ของ guest ในห้องมีกรอบแล้ว (ผู้เล่นอื่นเห็น)', room.players.get(pids[0]).avatar?.frameCode === 'beta_tester');
    check('ไม่มีแถว season_game_results / player_season_stats · ไม่แตะเหรียญ', (await countOf('season_game_results')) === 0 && (await countOf('player_season_stats')) === 0 && (await countOf('coin_transactions')) === 0);
    const sNew = await connect(signAuthToken(await authService.resolveUserFromClaims({ sub: String(G1.id), tv: 0 })));
    sNew.emit('createRoom', { pid: `qa-rm-new-${rid}`, mode: 'blacksheep', clueRounds: 1 });
    const next = await race(sNew, ['roomCreated', 'gameError']);
    check('ห้องถัดไปแสดงกรอบของ guest ใน playerList', next.event === 'roomCreated' && next.payload.players[0].avatar?.frameCode === 'beta_tester', JSON.stringify(next.payload?.players?.[0]));
    check('สมาชิกใส่กรอบ beta เองได้ผ่าน PUT /api/profile/frame', (await call('PUT', '/api/profile/frame', { token: signAuthToken(Q3), body: { code: 'beta_tester' } })).status === 200 && (await equippedOf(Q3.id)) === 'beta_tester');

    // ── 7) อีกสองโหมด + กรณีขอบ ──
    section('7. ทายคำถาม · ฉันคือใคร · คนออกกลางเกม · บัญชีปิด · แจกซ้ำ · แจกล้ม (TP-2715 ข้อ 1–6)');
    const fakeRoom = (mode, users) => {
      const r = new Room({ code: `RM${mode.slice(0, 2)}${rid}`, hostId: 'p0', hostNickname: 'p0', hostSocketId: null, hostRejoinToken: 't', hostUserId: users[0].id, hostAvatar: null, mode, initialClueRounds: 1 });
      users.slice(1).forEach((u, i) => r.players.set(`p${i + 1}`, { nickname: `p${i + 1}`, rejoinToken: 't', userId: u.id, avatar: null }));
      r.turnOrder = r.playerIds();
      return r;
    };
    for (const [mode, impl] of [['quiz', quizMode], ['whoami', whoamiMode]]) {
      const stay = await guest(`${mode}-stay`);
      const mem = await member(`${mode}-mem`);
      const left = await guest(`${mode}-left`);
      const off = await member(`${mode}-off`);
      await query('UPDATE users SET is_active = false WHERE id = $1', [off.id]);
      const r = fakeRoom(mode, [stay, mem, left, off]);
      r.players.delete('p2'); // ออกกลางเกม
      r.turnOrder = r.playerIds();
      await impl.persistOutcome(r);
      await impl.persistOutcome(r); // เกมที่สอง / เรียกซ้ำ
      check(`${mode}: ผู้ที่อยู่ตอนจบได้คนละหนึ่งแถว (เรียกซ้ำไม่ซ้ำ)`, (await framesOf(stay.id)).length === 1 && (await framesOf(mem.id)).length === 1);
      check(`${mode}: คนออกกลางเกมและบัญชีที่ปิดไม่ได้`, (await framesOf(left.id)).length === 0 && (await framesOf(off.id)).length === 0);
    }
    const keep = await guest('keep');
    await query("INSERT INTO user_frames (user_id, frame_code, source) VALUES ($1, 'ring_bronze', 'purchase')", [keep.id]);
    await query("UPDATE users SET equipped_frame_code = 'ring_bronze' WHERE id = $1", [keep.id]);
    await quizMode.persistOutcome(fakeRoom('quiz', [keep]));
    check('guest ที่มีกรอบใส่อยู่แล้วไม่ถูกทับ (ได้กรอบ beta เก็บไว้)', (await equippedOf(keep.id)) === 'ring_bronze' && (await framesOf(keep.id)).length === 2);
    const broken = await guest('broken');
    const realGrant = frameRepository.grantEventFrame;
    let finished = false;
    try {
      frameRepository.grantEventFrame = async () => { throw new Error('qa-forced-grant-failure'); };
      await quizMode.persistOutcome(fakeRoom('quiz', [broken]));
      finished = true;
    } finally { frameRepository.grantEventFrame = realGrant; }
    check('แจกล้ม → การจบเกมไม่ล้ม (ไม่โยน)', finished && (await framesOf(broken.id)).length === 0);
    check('grantEventFrame แจกได้เฉพาะกรอบ source=event (ขอกรอบร้าน → ไม่ได้อะไร)', (await frameRepository.grantEventFrame(broken.id, 'ring_bronze')).granted === false && (await framesOf(broken.id)).length === 0);

    // ── 8) ฤดูกาล (RM-15) ──
    section('8. season:rollover ใน beta ไม่ปิดฤดูกาล แม้เกินกำหนดและใส่ --force');
    await query("UPDATE seasons SET started_at = now() - interval '90 days' WHERE ended_at IS NULL");
    const seasonsBefore = JSON.stringify((await query('SELECT id, started_at, ended_at FROM seasons ORDER BY id')).rows);
    const r1 = await seasonRepository.rollover({ force: true });
    const cli = script('season-rollover.js', ['--force']);
    check('repository → beta_skipped', r1.status === 'beta_skipped', JSON.stringify(r1));
    check('สคริปต์ exit 0 + log "beta: ข้ามการปิดฤดูกาล"', cli.status === 0 && cli.out.includes('beta: ข้ามการปิดฤดูกาล'), cli.out.slice(-200));
    check('ตาราง seasons ไม่เปลี่ยนเลย (รวม started_at)', JSON.stringify((await query('SELECT id, started_at, ended_at FROM seasons ORDER BY id')).rows) === seasonsBefore);
    await query('UPDATE seasons SET ended_at = now() WHERE ended_at IS NULL');
    check('ไม่มีฤดูกาลเปิดอยู่เลย → ยังเปิดฤดูกาลให้', (await seasonRepository.rollover()).status === 'opened');

    // ── 9) 0003 constraint ──
    section('9. 0003 — CHECK ของ frames / user_frames (TP-2714)');
    const bad = [
      ["event มีราคา", "INSERT INTO frames (code, name_th, source, price_coins) VALUES ('qa_e1', 'q', 'event', 5)"],
      ['event มี rank_min', "INSERT INTO frames (code, name_th, source, rank_min) VALUES ('qa_e2', 'q', 'event', 1)"],
      ['event มี rank_max', "INSERT INTO frames (code, name_th, source, rank_max) VALUES ('qa_e3', 'q', 'event', 1)"],
      ['coin ไม่มีราคา (เดิม)', "INSERT INTO frames (code, name_th, source) VALUES ('qa_e4', 'q', 'coin')"],
      ['rank ไม่มีช่วง (เดิม)', "INSERT INTO frames (code, name_th, source) VALUES ('qa_e5', 'q', 'rank')"],
      ['source แปลก', "INSERT INTO frames (code, name_th, source) VALUES ('qa_e6', 'q', 'gift')"],
      ['user_frames source แปลก', `INSERT INTO user_frames (user_id, frame_code, source) VALUES (${Number(broken.id)}, 'beta_tester', 'gift')`],
    ];
    for (const [why, sql] of bad) check(`ถูกปฏิเสธ: ${why}`, (await rejects(() => query(sql)))?.code === '23514');
    check('มีแถว beta_tester แถวเดียว (asset_url NULL)', (await query("SELECT count(*)::int c FROM frames WHERE code = 'beta_tester' AND source = 'event' AND asset_url IS NULL")).rows[0].c === 1);

    // ── 10) ตัวเลขรายงาน (T-1009 · MD-8) ──
    section('10. หน้ารายงาน: จำนวนรายงานทั้งหมด + จำนวนผู้รายงานไม่ซ้ำ (TP-1009)');
    const target = await member('target');
    const rep1 = await member('rep1');
    const rep2 = await member('rep2');
    const add = (reporterUserId, reporterPid) => reportRepository.insert({ reporterUserId, reporterPid, reportedUserId: target.id, reportedPid: 'tp', reportedName: 't', roomCode: `R${rid}`, contextText: 'x' });
    const countsNow = async () => {
      const row = (await reportRepository.list({ status: 'all' })).find((r) => String(r.reportedUserId) === String(target.id));
      return [row?.reportedTotal, row?.reportedDistinctReporters];
    };
    await add(rep1.id, 'a'); await add(rep1.id, 'b');
    check('คนเดียวรายงานสองครั้ง → ทั้งหมด 2 ไม่ซ้ำ 1', JSON.stringify(await countsNow()) === '[2,1]', JSON.stringify(await countsNow()));
    await add(rep2.id, 'c');
    check('คนที่สองรายงาน → 3 / 2', JSON.stringify(await countsNow()) === '[3,2]');
    await add(null, 'old-pid'); await add(null, 'old-pid');
    check('แถวเก่าไม่มี reporter_user_id นับด้วย reporter_pid → 5 / 3', JSON.stringify(await countsNow()) === '[5,3]', JSON.stringify(await countsNow()));
    await query('UPDATE player_reports SET context_text = NULL');
    check('ลบข้อความแล้วตัวเลขไม่ลด', JSON.stringify(await countsNow()) === '[5,3]');
    const viaApi = await call('GET', '/api/reports?status=all', { headers: { 'x-admin-key': env.adminKey } });
    check('API แอดมินคืนทั้งสองตัวเลข · ไม่มี ADMIN_KEY → ปฏิเสธ', viaApi.body?.reports?.[0]?.reportedDistinctReporters === 3 && viaApi.body.reports[0].reportedTotal === 5 && (await call('GET', '/api/reports')).status === 401, JSON.stringify(viaApi.body?.reports?.[0]));

    // ── 11) กลับเป็น full: ข้อมูลอยู่ครบ เส้นทางเต็มกลับมา (RM-1 · RM-6 · TP-RM 12) ──
    section('11. ฐานเดียวกัน บูตใหม่เป็น full → ข้อมูลเดิมครบ เส้นทางกลับมา');
    await query('UPDATE users SET coin_balance = 77 WHERE id = $1', [M.id]);
    const framesBefore = await countOf('user_frames');
    const childScript = [
      "const http=require('http');const createApp=require('./server/src/app');const {query,closePool}=require('./server/src/db/pool');",
      "const a=require('./server/src/auth/authService');const {signAuthToken}=require('./server/src/auth/tokens');",
      "(async()=>{const s=http.createServer(createApp());await new Promise(r=>s.listen(0,'127.0.0.1',r));const p=s.address().port;",
      `const u=await a.resolveUserFromClaims({sub:'${Number(M.id)}',tv:0});const t=signAuthToken(u);`,
      "const g=async(x)=>{const r=await fetch('http://127.0.0.1:'+p+x,{headers:{authorization:'Bearer '+t}});return {s:r.status,b:await r.json().catch(()=>null)}};",
      "const w=await g('/api/wallet');const l=await g('/api/leaderboard');const i=await g('/api/items');const c=await g('/api/app/config');",
      "const n=(await query('select count(*)::int c from user_frames')).rows[0].c;",
      "console.log('RESULT '+JSON.stringify({w:w.s,bal:w.b&&w.b.balance,l:l.s,i:i.s,mode:c.b.releaseMode,economy:c.b.features.economy,betaFrame:c.b.features.betaFrame,frames:n}));s.close();await closePool();})();",
    ].join('');
    const full = spawnSync(process.execPath, ['-e', childScript], { env: { ...process.env, RELEASE_MODE: 'full' }, encoding: 'utf8', cwd: ROOT, timeout: 60000 });
    const parsed = JSON.parse((/RESULT (.*)/.exec(full.stdout || '') || [null, '{}'])[1]);
    check('full: wallet · items · leaderboard ตอบ 200 · releaseMode=full', parsed.w === 200 && parsed.i === 200 && parsed.l === 200 && parsed.mode === 'full' && parsed.economy === true && parsed.betaFrame === false, `${full.stdout} ${full.stderr}`.slice(-300));
    check('ยอดเหรียญเดิมและแถว user_frames (รวม event) อยู่ครบ', parsed.bal === 77 && parsed.frames === framesBefore, JSON.stringify([parsed.bal, parsed.frames, framesBefore]));
  } finally {
    for (const s of socks) s.close();
    if (server) server.close();
    await sleep(300);
    if (closePool) await closePool();
    await admin(`DROP DATABASE IF EXISTS ${DB_NAME} WITH (FORCE)`);
    console.log('\n[cleanup]');
    check('ลบฐานชั่วคราวแล้ว', (await admin(`SELECT count(*)::int c FROM pg_database WHERE datname = '${DB_NAME}'`)).rows[0].c === 0);
  }
  console.log(`\nรวม: ${pass} ผ่าน / ${fail} ไม่ผ่าน`);
  process.exit(fail === 0 ? 0 : 1);
})().catch(async (e) => {
  console.error('ล้มระหว่างเทสต์:', e);
  try { await admin(`DROP DATABASE IF EXISTS ${DB_NAME} WITH (FORCE)`); } catch { /* ไม่มีอะไรทำต่อ */ }
  process.exit(1);
});

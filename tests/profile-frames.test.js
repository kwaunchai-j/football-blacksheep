// รูปโปรไฟล์ + กรอบ + ปิดฤดูกาล — 2026-09-10
// ครอบเส้นที่ "ไม่มีอะไรรันมันเลย" ถ้าไม่มีไฟล์นี้: การซื้อกรอบ (หักเหรียญ + เป็นเจ้าของ ในทรานแซกชันเดียว),
// ด่านความเป็นเจ้าของตอนใส่กรอบ, อวาตาร์ letter/preset (รูป Google ถูกถอด 2026-09-13 · เฟส 5), การส่งอวาตาร์ไปกับ playerList และการปิดฤดูกาล
// ต้องมี Postgres จริง (ใช้ .env ของเครื่อง)

process.env.RELEASE_MODE = process.env.RELEASE_MODE || 'full'; // ชุดนี้ทดสอบเส้นทางเต็ม (design.md RM-12) — ต้องตั้งก่อน require โค้ด server
const http = require('http');
const ROOT = require('path').join(__dirname, '..');
const { io: ioClient } = require('socket.io-client');
const createApp = require(ROOT + '/server/src/app');
const createRealtimeServer = require(ROOT + '/server/src/realtime');
const { query, closePool } = require(ROOT + '/server/src/db/pool');
const authService = require(ROOT + '/server/src/auth/authService');
const seasonRepository = require(ROOT + '/server/src/db/repositories/seasonRepository');
const walletRepository = require(ROOT + '/server/src/db/repositories/walletRepository');
const { signAuthToken } = require(ROOT + '/server/src/auth/tokens');

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => {
  if (ok) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' :: ' + extra : '')); }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rid = Math.random().toString(36).slice(2, 8);
const PICTURE = 'https://lh3.googleusercontent.com/a/qa-' + rid;

const createdUserIds = [];
const createdSeasonIds = []; // ฤดูกาลที่เทสต์เปิดเอง — ลบทิ้งตอนจบ
let suspendedSeasonId = null; // ฤดูกาลจริงที่ถูกพักไว้ชั่วคราว — ต้องคืนกลับเสมอ

// เก็บกวาดให้ฐานข้อมูลกลับไปเหมือนก่อนรัน — ลำดับสำคัญ:
//   1. ลบผู้ใช้ทดสอบ (user_frames/สถิติของเขาตามไปด้วย ON DELETE CASCADE)
//   2. ลบฤดูกาลที่เทสต์เปิดเอง (กรอบรางวัลที่ผูกกับฤดูกาลนั้นตามไปด้วย CASCADE)
//   3. คืนฤดูกาลจริงให้กลับมาเปิด — ต้องทำหลังข้อ 2 เสมอ เพราะ unique index one_open_season
//      ห้ามมีสองฤดูกาลเปิดพร้อมกัน · ชี้ด้วย id ที่จำไว้ ไม่ใช่ max(id) ซึ่งจะไปโดนฤดูกาลผิดตัว
// ทั้งหมดต้องทนถูกเรียกซ้ำได้ เพราะ error handler ก็เรียกมันเหมือนกัน
async function cleanup() {
  await query('delete from coin_transactions where user_id = any($1::bigint[])', [createdUserIds]);
  await query('delete from users where id = any($1::bigint[])', [createdUserIds]);
  if (createdSeasonIds.length > 0) {
    await query('delete from user_frames where season_id = any($1::int[])', [createdSeasonIds]);
    await query('delete from player_season_stats where season_id = any($1::int[])', [createdSeasonIds]);
    await query('delete from seasons where id = any($1::int[])', [createdSeasonIds]);
    createdSeasonIds.length = 0;
  }
  if (suspendedSeasonId !== null) {
    await query('update seasons set ended_at = null where id = $1', [suspendedSeasonId]);
    suspendedSeasonId = null;
  }
}

function connect(port, token) {
  return new Promise((resolve, reject) => {
    const s = ioClient('http://127.0.0.1:' + port, {
      transports: ['websocket'], reconnection: false,
      auth: token ? { token: token } : {},
    });
    s.on('connect', () => resolve(s));
    s.on('connect_error', reject);
  });
}

function race(sock, events, timeoutMs = 4000) {
  return new Promise((resolve) => {
    const hs = [];
    const cleanupHandlers = () => hs.forEach(([e, h]) => sock.off(e, h));
    const t = setTimeout(() => { cleanupHandlers(); resolve({ event: '__timeout' }); }, timeoutMs);
    for (const e of events) {
      const h = (payload) => { clearTimeout(t); cleanupHandlers(); resolve({ event: e, payload }); };
      hs.push([e, h]);
      sock.on(e, h);
    }
  });
}

async function api(port, method, path, body, token) {
  const res = await fetch('http://127.0.0.1:' + port + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}

const googleClaims = (extra) => ({
  googleId: 'qa-pf-' + rid,
  email: 'qa-pf-' + rid + '@example.test',
  displayName: 'QA ' + rid,
  ...extra,
});

(async () => {
  const server = http.createServer(createApp());
  createRealtimeServer(server);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;

  // ── 1) ไม่มีรูปจาก Google ที่จุดใดในระบบ (design.md AV-1/AV-2 · เฟส 5) ────────
  console.log('\n[1] อวาตาร์ตั้งต้น = ตัวอักษรแรก · รูป Google ถูกทิ้ง');
  // ส่ง picture มาเหมือน Google ส่งจริง — ระบบต้องไม่เก็บและไม่มีที่ให้เก็บ
  const user = await authService.loginWithGoogle(googleClaims({ picture: PICTURE }));
  createdUserIds.push(user.id);
  check('avatar_kind ตั้งต้นเป็น letter', user.avatar_kind === 'letter', 'ได้ ' + user.avatar_kind);
  check('avatar_ref ตั้งต้นเป็น null', user.avatar_ref === null, 'ได้ ' + user.avatar_ref);
  check('ไม่มีคอลัมน์ google_picture ในแถวที่คืนมา', !('google_picture' in user));
  const noColumn = await query("select 1 from information_schema.columns where table_name='users' and column_name='google_picture'");
  check('คอลัมน์ google_picture ถูก DROP จากฐานแล้ว (§4 ขั้น 9)', noColumn.rowCount === 0);
  check('URL รูปไม่โผล่ที่ไหนใน user ที่ส่งออก', !JSON.stringify(authService.toPublicUser(user)).includes('googleusercontent'));
  const again = await authService.loginWithGoogle(googleClaims({ picture: PICTURE + '-v2' }));
  check('ล็อกอินรอบถัดไปก็ยังไม่มีอะไรเกี่ยวกับรูป Google', again.avatar_kind === 'letter' && !('google_picture' in again));

  const token = signAuthToken(user);

  // ── 2) เลือก preset แล้วรูป Google ต้องไม่เขียนทับอีก ─────────────────────
  console.log('\n[2] เลือก preset');
  const bad = await api(port, 'PUT', '/api/profile/avatar', { kind: 'preset', ref: '<script>' }, token);
  check('preset นอกลิสต์ถูกปฏิเสธ', bad.status === 400, JSON.stringify(bad.body));

  const picked = await api(port, 'PUT', '/api/profile/avatar', { kind: 'preset', ref: '🦊' }, token);
  check('เลือก preset ในลิสต์ได้', picked.status === 200 && picked.body.user.avatar.ref === '🦊', JSON.stringify(picked.body));

  const relogin = await authService.loginWithGoogle(googleClaims({ picture: PICTURE }));
  check('เลือก preset แล้ว ล็อกอินรอบหน้าไม่เขียนทับ', relogin.avatar_ref === '🦊', 'ได้ ' + relogin.avatar_ref);

  // 'google' ไม่ใช่ชนิดที่รับอีก (AV-1) — ต้อง 400 ไม่ใช่เงียบ ๆ กลายเป็นอย่างอื่น
  const googleKind = await api(port, 'PUT', '/api/profile/avatar', { kind: 'google' }, token);
  check("kind='google' ถูกปฏิเสธ 400", googleKind.status === 400, JSON.stringify(googleKind.body));

  // letter = ตัวอักษรแรก (ตัวหลัก) — สลับไปมากับ preset ได้ ref ของ letter เป็น null เสมอ
  const toLetter = await api(port, 'PUT', '/api/profile/avatar', { kind: 'letter' }, token);
  check('สลับเป็น letter ได้ (ref=null)',
    toLetter.status === 200 && toLetter.body.user.avatar.kind === 'letter' && toLetter.body.user.avatar.ref === null,
    JSON.stringify(toLetter.body?.user?.avatar));
  const backToPreset = await api(port, 'PUT', '/api/profile/avatar', { kind: 'preset', ref: '🐼' }, token);
  check('สลับกลับไป preset ได้อีก',
    backToPreset.status === 200 && backToPreset.body.user.avatar.ref === '🐼',
    JSON.stringify(backToPreset.body?.user?.avatar));
  const kindRow = await query('select avatar_kind, avatar_ref from users where id=$1', [user.id]);
  check('ฐานข้อมูลเก็บ preset ที่เลือก', kindRow.rows[0].avatar_kind === 'preset' && kindRow.rows[0].avatar_ref === '🐼', JSON.stringify(kindRow.rows[0]));

  // กลับไปใช้ 🦊 ต่อ เพื่อให้หมวดหลังจากนี้ยังเทียบกับค่าเดิมได้
  await api(port, 'PUT', '/api/profile/avatar', { kind: 'preset', ref: '🦊' }, token);

  // ── 2b) ชื่อที่คนอื่นเห็น ต้องไม่ใช่ชื่อจริง และห้ามซ้ำกัน ────────────────
  console.log('\n[2b] ชื่อสาธารณะ');
  const fresh = await api(port, 'GET', '/api/auth/me', undefined, token);
  check('บัญชีใหม่ได้ชื่อสาธารณะอัตโนมัติ', Boolean(fresh.body.user.publicName), JSON.stringify(fresh.body.user));
  // MA-14: /api/auth/me ห้ามมี displayName เลย (ชื่อจริงไม่แสดงที่ไหน) — สแกนทั้ง payload ไม่ใช่แค่ฟิลด์เดียว
  check('ชื่อสาธารณะไม่ใช่ชื่อจริงจาก Google และ payload ไม่มี displayName / ชื่อจริงเลย',
    !('displayName' in fresh.body.user) && fresh.body.user.publicName !== 'QA ' + rid && !JSON.stringify(fresh.body).includes('QA ' + rid),
    JSON.stringify(fresh.body.user));

  const myName = 'ผู้เล่นทดสอบ' + rid;
  const named = await api(port, 'PUT', '/api/profile/name', { name: myName }, token);
  check('ตั้งชื่อสาธารณะเองได้', named.status === 200 && named.body.user.publicName === myName, JSON.stringify(named.body));

  const blank = await api(port, 'PUT', '/api/profile/name', { name: '   ' }, token);
  check('ชื่อว่างถูกปฏิเสธ', blank.status === 400, JSON.stringify(blank.body));
  const tooLong = await api(port, 'PUT', '/api/profile/name', { name: 'ก'.repeat(21) }, token);
  check('ชื่อยาวเกิน 20 ตัวถูกปฏิเสธ', tooLong.status === 400, JSON.stringify(tooLong.body));
  const ctrl = await api(port, 'PUT', '/api/profile/name', { name: 'ก' + String.fromCharCode(10) + 'ข' }, token);
  check('ชื่อที่มีอักขระควบคุมถูกปฏิเสธ', ctrl.status === 400, JSON.stringify(ctrl.body));

  // อีกบัญชีมาชิงชื่อเดียวกัน — ต้องแพ้ ไม่ว่าจะพิมพ์ตัวใหญ่ตัวเล็กต่างกัน
  const other = await authService.loginWithGoogle({
    googleId: 'qa-pf2-' + rid, email: 'qa-pf2-' + rid + '@example.test', displayName: 'QA2 ' + rid, picture: null,
  });
  createdUserIds.push(other.id);
  const otherToken = signAuthToken(other);
  const dup = await api(port, 'PUT', '/api/profile/name', { name: myName }, otherToken);
  check('ชื่อซ้ำถูกปฏิเสธด้วย 409', dup.status === 409, JSON.stringify(dup.body));
  const dupCase = await api(port, 'PUT', '/api/profile/name', { name: myName.toUpperCase() }, otherToken);
  check('ชื่อซ้ำแบบต่างตัวพิมพ์ก็ถูกปฏิเสธ', dupCase.status === 409, JSON.stringify(dupCase.body));
  const okName = await api(port, 'PUT', '/api/profile/name', { name: 'อีกคน' + rid }, otherToken);
  check('ชื่อที่ไม่ซ้ำตั้งได้', okName.status === 200, JSON.stringify(okName.body));

  // ── 3) ซื้อกรอบ — หักเหรียญกับความเป็นเจ้าของต้องมาคู่กันเสมอ ─────────────
  console.log('\n[3] ซื้อกรอบด้วยเหรียญ');
  const frame = (await query("select code, price_coins from frames where source='coin' and is_active order by price_coins asc, code limit 1")).rows[0];

  const broke = await api(port, 'POST', '/api/profile/frames/' + frame.code + '/purchase', undefined, token);
  check('เหรียญไม่พอ → 402 และยังไม่ได้กรอบ', broke.status === 402, JSON.stringify(broke.body));
  const afterFail = await query('select count(*)::int c from user_frames where user_id=$1', [user.id]);
  check('ซื้อไม่สำเร็จแล้วไม่มีแถวความเป็นเจ้าของค้าง', afterFail.rows[0].c === 0, JSON.stringify(afterFail.rows));

  await walletRepository.credit(user.id, frame.price_coins, 'admin_adjust', 'qa-topup-' + rid);
  const balanceBefore = await walletRepository.getBalance(user.id);

  const bought = await api(port, 'POST', '/api/profile/frames/' + frame.code + '/purchase', undefined, token);
  check('ซื้อกรอบสำเร็จ', bought.status === 200, JSON.stringify(bought.body));
  check('ยอดเหรียญลดลงเท่าราคากรอบ', bought.body?.balance === balanceBefore - frame.price_coins,
    'ได้ ' + bought.body?.balance + ' จาก ' + balanceBefore);
  check('ซื้อแล้วใส่กรอบให้เลย', bought.body?.user?.avatar?.frameCode === frame.code, JSON.stringify(bought.body?.user?.avatar));

  const ledger = await query("select amount, reference from coin_transactions where user_id=$1 and reason='frame_purchase'", [user.id]);
  check('มีบรรทัดสมุดบัญชี frame_purchase ติดลบ',
    ledger.rowCount === 1 && Number(ledger.rows[0].amount) === -frame.price_coins, JSON.stringify(ledger.rows));
  // reference ต้องมี user_id — ถ้าเป็น frame_code เปล่าๆ คนที่สองในระบบจะได้กรอบเดิมฟรี
  // (unique index coin_transactions_reason_reference_idx เป็นของทั้งระบบ ไม่ได้แยกตาม user_id)
  check('reference ผูกกับบัญชี ไม่ใช่ frame_code เปล่าๆ',
    ledger.rows[0]?.reference === 'user:' + user.id + ':frame:' + frame.code, ledger.rows[0]?.reference);

  const twice = await api(port, 'POST', '/api/profile/frames/' + frame.code + '/purchase', undefined, token);
  check('ซื้อกรอบเดิมซ้ำถูกปฏิเสธ', twice.status === 409, JSON.stringify(twice.body));
  const balanceAfterTwice = await walletRepository.getBalance(user.id);
  check('การซื้อซ้ำที่ถูกปฏิเสธไม่หักเหรียญ', balanceAfterTwice === bought.body.balance, 'ได้ ' + balanceAfterTwice);

  // ── 4) ใส่กรอบที่ยังไม่ได้เป็นเจ้าของไม่ได้ ──────────────────────────────
  console.log('\n[4] ด่านความเป็นเจ้าของกรอบ');
  const notOwned = (await query("select code from frames where source='rank' limit 1")).rows[0].code;
  const forbidden = await api(port, 'PUT', '/api/profile/frame', { code: notOwned }, token);
  check('ใส่กรอบที่ยังไม่มี → 403', forbidden.status === 403, JSON.stringify(forbidden.body));

  const off = await api(port, 'PUT', '/api/profile/frame', { code: null }, token);
  check('ถอดกรอบออกได้ (code = null ไม่ใช่ค่าผิด)',
    off.status === 200 && off.body.user.avatar.frameCode === null, JSON.stringify(off.body?.user?.avatar));

  const back = await api(port, 'PUT', '/api/profile/frame', { code: frame.code }, token);
  check('ใส่กรอบที่เป็นเจ้าของกลับได้',
    back.status === 200 && back.body.user.avatar.frameCode === frame.code, JSON.stringify(back.body?.user?.avatar));

  // ── 5) แคตตาล็อกสาธารณะต้องไม่หลุดว่าใครเป็นเจ้าของอะไร ──────────────────
  console.log('\n[5] แคตตาล็อกกรอบ');
  // แคตตาล็อกกรอบต้องมี Bearer (MA-11 · T-1303: เปลี่ยนจากสาธารณะ — guest ทุกคนก็มี token) แต่ยังไม่บอกว่าใครเป็นเจ้าของอะไร
  // กรอบซื้อแบบเรียบ 6 ใบเดิมถูกปิด (0005 · ผู้ใช้ตัดสิน 2026-12-19) — ไม่อยู่ในแคตตาล็อกและซื้อไม่ได้
  const RETIRED = ['ring_bronze', 'ring_silver', 'ring_forest', 'glow_sunset', 'glow_ocean', 'aura_gold'];
  const coinCodes = (await api(port, 'GET', '/api/profile/options', undefined, token)).body.frames.filter((f) => f.source === 'coin').map((f) => f.code).sort();
  check('กรอบซื้อในแคตตาล็อกเหลือ 3 ใบที่มีเอฟเฟกต์', coinCodes.join() === 'aura_storm,trophy_golden_ball,trophy_silver_cup', coinCodes.join());
  const retired = await Promise.all(RETIRED.map((code) => api(port, 'POST', '/api/profile/frames/' + code + '/purchase', undefined, token)));
  check('ซื้อกรอบที่ปิดแล้วไม่ได้ (404) ทั้ง 6 ใบ', retired.every((r) => r.status === 404), retired.map((r) => r.status).join());

  const catalogAnon = await api(port, 'GET', '/api/frames');
  check('ไม่มี token → /api/frames ได้ 401 (MA-11)', catalogAnon.status === 401, JSON.stringify(catalogAnon.body));
  const catalog = await api(port, 'GET', '/api/frames', undefined, token);
  check('มี token → เรียกแคตตาล็อกได้',
    catalog.status === 200 && Array.isArray(catalog.body.frames), JSON.stringify(catalog.body));
  check('แคตตาล็อกสาธารณะไม่มีฟิลด์ owned',
    catalog.body.frames.every((f) => !('owned' in f)), JSON.stringify(catalog.body.frames[0]));
  check('แคตตาล็อกมี assetUrl ให้ client เอาไปวาดกรอบที่เป็นไฟล์รูป',
    catalog.body.frames.every((f) => 'assetUrl' in f), JSON.stringify(catalog.body.frames[0]));

  const options = await api(port, 'GET', '/api/profile/options', undefined, token);
  check('/api/profile/options บอกความเป็นเจ้าของ',
    options.body.frames.find((f) => f.code === frame.code)?.owned === true, JSON.stringify(options.body?.frames));
  check('/api/profile/options ส่งรายการ preset มาด้วย',
    Array.isArray(options.body.presets) && options.body.presets.includes('🦊'), JSON.stringify(options.body?.presets));

  const anon = await api(port, 'GET', '/api/profile/options');
  check('ไม่ล็อกอินเรียก /api/profile/options ไม่ได้', anon.status === 401, JSON.stringify(anon.body));

  // ── 6) อวาตาร์ต้องไปถึงคนอื่นในห้องจริง ─────────────────────────────────
  console.log('\n[6] playerList พาอวาตาร์ไปด้วย');
  await walletRepository.credit(user.id, 10, 'admin_adjust', 'qa-room-' + rid);
  const host = await connect(port, token);
  host.emit('createRoom', { pid: 'qa-pf-host-' + rid, mode: 'blacksheep', clueRounds: 1 });
  const created = await race(host, ['roomCreated', 'gameError']);
  check('สร้างห้องสำเร็จ', created.event === 'roomCreated', JSON.stringify(created));

  const me = created.payload?.players?.[0];
  check('playerList ส่ง avatar ของสมาชิกไปด้วย',
    me?.avatar?.ref === '🦊' && me?.avatar?.frameCode === frame.code, JSON.stringify(me));

  // ผู้ดูเป็นสมาชิกอีกคน (เดิมเป็น socket ไม่ล็อกอิน "guest" ที่ avatar = null — ไม่มีแล้วตั้งแต่ T-1304)
  const viewer = await authService.loginWithGoogle({
    googleId: 'qa-pf-viewer-' + rid, email: 'qa-pf-viewer-' + rid + '@example.test', displayName: 'QA viewer ' + rid, picture: null,
  });
  createdUserIds.push(viewer.id);
  const guest = await connect(port, signAuthToken(viewer));
  guest.emit('joinRoom', { code: created.payload.code, pid: 'qa-pf-guest-' + rid });
  const joined = await race(guest, ['roomJoined', 'gameError']);
  // ชื่อในห้องมาจาก server แล้ว (เฟส 3 · PN-12): ชื่อ = public_name ของบัญชี — nickname ที่ส่งไปถูกมองข้าม
  const hostSeenByGuest = joined.payload?.players?.find((p) => p.nickname === created.payload.nickname);
  check('ผู้เล่นอีกคนเห็นรูป+กรอบของสมาชิกในห้อง', hostSeenByGuest?.avatar?.ref === '🦊', JSON.stringify(hostSeenByGuest));
  const guestSelf = joined.payload?.players?.find((p) => p.nickname === joined.payload.nickname);
  check('ผู้เล่นอีกคนเองมีอวาตาร์ตัวอักษร (kind=letter ไม่มีกรอบ)', guestSelf?.avatar?.kind === 'letter' && guestSelf.avatar.frameCode === null, JSON.stringify(guestSelf));

  host.close();
  guest.close();
  await sleep(300);

  // ── 6b) ตารางคะแนนสาธารณะต้องไม่รั่วชื่อจริง/รูป ─────────────────────────
  // หน้านี้ guest เปิดดูได้โดยไม่ต้องล็อกอิน จึงเป็นผิวสัมผัสสาธารณะที่ข้อมูลส่วนบุคคลรั่วได้ง่ายที่สุด
  // (security.md #7) · ใส่สถิติชั่วคราวให้ fixture เพื่อให้มีแถวโผล่บนตาราง แล้วลบทิ้งท้ายหมวด
  console.log('\n[6b] ตารางคะแนนสาธารณะ');
  const seasonForBoard = (await query('select id from seasons where ended_at is null')).rows[0].id;
  await query(
    `insert into player_season_stats (user_id, season_id, games_played, games_won)
     values ($1, $2, 3, 2) on conflict (user_id, season_id) do nothing`,
    [user.id, seasonForBoard]
  );

  const anonBoard = await api(port, 'GET', '/api/leaderboard');
  const anonRow = anonBoard.body.leaderboard.find((r) => r.publicName === myName);
  check('guest เปิดตารางคะแนนได้ตามเดิม', anonBoard.status === 200 && Boolean(anonRow), JSON.stringify(anonBoard.body));
  check('ตารางสาธารณะไม่มีฟิลด์ displayName เลย',
    anonBoard.body.leaderboard.every((r) => !('displayName' in r)), JSON.stringify(anonRow));
  check('ชื่อที่โผล่คือชื่อที่ผู้ใช้ตั้งเอง ไม่ใช่ชื่อจริงจาก Google',
    anonRow.publicName === myName, anonRow.publicName);
  check('ทั้ง payload ไม่มีชื่อจริงโผล่ที่ไหนเลย',
    !JSON.stringify(anonBoard.body).includes('QA ' + rid), JSON.stringify(anonBoard.body).slice(0, 200));
  // ตอนนี้ fixture ใช้ preset อยู่ อีโมจิจึงต้องออกไปตามปกติ — สิ่งที่ปิดคือ "รูปจาก Google" อย่างเดียว
  // ไม่ใช่ปิดอวาตาร์ทั้งหมด (preset คือสิ่งที่ผู้ใช้เลือกเองเพื่อให้คนอื่นเห็นอยู่แล้ว)
  check('preset ที่ผู้ใช้เลือกเองยังส่งให้คนนอกได้ตามปกติ', anonRow.avatarRef === '🦊', JSON.stringify(anonRow));
  check('กรอบยังส่งให้คนนอกได้ตามปกติ', Boolean(anonRow.frameCode), JSON.stringify(anonRow));

  // LB-3/LB-4 (เทสต์ชุด 2026-09-10 ห้ามถอด — design.md R-6): สแกนทั้ง payload ว่าไม่มีชื่อจริง ไม่มี email
  check('ทั้ง payload ไม่มี email โผล่', !JSON.stringify(anonBoard.body).includes('@example.test'));
  check('ทั้ง payload ไม่มี URL รูป Google (ไม่มีในระบบแล้ว)', !JSON.stringify(anonBoard.body).includes('googleusercontent'));
  // LB-6: ไม่มีด่าน viewerIsMember อีก — คนล็อกอินกับคนนอกเห็น payload เดียวกันเป๊ะ
  await api(port, 'PUT', '/api/profile/avatar', { kind: 'letter' }, token);
  const anonLetter = await api(port, 'GET', '/api/leaderboard');
  const memberLetter = await api(port, 'GET', '/api/leaderboard', undefined, token);
  const rowAnon = anonLetter.body.leaderboard.find((r) => r.publicName === myName);
  const rowMember = memberLetter.body.leaderboard.find((r) => r.publicName === myName);
  check('letter: avatarKind=letter avatarRef=null สำหรับคนนอก', rowAnon.avatarKind === 'letter' && rowAnon.avatarRef === null, JSON.stringify(rowAnon));
  check('คนล็อกอินเห็นแถวเดียวกันเป๊ะ (ไม่มีข้อมูลพิเศษสำหรับสมาชิก)', JSON.stringify(rowAnon) === JSON.stringify(rowMember));
  await api(port, 'PUT', '/api/profile/avatar', { kind: 'preset', ref: '🦊' }, token);

  await query('delete from player_season_stats where user_id = $1 and season_id = $2', [user.id, seasonForBoard]);

  // ── 7) ปิดฤดูกาล ────────────────────────────────────────────────────────
  //
  // rollover() ทำงานกับ "ฤดูกาลที่เปิดอยู่" ของทั้งระบบเสมอ และจัดอันดับ *ทุก* แถวใน
  // player_season_stats ของฤดูกาลนั้น ไม่ใช่แค่แถวของเทสต์ — เวอร์ชันแรกของไฟล์นี้จึงยิงใส่
  // ฤดูกาลจริงตรงๆ แล้ว **แจกกรอบรางวัลถาวรให้บัญชีที่ไม่ใช่ fixture** (QA จับได้ 2026-09-10:
  // บัญชี qa-dio1ez ได้ champion_s ไปจริงจากการรัน npm run test:db) ถ้าบัญชีจริงเคยเล่นสักเกม
  // ในฤดูกาลนั้นก็จะได้กรอบฟรีทุกครั้งที่รันเทสต์เช่นกัน
  //
  // เทสต์จึงต้องปิดฤดูกาล "ของตัวเอง" เท่านั้น: พักฤดูกาลจริงไว้ชั่วคราว → เปิดฤดูกาลทดสอบ →
  // ใส่สถิติเฉพาะ fixture → rollover → เก็บกวาด → คืนฤดูกาลจริงกลับมาเปิด
  // (unique index one_open_season ห้ามมีสองฤดูกาลเปิดพร้อมกัน จึงต้องพักของจริงก่อน)
  console.log('\n[7] ปิดฤดูกาล + แจกกรอบตามอันดับ');
  const realSeason = (await query('select id from seasons where ended_at is null')).rows[0];

  const notDue = await seasonRepository.rollover();
  check('ฤดูกาลที่ยังไม่ครบกำหนดไม่ถูกปิด', notDue.status === 'not_due', JSON.stringify(notDue));
  check('เรียกแบบไม่ force แล้วฤดูกาลจริงยังเปิดอยู่',
    (await query('select ended_at from seasons where id=$1', [realSeason.id])).rows[0].ended_at === null);

  // ตั้งแต่บรรทัดนี้ไปฤดูกาลจริงถูกพักไว้ — cleanup() ต้องคืนมันกลับเสมอ แม้เทสต์จะล้มกลางคัน
  suspendedSeasonId = realSeason.id;
  await query('update seasons set ended_at = now() where id = $1', [realSeason.id]);
  const testSeason = (await query(
    "insert into seasons (name_th) values ('ฤดูกาลทดสอบ (qa)') returning id"
  )).rows[0];
  createdSeasonIds.push(testSeason.id);
  await query(
    `insert into player_season_stats (user_id, season_id, games_played, games_won)
     values ($1, $2, 9, 9)`,
    [user.id, testSeason.id]
  );

  // ด่านนิรภัย: ถ้ามีสถิติของใครนอกจาก fixture หลุดเข้ามาในฤดูกาลทดสอบ ให้ล้มทันที
  // ดีกว่าเดินต่อแล้วแจกกรอบถาวรให้บัญชีของคนอื่น
  const strays = await query(
    'select user_id from player_season_stats where season_id = $1 and user_id <> $2',
    [testSeason.id, user.id]
  );
  if (strays.rowCount > 0) throw new Error('ฤดูกาลทดสอบมีสถิติของบัญชีอื่นปนอยู่ — หยุดก่อนแจกกรอบ');
  check('ฤดูกาลทดสอบมีสถิติของ fixture คนเดียว', strays.rowCount === 0);

  const dry = await seasonRepository.rollover({ force: true, dryRun: true });
  check('dry-run บอกว่าจะแจกกรอบให้เฉพาะ fixture',
    dry.status === 'dry_run' && dry.awards.length > 0
      && dry.awards.every((a) => String(a.userId) === String(user.id)), JSON.stringify(dry));
  const stillOpen = await query('select ended_at from seasons where id=$1', [testSeason.id]);
  check('dry-run ไม่แตะฐานข้อมูลจริง', stillOpen.rows[0].ended_at === null, JSON.stringify(stillOpen.rows));

  const rolled = await seasonRepository.rollover({ force: true });
  check('ปิดฤดูกาลได้', rolled.status === 'rolled', JSON.stringify(rolled));
  if (rolled.opened) createdSeasonIds.push(rolled.opened.id);
  check('ฤดูกาลเดิมถูกปิด',
    (await query('select ended_at from seasons where id=$1', [testSeason.id])).rows[0].ended_at !== null);
  check('มีฤดูกาลเปิดอยู่ 1 ฤดูกาลพอดีหลังปิด',
    (await query('select count(*)::int c from seasons where ended_at is null')).rows[0].c === 1);

  const awarded = await query("select frame_code from user_frames where user_id=$1 and source='rank'", [user.id]);
  check('อันดับ 1 ได้กรอบรางวัล', awarded.rowCount >= 1, JSON.stringify(awarded.rows));
  // ไม่มีใครนอกจาก fixture ได้กรอบจากรอบนี้ — นี่คือข้อที่เวอร์ชันแรกของเทสต์ทำพลาด
  const collateral = await query(
    "select user_id, frame_code from user_frames where source='rank' and season_id = any($1::int[]) and user_id <> $2",
    [createdSeasonIds, user.id]
  );
  check('ไม่มีบัญชีอื่นได้กรอบรางวัลจากการรันเทสต์', collateral.rowCount === 0, JSON.stringify(collateral.rows));

  // เรียกซ้ำต้องไม่แจกกรอบซ้ำและไม่ปิดฤดูกาลที่เพิ่งเปิด
  const secondPass = await seasonRepository.rollover();
  check('เรียกซ้ำทันทีไม่ปิดฤดูกาลที่เพิ่งเปิด', secondPass.status === 'not_due', JSON.stringify(secondPass));
  const awardedAgain = await query("select count(*)::int c from user_frames where user_id=$1 and source='rank'", [user.id]);
  check('ไม่มีกรอบรางวัลซ้ำ', awardedAgain.rows[0].c === awarded.rowCount,
    awardedAgain.rows[0].c + ' vs ' + awarded.rowCount);

  // กรอบรางวัลที่ได้มาแล้ว ใส่ได้จริง (ด่านความเป็นเจ้าของต้องผ่านแล้ว)
  const rankFrame = awarded.rows[0].frame_code;
  const equipRank = await api(port, 'PUT', '/api/profile/frame', { code: rankFrame }, token);
  check('กรอบรางวัลที่ได้มาแล้วใส่ได้',
    equipRank.status === 200 && equipRank.body.user.avatar.frameCode === rankFrame, JSON.stringify(equipRank.body?.user?.avatar));

  server.close();
  await sleep(300);

  // ── cleanup ─────────────────────────────────────────────────────────────
  console.log('\n[cleanup] ลบข้อมูลทดสอบ');
  await cleanup();
  const leftover = await query('select count(*)::int c from users where id = any($1::bigint[])', [createdUserIds]);
  check('ลบข้อมูลทดสอบออกหมดแล้ว', leftover.rows[0].c === 0, JSON.stringify(leftover.rows));
  await closePool();

  console.log('\nรวม: ' + pass + ' ผ่าน / ' + fail + ' ไม่ผ่าน');
  process.exit(fail === 0 ? 0 : 1);
})().catch(async (e) => {
  console.error('ล้มระหว่างเทสต์:', e);
  try { await cleanup(); await closePool(); } catch { /* ไม่มีอะไรทำต่อ */ }
  process.exit(1);
});

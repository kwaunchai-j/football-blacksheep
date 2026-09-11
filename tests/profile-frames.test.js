// รูปโปรไฟล์ + กรอบ + ปิดฤดูกาล — 2026-09-10
// ครอบเส้นที่ "ไม่มีอะไรรันมันเลย" ถ้าไม่มีไฟล์นี้: การซื้อกรอบ (หักเหรียญ + เป็นเจ้าของ ในทรานแซกชันเดียว),
// ด่านความเป็นเจ้าของตอนใส่กรอบ, การเก็บรูปจาก Google, การส่งอวาตาร์ไปกับ playerList และการปิดฤดูกาล
// ต้องมี Postgres จริง (ใช้ .env ของเครื่อง)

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

function connect(port, cookie) {
  return new Promise((resolve, reject) => {
    const s = ioClient('http://127.0.0.1:' + port, {
      transports: ['websocket'], reconnection: false,
      extraHeaders: cookie ? { Cookie: cookie } : {},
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

async function api(port, method, path, body, cookie) {
  const res = await fetch('http://127.0.0.1:' + port + path, {
    method,
    headers: { 'content-type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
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

  // ── 1) ล็อกอินครั้งแรกเก็บ payload.picture ────────────────────────────────
  console.log('\n[1] รูปโปรไฟล์จาก Google');
  const user = await authService.loginWithGoogle(googleClaims({ picture: PICTURE }));
  createdUserIds.push(user.id);
  check('สมัครครั้งแรกเก็บรูปจาก Google', user.google_picture === PICTURE, 'ได้ ' + user.google_picture);
  check('avatar_kind ตั้งต้นเป็น google', user.avatar_kind === 'google', 'ได้ ' + user.avatar_kind);
  // URL ของ Google ต้องไม่ไปอยู่ใน avatar_ref ซึ่งเป็นช่องของ preset — สองความหมายนี้เคยปนกันแล้วพัง (#17)
  check('URL ของ Google ไม่ปนลงช่องของ preset', user.avatar_ref === null, 'ได้ ' + user.avatar_ref);

  // รูปเปลี่ยนฝั่ง Google → ล็อกอินรอบถัดไปต้องเก็บทับ (บัญชีเก่าที่ยังว่างได้รูปด้วยทางนี้)
  const PICTURE2 = PICTURE + '-v2';
  const again = await authService.loginWithGoogle(googleClaims({ picture: PICTURE2 }));
  check('ล็อกอินรอบถัดไปอัปเดตรูปทับ', again.google_picture === PICTURE2, 'ได้ ' + again.google_picture);

  const cookie = 'fbs_session=' + signAuthToken(user);

  // ── 2) เลือก preset แล้วรูป Google ต้องไม่เขียนทับอีก ─────────────────────
  console.log('\n[2] เลือก preset');
  const bad = await api(port, 'PUT', '/api/profile/avatar', { kind: 'preset', ref: '<script>' }, cookie);
  check('preset นอกลิสต์ถูกปฏิเสธ', bad.status === 400, JSON.stringify(bad.body));

  const picked = await api(port, 'PUT', '/api/profile/avatar', { kind: 'preset', ref: '🦊' }, cookie);
  check('เลือก preset ในลิสต์ได้', picked.status === 200 && picked.body.user.avatar.ref === '🦊', JSON.stringify(picked.body));

  const relogin = await authService.loginWithGoogle(googleClaims({ picture: PICTURE }));
  check('เลือก preset แล้ว รูป Google ไม่เขียนทับ preset ตอนล็อกอินรอบหน้า',
    relogin.avatar_ref === '🦊', 'ได้ ' + relogin.avatar_ref);
  check('แต่ google_picture ยังถูกอัปเดตอยู่เบื้องหลัง', relogin.google_picture === PICTURE,
    'ได้ ' + relogin.google_picture);

  // ด่านกันถอยหลังของ #17: สลับกลับมาที่ "รูป Google" ต้องได้ URL คืนทันที ไม่ต้องออกแล้วล็อกอินใหม่
  // เวอร์ชันแรกใช้คอลัมน์เดียวปนกัน ทำให้ตรงนี้ได้ ref เป็น null และผู้ใช้กลายเป็นตัวอักษรแรกทั้งระบบ
  const backToGoogle = await api(port, 'PUT', '/api/profile/avatar', { kind: 'google' }, cookie);
  check('สลับกลับมาที่รูป Google แล้วได้ URL คืนทันที',
    backToGoogle.status === 200 && backToGoogle.body.user.avatar.ref === PICTURE,
    JSON.stringify(backToGoogle.body?.user?.avatar));

  // แล้วสลับกลับไป preset เดิมได้อีก โดยไม่มีอะไรหายไปทั้งสองฝั่ง
  const backToPreset = await api(port, 'PUT', '/api/profile/avatar', { kind: 'preset', ref: '🐼' }, cookie);
  check('สลับกลับไป preset ได้อีกโดยรูป Google ไม่หาย',
    backToPreset.status === 200 && backToPreset.body.user.avatar.ref === '🐼',
    JSON.stringify(backToPreset.body?.user?.avatar));
  const bothKept = await query('select avatar_kind, avatar_ref, google_picture from users where id=$1', [user.id]);
  check('ฐานข้อมูลเก็บทั้ง preset และ URL ของ Google ไว้พร้อมกัน',
    bothKept.rows[0].avatar_ref === '🐼' && bothKept.rows[0].google_picture === PICTURE,
    JSON.stringify(bothKept.rows[0]));

  // กลับไปใช้ 🦊 ต่อ เพื่อให้หมวดหลังจากนี้ยังเทียบกับค่าเดิมได้
  await api(port, 'PUT', '/api/profile/avatar', { kind: 'preset', ref: '🦊' }, cookie);

  // ── 2b) ชื่อที่คนอื่นเห็น ต้องไม่ใช่ชื่อจริง และห้ามซ้ำกัน ────────────────
  console.log('\n[2b] ชื่อสาธารณะ');
  const fresh = await api(port, 'GET', '/api/auth/me', undefined, cookie);
  check('บัญชีใหม่ได้ชื่อสาธารณะอัตโนมัติ', Boolean(fresh.body.user.publicName), JSON.stringify(fresh.body.user));
  check('ชื่อสาธารณะไม่ใช่ชื่อจริงจาก Google',
    fresh.body.user.publicName !== fresh.body.user.displayName,
    fresh.body.user.publicName + ' vs ' + fresh.body.user.displayName);

  const myName = 'ผู้เล่นทดสอบ' + rid;
  const named = await api(port, 'PUT', '/api/profile/name', { name: myName }, cookie);
  check('ตั้งชื่อสาธารณะเองได้', named.status === 200 && named.body.user.publicName === myName, JSON.stringify(named.body));

  const blank = await api(port, 'PUT', '/api/profile/name', { name: '   ' }, cookie);
  check('ชื่อว่างถูกปฏิเสธ', blank.status === 400, JSON.stringify(blank.body));
  const tooLong = await api(port, 'PUT', '/api/profile/name', { name: 'ก'.repeat(21) }, cookie);
  check('ชื่อยาวเกิน 20 ตัวถูกปฏิเสธ', tooLong.status === 400, JSON.stringify(tooLong.body));
  const ctrl = await api(port, 'PUT', '/api/profile/name', { name: 'ก' + String.fromCharCode(10) + 'ข' }, cookie);
  check('ชื่อที่มีอักขระควบคุมถูกปฏิเสธ', ctrl.status === 400, JSON.stringify(ctrl.body));

  // อีกบัญชีมาชิงชื่อเดียวกัน — ต้องแพ้ ไม่ว่าจะพิมพ์ตัวใหญ่ตัวเล็กต่างกัน
  const other = await authService.loginWithGoogle({
    googleId: 'qa-pf2-' + rid, email: 'qa-pf2-' + rid + '@example.test', displayName: 'QA2 ' + rid, picture: null,
  });
  createdUserIds.push(other.id);
  const otherCookie = 'fbs_session=' + signAuthToken(other);
  const dup = await api(port, 'PUT', '/api/profile/name', { name: myName }, otherCookie);
  check('ชื่อซ้ำถูกปฏิเสธด้วย 409', dup.status === 409, JSON.stringify(dup.body));
  const dupCase = await api(port, 'PUT', '/api/profile/name', { name: myName.toUpperCase() }, otherCookie);
  check('ชื่อซ้ำแบบต่างตัวพิมพ์ก็ถูกปฏิเสธ', dupCase.status === 409, JSON.stringify(dupCase.body));
  const okName = await api(port, 'PUT', '/api/profile/name', { name: 'อีกคน' + rid }, otherCookie);
  check('ชื่อที่ไม่ซ้ำตั้งได้', okName.status === 200, JSON.stringify(okName.body));

  // ── 3) ซื้อกรอบ — หักเหรียญกับความเป็นเจ้าของต้องมาคู่กันเสมอ ─────────────
  console.log('\n[3] ซื้อกรอบด้วยเหรียญ');
  const frame = (await query("select code, price_coins from frames where source='coin' order by price_coins asc limit 1")).rows[0];

  const broke = await api(port, 'POST', '/api/profile/frames/' + frame.code + '/purchase', undefined, cookie);
  check('เหรียญไม่พอ → 402 และยังไม่ได้กรอบ', broke.status === 402, JSON.stringify(broke.body));
  const afterFail = await query('select count(*)::int c from user_frames where user_id=$1', [user.id]);
  check('ซื้อไม่สำเร็จแล้วไม่มีแถวความเป็นเจ้าของค้าง', afterFail.rows[0].c === 0, JSON.stringify(afterFail.rows));

  await walletRepository.credit(user.id, frame.price_coins, 'admin_adjust', 'qa-topup-' + rid);
  const balanceBefore = await walletRepository.getBalance(user.id);

  const bought = await api(port, 'POST', '/api/profile/frames/' + frame.code + '/purchase', undefined, cookie);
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

  const twice = await api(port, 'POST', '/api/profile/frames/' + frame.code + '/purchase', undefined, cookie);
  check('ซื้อกรอบเดิมซ้ำถูกปฏิเสธ', twice.status === 409, JSON.stringify(twice.body));
  const balanceAfterTwice = await walletRepository.getBalance(user.id);
  check('การซื้อซ้ำที่ถูกปฏิเสธไม่หักเหรียญ', balanceAfterTwice === bought.body.balance, 'ได้ ' + balanceAfterTwice);

  // ── 4) ใส่กรอบที่ยังไม่ได้เป็นเจ้าของไม่ได้ ──────────────────────────────
  console.log('\n[4] ด่านความเป็นเจ้าของกรอบ');
  const notOwned = (await query("select code from frames where source='rank' limit 1")).rows[0].code;
  const forbidden = await api(port, 'PUT', '/api/profile/frame', { code: notOwned }, cookie);
  check('ใส่กรอบที่ยังไม่มี → 403', forbidden.status === 403, JSON.stringify(forbidden.body));

  const off = await api(port, 'PUT', '/api/profile/frame', { code: null }, cookie);
  check('ถอดกรอบออกได้ (code = null ไม่ใช่ค่าผิด)',
    off.status === 200 && off.body.user.avatar.frameCode === null, JSON.stringify(off.body?.user?.avatar));

  const back = await api(port, 'PUT', '/api/profile/frame', { code: frame.code }, cookie);
  check('ใส่กรอบที่เป็นเจ้าของกลับได้',
    back.status === 200 && back.body.user.avatar.frameCode === frame.code, JSON.stringify(back.body?.user?.avatar));

  // ── 5) แคตตาล็อกสาธารณะต้องไม่หลุดว่าใครเป็นเจ้าของอะไร ──────────────────
  console.log('\n[5] แคตตาล็อกกรอบ');
  const catalog = await api(port, 'GET', '/api/frames');
  check('guest เรียกแคตตาล็อกได้ (ไม่ต้องล็อกอิน)',
    catalog.status === 200 && Array.isArray(catalog.body.frames), JSON.stringify(catalog.body));
  check('แคตตาล็อกสาธารณะไม่มีฟิลด์ owned',
    catalog.body.frames.every((f) => !('owned' in f)), JSON.stringify(catalog.body.frames[0]));
  check('แคตตาล็อกมี assetUrl ให้ client เอาไปวาดกรอบที่เป็นไฟล์รูป',
    catalog.body.frames.every((f) => 'assetUrl' in f), JSON.stringify(catalog.body.frames[0]));

  const options = await api(port, 'GET', '/api/profile/options', undefined, cookie);
  check('/api/profile/options บอกความเป็นเจ้าของ',
    options.body.frames.find((f) => f.code === frame.code)?.owned === true, JSON.stringify(options.body?.frames));
  check('/api/profile/options ส่งรายการ preset มาด้วย',
    Array.isArray(options.body.presets) && options.body.presets.includes('🦊'), JSON.stringify(options.body?.presets));

  const anon = await api(port, 'GET', '/api/profile/options');
  check('ไม่ล็อกอินเรียก /api/profile/options ไม่ได้', anon.status === 401, JSON.stringify(anon.body));

  // ── 6) อวาตาร์ต้องไปถึงคนอื่นในห้องจริง ─────────────────────────────────
  console.log('\n[6] playerList พาอวาตาร์ไปด้วย');
  await walletRepository.credit(user.id, 10, 'admin_adjust', 'qa-room-' + rid);
  const host = await connect(port, cookie);
  host.emit('createRoom', { nickname: 'เจ้าบ้าน', pid: 'qa-pf-host-' + rid, mode: 'blacksheep', clueRounds: 1 });
  const created = await race(host, ['roomCreated', 'gameError']);
  check('สร้างห้องสำเร็จ', created.event === 'roomCreated', JSON.stringify(created));

  const me = created.payload?.players?.[0];
  check('playerList ส่ง avatar ของสมาชิกไปด้วย',
    me?.avatar?.ref === '🦊' && me?.avatar?.frameCode === frame.code, JSON.stringify(me));

  const guest = await connect(port);
  guest.emit('joinRoom', { code: created.payload.code, nickname: 'แขก', pid: 'qa-pf-guest-' + rid });
  const joined = await race(guest, ['roomJoined', 'gameError']);
  const hostSeenByGuest = joined.payload?.players?.find((p) => p.nickname === 'เจ้าบ้าน');
  check('guest เห็นรูป+กรอบของสมาชิกในห้อง', hostSeenByGuest?.avatar?.ref === '🦊', JSON.stringify(hostSeenByGuest));
  const guestSelf = joined.payload?.players?.find((p) => p.nickname === 'แขก');
  check('guest เองไม่มีอวาตาร์ (ไม่มีบัญชี)', guestSelf?.avatar === null, JSON.stringify(guestSelf));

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

  // สลับไปใช้รูป Google แล้วต้องหายไปสำหรับคนนอก แต่คนที่ล็อกอินแล้วยังเห็น
  await api(port, 'PUT', '/api/profile/avatar', { kind: 'google' }, cookie);
  const anonAfterGoogle = await api(port, 'GET', '/api/leaderboard');
  check('สลับไปใช้รูป Google แล้ว คนนอกก็ยังไม่ได้ URL',
    anonAfterGoogle.body.leaderboard.find((r) => r.publicName === myName).avatarRef === null);
  const memberBoard = await api(port, 'GET', '/api/leaderboard', undefined, cookie);
  check('แต่คนที่ล็อกอินแล้วเห็นรูปได้',
    memberBoard.body.leaderboard.find((r) => r.publicName === myName).avatarRef === PICTURE,
    JSON.stringify(memberBoard.body.leaderboard.find((r) => r.publicName === myName)));
  await api(port, 'PUT', '/api/profile/avatar', { kind: 'preset', ref: '🦊' }, cookie);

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
  const equipRank = await api(port, 'PUT', '/api/profile/frame', { code: rankFrame }, cookie);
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

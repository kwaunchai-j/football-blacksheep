// ลบบัญชี (design.md §3.21 DL-1…DL-12 · WD-1…WD-4) — ฐานชั่วคราว ต้องมี CREATEDB · รันทั้ง beta และ full · ไม่ต่อเน็ต (Google/Apple ใช้คีย์ของเทสต์)
//   [1] ขอลบ: ยืนยัน · 7 วัน · token ตาย socket หลุด ออกจากคิว · ขอพร้อมกัน · ลบได้เฉพาะตัวเอง · ไม่โผล่ในตารางคะแนน
//   [2] Apple revoke: ต้องส่ง code · สำเร็จ · ล้มแล้วการลบยังเดินต่อ
//   [3] ล็อกอินระหว่างรอ + cancelToken ใช้แทน token ปกติไม่ได้ · ยกเลิกใน 7 วัน
//   [4] ครบกำหนด: ลบจริงทุกตาราง รายงานไม่เหลือตัวตน · guest ที่รวมแล้วหายด้วย
//   [5] ตัวกวาด: เฉพาะที่ครบ · บัญชีมีประวัติซื้อ · บัญชีหนึ่งล้มไม่หยุดบัญชีอื่น · ล็อกกันซ้อน
//   [5ข] ตัวกวาดเดียวกันล้างข้อความรายงานที่ครบ 90 วัน (MD-12) · สองงานล้มแยกกัน
//   [6] คำขอจากหน้าเว็บ + หน้าแอดมิน
process.env.RELEASE_MODE = process.env.RELEASE_MODE || 'full';
process.env.JWT_SECRET = 'changeme'.repeat(5); // test-only placeholder (>=32 chars)
process.env.ADMIN_KEY = 'changeme'.repeat(3);
process.env.APPLE_NONCE_SECRET = '';
process.env.REPORT_CONTEXT_RETENTION_DAYS = ''; // ค่าตั้งต้น 90 (กัน .env ของเครื่องเปลี่ยนผล)

const crypto = require('crypto');
const http = require('http');
const path = require('path');
const jwt = require('jsonwebtoken');
const { io: ioClient } = require('socket.io-client');

const ROOT = path.join(__dirname, '..');
const { createTempDb } = require('./lib/temp-db');
const { env } = require(ROOT + '/server/src/config/env');
const logger = require(ROOT + '/server/src/shared/logger');

let pass = 0;
let fail = 0;
let finished = false;
process.on('exit', (code) => {
  if (!finished && code === 0) { console.log('✗ ชุดทดสอบจบก่อนครบ'); process.exitCode = 1; }
});
const check = (name, ok, extra = '') => {
  if (ok) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' :: ' + extra : '')); }
};
const section = (t) => console.log(`\n[${t}]`);
const rid = crypto.randomBytes(4).toString('hex');
const APPLE_CODE = `changeme-code-${rid}`; // ค่าปลอม · ไม่ซ้ำ เพื่อค้นใน log ได้
const now = () => Math.floor(Date.now() / 1000);
const sha256hex = (s) => crypto.createHash('sha256').update(s, 'utf8').digest('hex');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const DAY = 24 * 60 * 60 * 1000;

// เก็บทุกบรรทัด log ไว้ตรวจว่าไม่มีชื่อ/อีเมล/token (DL-12)
const logs = [];
for (const level of ['info', 'warn', 'error']) logger[level] = (...args) => logs.push(args.map(String).join(' '));

function newKey(kid) {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  return { kid, privateKey, publicKey, jwk: { ...publicKey.export({ format: 'jwk' }), kid, alg: 'RS256', use: 'sig' } };
}
const APPLE_KEY = newKey('apple-test-kid');
const GOOGLE_KEY = newKey('google-test-kid');
const BUNDLE = 'com.example.changeme';
const SERVICES = 'com.example.changeme.web';
const CLIENT = `web-${rid}.apps.example.test`;
const signAs = (key, payload) => jwt.sign(payload, key.privateKey, { algorithm: 'RS256', keyid: key.kid });
const googleToken = (sub) => signAs(GOOGLE_KEY, { iss: 'https://accounts.google.com', aud: CLIENT, sub, email: `${sub}@example.test`, name: `ชื่อกูเกิล ${sub}`, iat: now(), exp: now() + 600 });
const appleToken = (sub, rawNonce, aud) => signAs(APPLE_KEY, { iss: 'https://appleid.apple.com', aud, sub, nonce: sha256hex(rawNonce), iat: now(), exp: now() + 600 });

let port = 0;
async function call(method, url, { token, admin, body } = {}) {
  const res = await fetch(`http://127.0.0.1:${port}${url}`, {
    method,
    headers: {
      'content-type': 'application/json',
      // คนละ IP ต่อคำขอ (trust proxy) ไม่ให้เพดานความถี่บังผล
      'x-forwarded-for': `10.${crypto.randomInt(255)}.${crypto.randomInt(255)}.${crypto.randomInt(1, 255)}`,
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(admin ? { 'x-admin-key': env.adminKey } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* ไม่ใช่ JSON */ }
  return { status: res.status, body: json, text };
}

const sockets = [];
function connect(token) {
  return new Promise((resolve) => {
    const s = ioClient(`http://127.0.0.1:${port}`, { transports: ['websocket'], reconnection: false, auth: { token } });
    s.on('connect', () => { sockets.push(s); resolve({ socket: s, error: null }); });
    s.on('connect_error', (error) => { s.close(); resolve({ socket: null, error }); });
  });
}
const next = (sock, event, ms = 4000) => new Promise((resolve) => {
  const t = setTimeout(() => { sock.off(event, h); resolve(null); }, ms);
  const h = (payload) => { clearTimeout(t); resolve(payload ?? {}); };
  sock.once(event, h);
});

async function main() {
  const db = await createTempDb('deletion');
  const { pool, query, closePool } = require(ROOT + '/server/src/db/pool');
  const createApp = require(ROOT + '/server/src/app');
  const createRealtimeServer = require(ROOT + '/server/src/realtime');
  const authService = require(ROOT + '/server/src/auth/authService');
  const guestUpgrade = require(ROOT + '/server/src/auth/guestUpgrade');
  const userRepository = require(ROOT + '/server/src/db/repositories/userRepository');
  const accountDeletion = require(ROOT + '/server/src/account/accountDeletion');
  const appleRevoke = require(ROOT + '/server/src/auth/appleRevoke');
  const appleVerify = require(ROOT + '/server/src/auth/appleVerify');
  const { googleClient } = require(ROOT + '/server/src/auth/googleVerify');
  const { signAuthToken } = require(ROOT + '/server/src/auth/tokens');
  const matchmaking = require(ROOT + '/server/src/game/matchmaking');
  const { releaseMode } = require(ROOT + '/server/src/config/features');
  console.log(`ลบบัญชี · โหมด ${releaseMode}`);

  googleClient.getFederatedSignonCertsAsync = async () => ({ certs: { [GOOGLE_KEY.kid]: GOOGLE_KEY.publicKey.export({ type: 'spki', format: 'pem' }) }, format: 'PEM' });
  appleVerify.jwksSource.fetch = async () => [APPLE_KEY.jwk];
  env.googleClientIds = [CLIENT];
  env.apple.bundleId = BUNDLE;
  env.trustProxy = 1;

  // ตัวส่งไป Apple ปลอม — จำทุกคำขอ
  const appleCalls = [];
  let appleSub = null;
  let appleTokenStatus = 200;
  const fakeRefresh = `changeme-refresh-${rid}`; // ค่าที่ "Apple ปลอม" ส่งกลับ
  appleRevoke.appleHttp.post = async (url, params) => {
    appleCalls.push({ url, params });
    if (url !== appleRevoke.TOKEN_URL) return { status: 200, body: null };
    if (appleTokenStatus !== 200) return { status: appleTokenStatus, body: { error: 'invalid_grant' } };
    return { status: 200, body: { refresh_token: fakeRefresh, id_token: jwt.sign({ sub: appleSub }, 'changeme') } };
  };
  env.apple.teamId = 'TEAMCHANGE';
  env.apple.keyId = 'KEYCHANGEM';
  env.apple.privateKey = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ type: 'pkcs8', format: 'pem' });

  const server = http.createServer(createApp());
  const realtime = createRealtimeServer(server);
  const rooms = realtime.ctx.rooms;
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  port = server.address().port;

  const names = [];
  const member = async (tag) => {
    const user = await authService.loginWithGoogle({ googleId: `del-${tag}-${rid}`, email: `del-${tag}-${rid}@example.test`, displayName: `ชื่อจริง ${tag} ${rid}` });
    names.push(`del-${tag}-${rid}`, `ชื่อจริง ${tag} ${rid}`);
    return user;
  };
  const appleMember = async (tag) => authService.loginWithApple({ appleId: `apple-${tag}-${rid}`, email: null, displayName: null });
  const secretHash = (tag) => authService.guestDeviceHash(`${tag}-${rid}`.padEnd(64, 'a'));
  const guest = async (tag) => authService.loginAsGuest(secretHash(tag));
  const row = async (id) => (await query('SELECT * FROM users WHERE id = $1', [id])).rows[0];
  const expire = (id) => query("UPDATE users SET deletion_requested_at = now() - interval '8 days', deletion_due_at = now() - interval '1 day' WHERE id = $1", [id]);
  const requestDeletion = (user, body = { confirm: true }) => call('POST', '/api/account/deletion', { token: signAuthToken(user), body });
  const loginGoogle = (user) => call('POST', '/api/auth/google', { body: { idToken: googleToken(user) } });

  try {
    // ── 1 ──
    section('1. ขอลบ');
    const A = await member('a');
    const B = await member('b');
    const tokenA = signAuthToken(A);
    const sockA = (await connect(tokenA)).socket;
    const noConfirm = await call('POST', '/api/account/deletion', { token: tokenA, body: { confirm: 'true' } });
    check('ไม่ยืนยัน (confirm ไม่ใช่ true) → 400 ไม่มีอะไรเปลี่ยน', noConfirm.status === 400 && (await row(A.id)).deletion_due_at === null);
    check('ไม่มี token → 401', (await call('POST', '/api/account/deletion', { body: { confirm: true } })).status === 401);
    const queued = next(sockA, 'queueUpdate');
    sockA.emit('joinQueue', { pid: `qa-a-${rid}` });
    await queued;
    check('fixture: A อยู่ในคิว', matchmaking.snapshot().some((q) => String(q.userId) === String(A.id)));
    const dropped = next(sockA, 'disconnect');
    const before = Date.now();
    const both = await Promise.all([
      call('POST', '/api/account/deletion', { token: tokenA, body: { confirm: true, userId: B.id } }),
      call('POST', '/api/account/deletion', { token: tokenA, body: { confirm: true } }),
    ]);
    const oks = both.filter((r) => r.status === 200);
    check('ขอพร้อมกันสองคำขอ → สำเร็จอย่างน้อยหนึ่ง ที่เหลือ 200 วันเดิม หรือ 401 เพราะ token ตายแล้ว', oks.length >= 1 && both.every((r) => r.status === 200 || r.status === 401), JSON.stringify(both.map((r) => [r.status, r.body])));
    check('วันครบกำหนดเดียวกันทุกคำตอบ', new Set(oks.map((r) => r.body.deletionDueAt)).size === 1);
    const due = new Date(oks[0].body.deletionDueAt).getTime() - before;
    check('ครบกำหนดใน 7 วัน', due > 7 * DAY - 60000 && due < 7 * DAY + 60000, String(due / DAY));
    const a1 = await row(A.id);
    check('แถวเป็นรอลบจากแอป · token_version เพิ่มครั้งเดียว', a1.deletion_source === 'app' && a1.token_version === A.token_version + 1, JSON.stringify([a1.deletion_source, a1.token_version]));
    check('ลบคนอื่นไม่ได้: userId ใน body ถูกเมิน B ไม่ถูกแตะ', (await row(B.id)).deletion_due_at === null);
    check('socket ของ A หลุดทันที', (await dropped) !== null);
    await sleep(100);
    check('A ออกจากคิวแล้ว', !matchmaking.snapshot().some((q) => String(q.userId) === String(A.id)));
    check('token เดิมใช้ REST ไม่ได้ (401)', (await call('GET', '/api/auth/me', { token: tokenA })).status === 401);
    check('token เดิมต่อ socket ไม่ได้', (await connect(tokenA)).socket === null);
    check('ขอซ้ำด้วย token ตาย → 401 · กำหนดไม่เลื่อน', (await call('POST', '/api/account/deletion', { token: tokenA, body: { confirm: true } })).status === 401 && (await row(A.id)).deletion_due_at.getTime() === a1.deletion_due_at.getTime());
    const again = await accountDeletion.requestDeletion(await userRepository.findById(A.id));
    check('เรียกตัวบริการซ้ำ → คืนวันเดิม ไม่เลื่อน', again.deletionDueAt.getTime() === a1.deletion_due_at.getTime());

    const host = await member('host');
    const inRoom = await member('inroom');
    const hostSock = (await connect(signAuthToken(host))).socket;
    const roomSock = (await connect(signAuthToken(inRoom))).socket;
    const made = next(hostSock, 'roomCreated');
    hostSock.emit('createRoom', { pid: `h-${rid}`, mode: 'blacksheep', clueRounds: 1 });
    const { code } = await made;
    const joined = next(roomSock, 'roomJoined');
    roomSock.emit('joinRoom', { code, pid: `r-${rid}` });
    await joined;
    await requestDeletion(inRoom);
    await sleep(150);
    check('คนที่อยู่ในห้องตอนขอลบ → หลุด (ที่นั่งเป็นสถานะหลุด รอ grace เอาออก)', !rooms.getRoom(code).connections.has(`r-${rid}`));

    if (releaseMode === 'full') {
      const season = (await query('SELECT id FROM seasons ORDER BY id DESC LIMIT 1')).rows[0]
        || (await query("INSERT INTO seasons (name_th) VALUES ('ทดสอบ') RETURNING id")).rows[0];
      await query('INSERT INTO player_season_stats (season_id, user_id, games_played, games_won) VALUES ($1, $2, 3, 2), ($1, $3, 3, 1)', [season.id, A.id, B.id]);
      const board = await call('GET', '/api/leaderboard');
      check('ตารางคะแนน: บัญชีรอลบไม่โผล่ (B ยังอยู่)', board.status === 200 && !board.text.includes(A.public_name) && board.text.includes(B.public_name), board.text.slice(0, 200));
    }

    // ── 2 ──
    section('2. Sign in with Apple — revoke');
    const P = await appleMember('p');
    const noCode = await requestDeletion(P);
    check('บัญชี Apple ไม่ส่ง code → 400 APPLE_REAUTH_REQUIRED ไม่มีอะไรเปลี่ยน', noCode.status === 400 && noCode.body.code === 'APPLE_REAUTH_REQUIRED' && (await row(P.id)).deletion_due_at === null, JSON.stringify(noCode.body));
    appleSub = `apple-p-${rid}`;
    const okApple = await requestDeletion(P, { confirm: true, appleAuthorizationCode: APPLE_CODE });
    check('ส่ง code → 200 · แลก token แล้วเรียก revoke ด้วย refresh token (client_id = bundle id)', okApple.status === 200 && appleCalls.length === 2 && appleCalls[1].url === appleRevoke.REVOKE_URL && appleCalls[1].params.token === fakeRefresh && appleCalls[1].params.client_id === BUNDLE, JSON.stringify([okApple.status, appleCalls.map((c) => c.url)]));
    const secret = jwt.decode(appleCalls[0].params.client_secret, { complete: true });
    check('client_secret เป็น ES256 · kid · iss = Team ID · sub = client_id · aud ของ Apple', secret.header.alg === 'ES256' && secret.header.kid === 'KEYCHANGEM' && secret.payload.iss === 'TEAMCHANGE' && secret.payload.sub === BUNDLE && secret.payload.aud === 'https://appleid.apple.com');
    check('ยังไม่นับว่าล้ม', appleRevoke.failureCount() === 0);
    const Q = await appleMember('q');
    appleTokenStatus = 400;
    const failed = await requestDeletion(Q, { confirm: true, appleAuthorizationCode: APPLE_CODE });
    check('Apple ตอบ error → การลบยังเดินต่อ 200 · นับ 1 · มี log apple_revoke_failed', failed.status === 200 && (await row(Q.id)).deletion_due_at !== null && appleRevoke.failureCount() === 1 && logs.some((l) => l.includes('apple_revoke_failed')));
    appleTokenStatus = 200;
    appleSub = 'someone-else';
    const R = await appleMember('r');
    appleCalls.length = 0;
    const other = await requestDeletion(R, { confirm: true, appleAuthorizationCode: APPLE_CODE });
    check('code ของ Apple ID อื่น → ไม่เรียก revoke · การลบยังเดินต่อ', other.status === 200 && appleCalls.length === 1 && appleRevoke.failureCount() === 2);

    // ── 3 ──
    section('3. ล็อกอินระหว่างรอ · ยกเลิก');
    const pending = await loginGoogle(`del-a-${rid}`);
    check('ล็อกอิน Google ระหว่างรอ → 403 ACCOUNT_DELETION_PENDING + deletionDueAt + cancelToken · ไม่มี token', pending.status === 403 && pending.body.code === 'ACCOUNT_DELETION_PENDING' && new Date(pending.body.deletionDueAt).getTime() === a1.deletion_due_at.getTime() && typeof pending.body.cancelToken === 'string' && pending.body.token === undefined, JSON.stringify(pending.body));
    const cancelToken = pending.body.cancelToken;
    check('cancelToken ใช้แทน token ปกติไม่ได้: REST 401', (await call('GET', '/api/auth/me', { token: cancelToken })).status === 401);
    check('cancelToken ใช้แทน token ปกติไม่ได้: ขอลบ/ดูรายการบล็อก 401', (await call('GET', '/api/blocks', { token: cancelToken })).status === 401);
    const sockCancel = await connect(cancelToken);
    check('cancelToken ต่อ socket ไม่ได้', sockCancel.socket === null && sockCancel.error?.data?.code === 'UNAUTHORIZED');
    check('token ปกติใช้ยกเลิกไม่ได้ (401)', (await call('POST', '/api/account/deletion/cancel', { body: { cancelToken: signAuthToken(B) } })).status === 401);
    check('token ปลอม → 401 · ไม่ส่ง → 400', (await call('POST', '/api/account/deletion/cancel', { body: { cancelToken: jwt.sign({ sub: String(A.id), tv: 1, aud: 'deletion-cancel' }, 'changeme') } })).status === 401
      && (await call('POST', '/api/account/deletion/cancel', { body: {} })).status === 400);
    check('token ปกติของบัญชีที่รอลบ แม้ token_version ตรง ก็ใช้ยกเลิกไม่ได้ (401)', (await call('POST', '/api/account/deletion/cancel', { body: { cancelToken: signAuthToken(await userRepository.findById(A.id)) } })).status === 401 && (await row(A.id)).deletion_due_at !== null);
    const expired = jwt.sign({ sub: String(A.id), tv: A.token_version + 1 }, env.jwtSecret, { issuer: 'football-blacksheep', audience: 'deletion-cancel', expiresIn: -10 });
    check('cancelToken หมดอายุ → 401', (await call('POST', '/api/account/deletion/cancel', { body: { cancelToken: expired } })).status === 401);

    const gG = await guest('g3');
    await requestDeletion(gG);
    const guestPending = await call('POST', '/api/auth/guest', { body: { deviceSecret: `g3-${rid}`.padEnd(64, 'a') } });
    check('guest เปิดแอประหว่างรอ → 403 ACCOUNT_DELETION_PENDING', guestPending.status === 403 && guestPending.body.code === 'ACCOUNT_DELETION_PENDING', JSON.stringify(guestPending.body));
    const guestBack = await call('POST', '/api/account/deletion/cancel', { body: { cancelToken: guestPending.body.cancelToken } });
    check('guest ยกเลิกได้ · device secret เดิมเข้าบัญชีเดิม', guestBack.status === 200 && String(guestBack.body.user.id) === String(gG.id) && String((await guest('g3')).id) === String(gG.id));

    const D = await member('disabled');
    await requestDeletion(D);
    await query('UPDATE users SET is_active = false WHERE id = $1', [D.id]);
    const disabled = await loginGoogle(`del-disabled-${rid}`);
    check('บัญชีถูกปิด + รอลบ → ACCOUNT_DISABLED (ไม่ได้ cancelToken)', disabled.status === 403 && disabled.body.code === 'ACCOUNT_DISABLED' && !disabled.body.cancelToken, JSON.stringify(disabled.body));

    const cancelled = await call('POST', '/api/account/deletion/cancel', { body: { cancelToken } });
    check('ยกเลิกใน 7 วัน → 200 { token, user, guestMerge: none }', cancelled.status === 200 && typeof cancelled.body.token === 'string' && cancelled.body.guestMerge === 'none' && String(cancelled.body.user.id) === String(A.id), JSON.stringify(cancelled.body));
    const a2 = await row(A.id);
    check('สามคอลัมน์กลับเป็น NULL', a2.deletion_due_at === null && a2.deletion_requested_at === null && a2.deletion_source === null);
    check('token ใหม่ใช้ได้', (await call('GET', '/api/auth/me', { token: cancelled.body.token })).status === 200);
    check('cancelToken ใบเดิมใช้ซ้ำไม่ได้ (401)', (await call('POST', '/api/account/deletion/cancel', { body: { cancelToken } })).status === 401);

    // ยกเลิกแล้วบัญชีกลับมาใช้ได้และ token_version เท่าเดิม — เหลือด่าน aud อย่างเดียวที่กันใบนี้
    check('หลังยกเลิกแล้ว cancelToken ใบเดิมก็ใช้แทน token ปกติไม่ได้ (REST · ขอลบ · socket)', (await call('GET', '/api/auth/me', { token: cancelToken })).status === 401
      && (await call('POST', '/api/account/deletion', { token: cancelToken, body: { confirm: true } })).status === 401
      && (await connect(cancelToken)).socket === null && (await row(A.id)).deletion_due_at === null);

    // ขอลบรอบใหม่: cancelToken ของรอบก่อน (token_version เก่า) ต้องยกเลิกรอบใหม่ไม่ได้
    const E = await member('again');
    await requestDeletion(E);
    const firstCancel = (await loginGoogle(`del-again-${rid}`)).body.cancelToken;
    await call('POST', '/api/account/deletion/cancel', { body: { cancelToken: firstCancel } });
    await requestDeletion(await userRepository.findById(E.id));
    const stale = await call('POST', '/api/account/deletion/cancel', { body: { cancelToken: firstCancel } });
    check('cancelToken ของคำขอรอบก่อน → 401 · คำขอรอบใหม่ยังค้างอยู่', stale.status === 401 && (await row(E.id)).deletion_due_at !== null, JSON.stringify([stale.status, stale.body]));

    // ขอลบแล้วเปลี่ยนใจทันที — ใช้ cancelToken จากคำตอบของการขอลบ ไม่ต้องล็อกอินใหม่
    const F = await member('atonce');
    const asked = await requestDeletion(F);
    const atOnce = asked.body.cancelToken;
    check('คำตอบของการขอลบมี cancelToken คู่กับ deletionDueAt', asked.status === 200 && typeof atOnce === 'string' && typeof asked.body.deletionDueAt === 'string', JSON.stringify(asked.body));
    const claimsAtOnce = jwt.decode(String(atOnce));
    check('cancelToken จากการขอลบ: aud และอายุ 15 นาทีเหมือนตอนล็อกอิน', claimsAtOnce?.aud === 'deletion-cancel' && claimsAtOnce.exp - claimsAtOnce.iat === 900, JSON.stringify(claimsAtOnce));
    check('ใช้แทน token ปกติไม่ได้ (REST · socket)', (await call('GET', '/api/auth/me', { token: atOnce })).status === 401 && (await connect(atOnce)).socket === null);
    const undone = await call('POST', '/api/account/deletion/cancel', { body: { cancelToken: atOnce } });
    check('ยกเลิกด้วยใบนั้นได้เลย → 200 เข้าบัญชีเดิม', undone.status === 200 && String(undone.body.user?.id) === String(F.id) && (await row(F.id)).deletion_due_at === null, JSON.stringify([undone.status, undone.body]));

    // ── 3ข ──
    section('3ข. บัญชีที่ถูกปิดขอลบในแอป (DL-13)');
    const { setAccountActive } = require(ROOT + '/server/src/auth/sessionRevocation');
    const ask = (deletionToken, extra = {}) => call('POST', '/api/account/deletion', { body: { confirm: true, deletionToken, ...extra } });
    const M = await member('banned');
    const oldBearer = signAuthToken(M);
    await setAccountActive(M.id, false);
    const banned = await loginGoogle(`del-banned-${rid}`);
    const dt = banned.body.deletionToken;
    check('ล็อกอินบัญชีที่ถูกปิด → 403 ACCOUNT_DISABLED + deletionToken · ไม่มี token/cancelToken', banned.status === 403 && banned.body.code === 'ACCOUNT_DISABLED' && typeof dt === 'string' && banned.body.token === undefined && banned.body.cancelToken === undefined, JSON.stringify(banned.body));
    const dtClaims = jwt.decode(String(dt));
    check('deletionToken: aud deletion-request · อายุ 15 นาที', dtClaims?.aud === 'deletion-request' && dtClaims.exp - dtClaims.iat === 900);
    check('requireAuth และ socket ปฏิเสธ deletionToken', (await call('GET', '/api/auth/me', { token: dt })).status === 401
      && (await call('GET', '/api/blocks', { token: dt })).status === 401 && (await connect(dt)).socket === null);
    check('ส่ง deletionToken เป็น Bearer ไม่ใช่ทางขอลบ (401)', (await call('POST', '/api/account/deletion', { token: dt, body: { confirm: true } })).status === 401);
    check('deletionToken ใช้ยกเลิกการลบไม่ได้', (await call('POST', '/api/account/deletion/cancel', { body: { cancelToken: dt } })).status === 401);
    check('ไม่ยืนยัน → 400 ไม่มีอะไรเปลี่ยน', (await call('POST', '/api/account/deletion', { body: { deletionToken: dt } })).status === 400 && (await row(M.id)).deletion_due_at === null);
    const bannedRow = await row(M.id);
    const forged = (claims, options = {}, key = env.jwtSecret) => jwt.sign({ sub: String(M.id), tv: bannedRow.token_version, ...claims }, key, { issuer: 'football-blacksheep', audience: 'deletion-request', expiresIn: 900, ...options });
    check('ลายเซ็นปลอม · หมดอายุ · token_version เก่า · audience อื่น → 401 ทุกใบ', (await ask(forged({}, {}, 'changeme'))).status === 401
      && (await ask(forged({}, { expiresIn: -10 }))).status === 401
      && (await ask(forged({ tv: bannedRow.token_version - 1 }))).status === 401
      && (await ask(forged({}, { audience: 'deletion-cancel' }))).status === 401
      && (await ask(oldBearer)).status === 401
      && (await row(M.id)).deletion_due_at === null);
    const N = await member('bystander');
    const mixed = await call('POST', '/api/account/deletion', { token: signAuthToken(N), body: { confirm: true, deletionToken: dt } });
    check('มี Bearer มาด้วย → ทางปกติของเจ้าของ Bearer เท่านั้น บัญชีใน deletionToken ไม่ถูกแตะ', mixed.status === 200 && (await row(N.id)).deletion_due_at !== null && (await row(M.id)).deletion_due_at === null);
    const startedAt = Date.now();
    const accepted = await ask(dt);
    const wait = new Date(accepted.body?.deletionDueAt).getTime() - startedAt;
    const m1 = await row(M.id);
    check('ขอลบด้วย deletionToken → 200 · รอ 7 วัน · ไม่มี cancelToken', accepted.status === 200 && wait > 7 * DAY - 60000 && wait < 7 * DAY + 60000 && accepted.body.cancelToken === undefined && m1.deletion_source === 'app' && m1.is_active === false, JSON.stringify(accepted.body));
    check('ใบเดิมใช้ซ้ำไม่ได้ (401) · กำหนดไม่เลื่อน', (await ask(dt)).status === 401 && (await row(M.id)).deletion_due_at.getTime() === m1.deletion_due_at.getTime());
    const bannedAgain = await loginGoogle(`del-banned-${rid}`);
    check('ล็อกอินระหว่างรอ → ACCOUNT_DISABLED + deletionDueAt · ไม่มี deletionToken/cancelToken', bannedAgain.status === 403 && bannedAgain.body.code === 'ACCOUNT_DISABLED' && new Date(bannedAgain.body.deletionDueAt).getTime() === m1.deletion_due_at.getTime() && bannedAgain.body.deletionToken === undefined && bannedAgain.body.cancelToken === undefined, JSON.stringify(bannedAgain.body));

    // guest ที่ถูกปิด — ก่อนหน้านี้ไม่มีทางลบเลย
    const bg = await guest('bannedguest');
    await setAccountActive(bg.id, false);
    const bgSecret = { deviceSecret: `bannedguest-${rid}`.padEnd(64, 'a') };
    const bgLogin = await call('POST', '/api/auth/guest', { body: bgSecret });
    const bgAsk = await ask(bgLogin.body.deletionToken);
    check('guest ที่ถูกปิด: ได้ deletionToken และขอลบได้', bgLogin.status === 403 && bgAsk.status === 200 && (await row(bg.id)).deletion_due_at !== null, JSON.stringify([bgLogin.body, bgAsk.body]));
    await expire(bg.id);
    await accountDeletion.purgeAccount(bg.id);
    check('ครบกำหนด → ลบจริงตามปกติ', !(await row(bg.id)));

    const appleBanned = await appleMember('banned');
    await setAccountActive(appleBanned.id, false);
    let appleDenied = null;
    try { await authService.loginWithApple({ appleId: `apple-banned-${rid}`, email: null, displayName: null }); } catch (err) { appleDenied = err; }
    check('บัญชี Apple ที่ถูกปิดได้ deletionToken เหมือนกัน', appleDenied?.code === 'ACCOUNT_DISABLED' && typeof appleDenied.details?.deletionToken === 'string');
    const needCode = await ask(appleDenied?.details?.deletionToken);
    check('บัญชี Apple ไม่ส่ง code → 400 APPLE_REAUTH_REQUIRED ไม่มีอะไรเปลี่ยน', needCode.status === 400 && needCode.body.code === 'APPLE_REAUTH_REQUIRED' && (await row(appleBanned.id)).deletion_due_at === null, JSON.stringify(needCode.body));

    const reopened = await member('reopened');
    await setAccountActive(reopened.id, false);
    const staleToken = (await loginGoogle(`del-reopened-${rid}`)).body.deletionToken;
    await setAccountActive(reopened.id, true);
    check('แอดมินเปิดบัญชีคืนแล้ว → deletionToken ใบเก่าใช้ไม่ได้', (await ask(staleToken)).status === 401 && (await row(reopened.id)).deletion_due_at === null);

    const absorbed = await member('absorbed');
    await query('UPDATE users SET is_active = false, merged_into_user_id = $2 WHERE id = $1', [absorbed.id, N.id]);
    const absorbedLogin = await loginGoogle(`del-absorbed-${rid}`);
    check('แถวที่ถูกรวมเข้าบัญชีอื่น: ไม่ได้ deletionToken และใบที่เซ็นให้ก็ใช้ไม่ได้', absorbedLogin.status === 403 && absorbedLogin.body.deletionToken === undefined
      && (await ask(jwt.sign({ sub: String(absorbed.id), tv: absorbed.token_version }, env.jwtSecret, { issuer: 'football-blacksheep', audience: 'deletion-request', expiresIn: 900 }))).status === 401
      && (await row(absorbed.id)).deletion_due_at === null, JSON.stringify(absorbedLogin.body));

    // ── 4 ──
    section('4. ครบกำหนด — ลบจริง');
    const V = await member('victim');
    const vGuest = await guest('victimguest');
    const vGuestName = vGuest.public_name;
    check('fixture: รวม guest เข้า V', Boolean(await guestUpgrade.mergeGuestIntoMember(await userRepository.findById(vGuest.id), await userRepository.findById(V.id))));
    const ids = [V.id, vGuest.id];
    const season = (await query('SELECT id FROM seasons ORDER BY id DESC LIMIT 1')).rows[0]
      || (await query("INSERT INTO seasons (name_th) VALUES ('ทดสอบ') RETURNING id")).rows[0];
    await query('INSERT INTO player_season_stats (season_id, user_id, games_played, games_won) VALUES ($1, $2, 3, 2)', [season.id, V.id]);
    await query("INSERT INTO coin_transactions (user_id, amount, reason, balance_after, reference) VALUES ($1, 5, 'signup_bonus', 15, $2)", [V.id, `qa:${rid}:coin`]);
    const frame = (await query('SELECT code FROM frames LIMIT 1')).rows[0].code;
    await query("INSERT INTO user_frames (user_id, frame_code, source) VALUES ($1, $2, 'purchase') ON CONFLICT DO NOTHING", [V.id, frame]);
    await query('INSERT INTO user_blocks (blocker_user_id, blocked_user_id) VALUES ($1, $2), ($2, $1)', [V.id, B.id]);
    const report = (reporter, reporterPid, reported, reportedPid, name) => query(
      "INSERT INTO player_reports (reporter_user_id, reporter_pid, reported_user_id, reported_pid, reported_name, room_code, context_text) VALUES ($1, $2, $3, $4, $5, 'ABCDEF', 'ข้อความในห้อง') RETURNING id",
      [reporter, reporterPid, reported, reportedPid, name]
    );
    const about = (await report(B.id, `pid-b-${rid}`, V.id, `pid-v-${rid}`, V.public_name)).rows[0].id;
    const aboutGuest = (await report(B.id, `pid-b-${rid}`, vGuest.id, `pid-vg-${rid}`, vGuestName)).rows[0].id;
    const byV = (await report(V.id, `pid-v2-${rid}`, B.id, `pid-b2-${rid}`, B.public_name)).rows[0].id;
    await query('INSERT INTO account_deletion_requests (user_id) VALUES ($1)', [V.id]);
    await requestDeletion(await userRepository.findById(V.id));
    const early = await accountDeletion.purgeAccount(V.id);
    check('ยังไม่ครบกำหนด → ไม่ลบ', early.status === 'not_due' && Boolean(await row(V.id)));
    const vLogin = await loginGoogle(`del-victim-${rid}`);
    await expire(V.id);
    const purgedBefore = logs.filter((l) => l.startsWith('account_purged')).length;
    const late = await call('POST', '/api/account/deletion/cancel', { body: { cancelToken: vLogin.body.cancelToken } });
    check('ยกเลิกหลังครบกำหนด → 410 ACCOUNT_DELETED', late.status === 410 && late.body.code === 'ACCOUNT_DELETED', JSON.stringify([late.status, late.body]));
    check('แถว users ของบัญชีและ guest ที่รวม หายหมด', (await query('SELECT count(*)::int AS n FROM users WHERE id = ANY($1::bigint[])', [ids])).rows[0].n === 0);

    // ทุกคอลัมน์ *user_id ของทุกตาราง — ตารางที่เพิ่มในอนาคตถูกตรวจด้วย
    const columns = (await query("SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public' AND column_name LIKE '%user\\_id'")).rows;
    const left = [];
    for (const { table_name: table, column_name: column } of columns) {
      const n = (await query(`SELECT count(*)::int AS n FROM ${table} WHERE ${column} = ANY($1::bigint[])`, [ids])).rows[0].n;
      if (n > 0) left.push(`${table}.${column}=${n}`);
    }
    check(`ไม่เหลือแถวที่อ้างบัญชีในคอลัมน์ user_id ใดเลย (${columns.length} คอลัมน์)`, columns.length >= 10 && left.length === 0, left.join(' '));
    const traces = [V.public_name, vGuestName, `del-victim-${rid}`, `ชื่อจริง victim ${rid}`, `pid-v-${rid}`, `pid-vg-${rid}`, `pid-v2-${rid}`];
    const tables = (await query("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'")).rows;
    const found = [];
    for (const { table_name: table } of tables) {
      const dump = (await query(`SELECT coalesce(string_agg(row_to_json(t)::text, ' '), '') AS d FROM ${table} t`)).rows[0].d;
      for (const trace of traces) if (dump.includes(`"${trace}"`) || dump.includes(`${trace}@`)) found.push(`${table}:${trace}`);
    }
    check('ไม่เหลือชื่อ อีเมล รหัส Google หรือ pid ของคนที่ลบในตารางใดเลย', found.length === 0, found.join(' '));
    const reports = (await query('SELECT * FROM player_reports WHERE id = ANY($1::int[]) ORDER BY id', [[about, aboutGuest, byV]])).rows;
    const tag = reports[0].reported_pid;
    check('รายงานยังอยู่ · ผู้ถูกรายงานเป็น deleted:<uuid> + "ผู้เล่นที่ลบบัญชีแล้ว" · ข้อความคงไว้', reports.length === 3 && /^deleted:[0-9a-f-]{36}$/.test(tag) && reports[0].reported_user_id === null && reports[0].reported_name === 'ผู้เล่นที่ลบบัญชีแล้ว' && reports[1].reported_pid === tag && reports.every((r) => r.context_text === 'ข้อความในห้อง'), JSON.stringify(reports));
    check('รายงานที่เขาเป็นผู้รายงาน: ตัดตัวตนผู้รายงาน · ผู้ถูกรายงาน (B) ไม่ถูกแตะ', reports[2].reporter_user_id === null && reports[2].reporter_pid === tag && String(reports[2].reported_user_id) === String(B.id) && reports[2].reported_name === B.public_name);
    const done = (await query("SELECT user_id, status, decided_at FROM account_deletion_requests WHERE status = 'completed'")).rows;
    check('คำขอจากเว็บของบัญชีนั้น → completed · user_id เป็น NULL', done.length === 1 && done[0].user_id === null && done[0].decided_at !== null, JSON.stringify(done));
    const purgeLog = logs.filter((l) => l.startsWith('account_purged')).slice(purgedBefore);
    check('log account_purged มีจำนวนต่อตาราง', purgeLog.length === 1 && /"users":2/.test(purgeLog[0]) && /"reports_about":2/.test(purgeLog[0]) && /"reports_made":1/.test(purgeLog[0]), purgeLog.join('|'));
    const reborn = await loginGoogle(`del-victim-${rid}`);
    check('สมัครใหม่ด้วย Google เดิม → บัญชีใหม่', reborn.status === 200 && String(reborn.body.user.id) !== String(V.id));
    const adminReports = await call('GET', '/api/reports?status=all', { admin: true });
    check('หน้ารายงานแอดมินยังโหลดได้ · รายงานของคนที่ลบไม่ผูกบัญชี', adminReports.status === 200 && adminReports.body.reports.find((r) => r.id === about).reportedUserId === null);

    const W = await member('lazy');
    await requestDeletion(W);
    await expire(W.id);
    const relogin = await loginGoogle(`del-lazy-${rid}`);
    check('ครบแล้วแต่ยังไม่ถูกกวาด → ล็อกอินลบทันทีแล้วได้บัญชีใหม่', relogin.status === 200 && String(relogin.body.user.id) !== String(W.id) && !(await row(W.id)), JSON.stringify([relogin.status, relogin.body?.user?.id]));
    const gW = await guest('lazyguest');
    await requestDeletion(gW);
    await expire(gW.id);
    const guestNew = await call('POST', '/api/auth/guest', { body: { deviceSecret: `lazyguest-${rid}`.padEnd(64, 'a') } });
    check('guest ครบกำหนด → device secret เดิมได้บัญชีใหม่', guestNew.status === 200 && String(guestNew.body.user.id) !== String(gW.id) && !(await row(gW.id)), JSON.stringify(guestNew.body));

    // ── 5 ──
    section('5. ตัวกวาด');
    await query('UPDATE users SET deletion_requested_at = NULL, deletion_due_at = NULL, deletion_source = NULL');
    const [s1, s2, s3, buyer] = [await member('s1'), await member('s2'), await member('s3'), await member('buyer')];
    for (const u of [s1, s2, s3, buyer]) await requestDeletion(u);
    for (const u of [s1, s2, buyer]) await expire(u.id);
    await query("INSERT INTO payments (user_id, package_id, coins, amount_satang, provider_charge_id, status) VALUES ($1, 'p', 1, 100, $2, 'paid')", [buyer.id, `ch-${rid}`]);
    await query(`CREATE FUNCTION qa_block_delete() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF OLD.id = ${Number(s1.id)} THEN RAISE EXCEPTION 'qa'; END IF; RETURN OLD; END $$`);
    await query('CREATE TRIGGER qa_block_delete BEFORE DELETE ON users FOR EACH ROW EXECUTE FUNCTION qa_block_delete()');
    const holder = await require(ROOT + '/server/src/db/pool').pool.connect();
    await holder.query('SELECT pg_advisory_lock(5190318)');
    const skipped = await accountDeletion.purgeDueAccounts();
    check('มีตัวกวาดอื่นถือล็อกอยู่ → ข้าม', skipped.skipped === true && Boolean(await row(s2.id)));
    await holder.query('SELECT pg_advisory_unlock(5190318)');
    holder.release();
    const swept = await accountDeletion.purgeDueAccounts();
    check('บัญชีหนึ่งลบล้มไม่หยุดบัญชีอื่น (ล้ม 1 · ลบ 1) · บัญชีที่ยังไม่ครบไม่ถูกแตะ', swept.purged === 1 && swept.failed === 1 && Boolean(await row(s1.id)) && !(await row(s2.id)) && Boolean(await row(s3.id)), JSON.stringify(swept));
    check('บัญชีมีประวัติซื้อไม่ถูกลบ', Boolean(await row(buyer.id)) && (await accountDeletion.purgeAccount(buyer.id)).status === 'blocked');
    const buyerLogin = await loginGoogle(`del-buyer-${rid}`);
    check('บัญชีมีประวัติซื้อที่ครบกำหนด → ล็อกอินยังเป็น ACCOUNT_DELETION_PENDING', buyerLogin.status === 403 && buyerLogin.body.code === 'ACCOUNT_DELETION_PENDING');
    check('ไม่มี admin key → 401', (await call('GET', '/api/admin/account-deletions')).status === 401);
    const dry = await call('POST', '/api/admin/account-deletions/run?dryRun=1', { admin: true, body: {} });
    check('dryRun นับอย่างเดียว (ครบ 1 · ติดประวัติซื้อ 1)', dry.status === 200 && dry.body.due === 1 && dry.body.blocked === 1 && Boolean(await row(s1.id)), JSON.stringify(dry.body));
    await query('DROP TRIGGER qa_block_delete ON users');
    const run = await call('POST', '/api/admin/account-deletions/run', { admin: true, body: {} });
    check('ปุ่มกวาดของแอดมินลบที่ค้าง', run.status === 200 && run.body.purged === 1 && !(await row(s1.id)), JSON.stringify(run.body));
    check('maybeSweep ไม่เกินชั่วโมงละครั้ง', (await (accountDeletion.maybeSweep(Date.now() + 2 * DAY) || Promise.resolve('skip'))) !== 'skip' && accountDeletion.maybeSweep(Date.now() + 2 * DAY + 1000) === null);

    // ── 5ข ──
    section('5ข. ข้อความรายงานครบ 90 วัน — ล้างเองโดยตัวกวาด (MD-12)');
    const retention = require(ROOT + '/server/src/db/reportRetention');
    const deletionRepository = require(ROOT + '/server/src/db/repositories/accountDeletionRepository');
    const reportAt = async (createdAt) => (await query("INSERT INTO player_reports (reported_pid, reported_name, room_code, context_text, created_at) VALUES ('qa-age', 'qa', 'AGE', 'ข้อความเก่า', $1) RETURNING id", [createdAt])).rows[0].id;
    const textOf = async (id) => (await query('SELECT context_text AS t FROM player_reports WHERE id = $1', [id])).rows[0]?.t;
    const at = new Date();
    const cutoff = at.getTime() - 90 * DAY;
    const [notYet, exact, overdue] = [await reportAt(new Date(cutoff + 1000)), await reportAt(new Date(cutoff)), await reportAt(new Date(cutoff - 1000))];
    const cleared = await retention.purgeExpiredReportText({ now: at });
    check('ก่อนครบ 90 วัน 1 วินาที → ยังอยู่ · ครบพอดีและเลยมา 1 วินาที → ล้าง (แถวไม่ถูกลบ)', cleared === 2 && (await textOf(notYet)) === 'ข้อความเก่า' && (await textOf(exact)) === null && (await textOf(overdue)) === null, JSON.stringify([cleared, await textOf(notYet), await textOf(exact), await textOf(overdue)]));
    const ago = (days) => new Date(Date.now() - days * DAY);
    const [old91, young89] = [await reportAt(ago(91)), await reportAt(ago(89))];
    const tick = await accountDeletion.maybeSweep(Date.now() + 4 * DAY);
    check('ตัวกวาดล้างข้อความ 91 วันเอง ไม่แตะ 89 วัน', tick.reportTextRows >= 1 && (await textOf(old91)) === null && (await textOf(young89)) === 'ข้อความเก่า', JSON.stringify(tick));
    check('log บอกจำนวนแถว ไม่พิมพ์ข้อความ', logs.some((l) => /^report_text_purged \d+$/.test(l)) && !logs.some((l) => l.includes('ข้อความเก่า')));

    // ส่วนลบบัญชีล้ม → ส่วนล้างข้อความยังทำ
    const realDue = deletionRepository.dueAccountIds;
    deletionRepository.dueAccountIds = async () => { throw new Error('qa-accounts-down'); };
    const whenAccountsFail = await reportAt(ago(91));
    const tickA = await accountDeletion.maybeSweep(Date.now() + 6 * DAY);
    deletionRepository.dueAccountIds = realDue;
    check('กวาดบัญชีล้ม → ข้อความยังถูกล้าง · ไม่โยน error', tickA.accounts === null && (await textOf(whenAccountsFail)) === null && logs.some((l) => l.includes('qa-accounts-down')), JSON.stringify(tickA));

    // ส่วนล้างข้อความล้ม (ค่าตั้งผิดรูป) → ไม่ล้างอะไร ส่วนลบบัญชียังทำ
    const dueUser = await member('s4');
    await requestDeletion(dueUser);
    await expire(dueUser.id);
    const whenTextFails = await reportAt(ago(400));
    process.env.REPORT_CONTEXT_RETENTION_DAYS = '9O'; // พิมพ์ผิด (ตัวโอ)
    const tickB = await accountDeletion.maybeSweep(Date.now() + 8 * DAY);
    process.env.REPORT_CONTEXT_RETENTION_DAYS = '';
    check('ค่าวันผิดรูป → ไม่ล้างข้อความ มี log · บัญชีครบกำหนดยังถูกลบ', tickB.reportTextRows === null && (await textOf(whenTextFails)) === 'ข้อความเก่า' && tickB.accounts.purged === 1 && !(await row(dueUser.id)) && logs.some((l) => l.includes('REPORT_CONTEXT_RETENTION_DAYS')), JSON.stringify(tickB));

    // ── 6 ──
    section('6. คำขอจากหน้าเว็บ · หน้าแอดมิน');
    const W1 = await member('web1');
    const web = (body) => call('POST', '/api/account/deletion/web', { body });
    const viaGoogle = (sub) => web({ provider: 'google', idToken: googleToken(sub), confirm: true });
    check('หน้าเว็บยังไม่ตั้งชื่อผู้พัฒนา/อีเมล → 503', (await viaGoogle(`del-web1-${rid}`)).status === 503);
    env.privacy.developerName = 'ผู้พัฒนาทดสอบ';
    env.privacy.contactEmail = 'contact@example.test';
    env.deletionWeb.appleServicesId = SERVICES;
    env.deletionWeb.appleRedirectUri = 'https://example.test/account/delete';
    const count = async () => (await query("SELECT count(*)::int AS n FROM account_deletion_requests WHERE status = 'pending'")).rows[0].n;
    const unknown = await viaGoogle(`nobody-${rid}`);
    const found1 = await viaGoogle(`del-web1-${rid}`);
    const found2 = await Promise.all([viaGoogle(`del-web1-${rid}`), viaGoogle(`del-web1-${rid}`)]);
    check('พบกับไม่พบบัญชีตอบเหมือนกันทุกตัวอักษร', unknown.status === 200 && unknown.text === found1.text && found2.every((r) => r.text === found1.text), JSON.stringify([unknown.body, found1.body]));
    check('คำขอซ้ำ/พร้อมกัน → ค้าง 1 ต่อบัญชี · ไม่พบบัญชีไม่สร้างแถว/บัญชี', (await count()) === 1 && (await query('SELECT count(*)::int AS n FROM users WHERE google_id = $1', [`nobody-${rid}`])).rows[0].n === 0);
    check('token ปลอม → 401 · ไม่ยืนยัน → 400 · ส่งรหัสบัญชีเองไม่ได้ → 400', (await web({ provider: 'google', idToken: 'changeme', confirm: true })).status === 401
      && (await web({ provider: 'google', idToken: googleToken(`del-web1-${rid}`) })).status === 400
      && (await web({ userId: B.id, confirm: true })).status === 400);
    const stranger = await member('stranger');
    const spoof = await web({ provider: 'google', idToken: googleToken(`del-web1-${rid}`), confirm: true, userId: Number(stranger.id) });
    check('แนบ userId ของคนอื่นมากับ token ของตัวเอง → ถูกเมิน คำขอเป็นของเจ้าของ token เท่านั้น', spoof.status === 200 && (await count()) === 1 && (await query('SELECT count(*)::int AS n FROM account_deletion_requests WHERE user_id = $1', [stranger.id])).rows[0].n === 0);
    const W2 = await appleMember('web2');
    const rawNonce = (await call('POST', '/api/auth/apple/nonce', { body: {} })).body.nonce;
    appleSub = `apple-web2-${rid}`;
    appleCalls.length = 0;
    const appleBody = { provider: 'apple', identityToken: appleToken(appleSub, rawNonce, SERVICES), rawNonce, authorizationCode: APPLE_CODE, confirm: true };
    const viaApple = await web(appleBody);
    check('Apple บนเว็บ (aud = Services ID) → สร้างคำขอ + revoke ด้วย client_id เดียวกันและ redirect_uri', viaApple.status === 200 && (await count()) === 2 && appleCalls[0]?.params.client_id === SERVICES && appleCalls[0]?.params.redirect_uri === 'https://example.test/account/delete' && appleCalls[1]?.url === appleRevoke.REVOKE_URL, JSON.stringify([viaApple.status, appleCalls.length]));
    check('nonce ใช้ซ้ำไม่ได้ (401) · token ของแอป (aud = bundle) ใช้บนเว็บไม่ได้', (await web(appleBody)).status === 401
      && (await web({ ...appleBody, identityToken: appleToken(appleSub, rawNonce, BUNDLE) })).status === 401);
    check('คำขอจากเว็บไม่ทำให้บัญชีเข้าสถานะรอลบเอง', (await row(W1.id)).deletion_due_at === null);

    const list = await call('GET', '/api/admin/account-deletions', { admin: true });
    const r1 = list.body.requests.find((r) => r.userId === Number(W1.id));
    const r2 = list.body.requests.find((r) => r.userId === Number(W2.id));
    check('รายการแอดมิน: ชื่อ ประเภท วันสมัคร วันที่ขอ ครบ 30 วัน · ตัวนับ', list.status === 200 && r1.publicName === W1.public_name && r1.accountKind === 'member' && Boolean(r1.userCreatedAt) && new Date(r1.deadlineAt) - new Date(r1.createdAt) === 30 * DAY && list.body.blocked === 1 && list.body.appleRevokeFailed >= 2, JSON.stringify(list.body).slice(0, 400));
    check('รายการรอลบจากแอปมีวันครบกำหนด', list.body.accounts.some((a) => a.userId === Number(s3.id) && a.dueAt && a.due === false));
    check('หมายเหตุเกิน 200 → 400', (await call('POST', `/api/admin/account-deletions/requests/${r2.id}/reject`, { admin: true, body: { note: 'ก'.repeat(201) } })).status === 400);
    const rejected = await call('POST', `/api/admin/account-deletions/requests/${r2.id}/reject`, { admin: true, body: { note: 'ทดสอบ' } });
    check('ปฏิเสธ → rejected บัญชียังอยู่', rejected.status === 200 && rejected.body.status === 'rejected' && Boolean(await row(W2.id)));
    check('คำขอที่ดำเนินการแล้ว → 409 · ไม่มีคำขอ → 404', (await call('POST', `/api/admin/account-deletions/requests/${r2.id}/delete`, { admin: true, body: {} })).status === 409
      && (await call('POST', '/api/admin/account-deletions/requests/999999/delete', { admin: true, body: {} })).status === 404);
    const sockW1 = (await connect(signAuthToken(W1))).socket;
    const droppedW1 = next(sockW1, 'disconnect');
    const deleted = await call('POST', `/api/admin/account-deletions/requests/${r1.id}/delete`, { admin: true, body: {} });
    check('ลบบัญชีที่ยังต่อ socket อยู่ → socket หลุดตอนลบจริง', (await droppedW1) !== null);
    check('แอดมินกดลบ → ลบทันทีไม่รอ 7 วัน · คำขอ completed', deleted.status === 200 && deleted.body.status === 'completed' && !(await row(W1.id)), JSON.stringify(deleted.body));
    const W3 = await member('web3');
    await viaGoogle(`del-web3-${rid}`);
    await requestDeletion(W3);
    const w3Pending = await loginGoogle(`del-web3-${rid}`);
    await call('POST', '/api/account/deletion/cancel', { body: { cancelToken: w3Pending.body.cancelToken } });
    check('ยกเลิกในแอป → คำขอจากเว็บของบัญชีนั้นเป็น cancelled', (await query('SELECT status FROM account_deletion_requests WHERE user_id = $1', [W3.id])).rows[0].status === 'cancelled');

    // ── 7 ──
    section('7. แอดมินกดลบพร้อมกับยกเลิก/ปฏิเสธ (#150) — บังคับจังหวะด้วยการถือล็อกแถว');
    const lockWaiters = async () => (await query("SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'")).rows[0].n;
    const queuedOnLock = async (n) => {
      for (let i = 0; i < 250; i += 1) {
        if ((await lockWaiters()) >= n) return true;
        await sleep(20);
      }
      return false;
    };
    // ถือล็อกแถว users ไว้ระหว่าง fire() ยิงคำขอ (ห้าม await คำตอบข้างใน) แล้วปล่อยตอนจบ
    const holdingUser = async (id, fire) => {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [id]);
        return await fire();
      } finally {
        await client.query('COMMIT');
        client.release();
      }
    };
    const racer = async (tag) => {
      const user = await member(tag);
      await viaGoogle(`del-${tag}-${rid}`);
      await requestDeletion(user);
      const login = await loginGoogle(`del-${tag}-${rid}`);
      const requestId = (await query('SELECT id FROM account_deletion_requests WHERE user_id = $1', [user.id])).rows[0].id;
      return { user, cancelToken: login.body.cancelToken, requestId };
    };
    const requestStatus = async (id) => (await query('SELECT status FROM account_deletion_requests WHERE id = $1', [id])).rows[0].status;
    const adminDelete = (id) => call('POST', `/api/admin/account-deletions/requests/${id}/delete`, { admin: true, body: {} });
    const cancel = (cancelToken) => call('POST', '/api/account/deletion/cancel', { body: { cancelToken } });

    const R1 = await racer('race1');
    const race1 = await holdingUser(R1.user.id, async () => {
      const cancelled = cancel(R1.cancelToken);
      const first = await queuedOnLock(1);
      const removed = adminDelete(R1.requestId);
      return { cancelled, removed, queued: first && (await queuedOnLock(2)) };
    });
    const [c1, a1r] = await Promise.all([race1.cancelled, race1.removed]);
    check('ยกเลิกได้ล็อกก่อน → ยกเลิก 200 · แอดมิน 409 · บัญชียังอยู่ · คำขอ cancelled',
      race1.queued && c1.status === 200 && a1r.status === 409 && Boolean(await row(R1.user.id)) && (await requestStatus(R1.requestId)) === 'cancelled',
      JSON.stringify([race1.queued, c1.status, a1r.status, a1r.body]));

    const R2 = await racer('race2');
    const race2 = await holdingUser(R2.user.id, async () => {
      const removed = adminDelete(R2.requestId);
      const first = await queuedOnLock(1);
      const cancelled = cancel(R2.cancelToken);
      return { cancelled, removed, queued: first && (await queuedOnLock(2)) };
    });
    const [c2, a2r] = await Promise.all([race2.cancelled, race2.removed]);
    check('แอดมินได้ล็อกก่อน → ลบ 200 · ยกเลิกได้ 410 ACCOUNT_DELETED (ไม่ตอบว่ายกเลิกสำเร็จ)',
      race2.queued && a2r.status === 200 && c2.status === 410 && c2.body.code === 'ACCOUNT_DELETED' && !(await row(R2.user.id)) && (await requestStatus(R2.requestId)) === 'completed',
      JSON.stringify([race2.queued, a2r.status, c2.status, c2.body]));

    const R3 = await racer('race3');
    const race3 = await holdingUser(R3.user.id, async () => {
      const removed = adminDelete(R3.requestId);
      const queued = await queuedOnLock(1);
      const rejectedNow = await call('POST', `/api/admin/account-deletions/requests/${R3.requestId}/reject`, { admin: true, body: { note: 'ทดสอบ' } });
      return { removed, queued, rejectedNow };
    });
    const a3r = await race3.removed;
    check('อีกแท็บกดปฏิเสธคั่นกลาง → ลบได้ 409 บัญชียังอยู่ คำขอ rejected',
      race3.queued && race3.rejectedNow.status === 200 && a3r.status === 409 && Boolean(await row(R3.user.id)) && (await requestStatus(R3.requestId)) === 'rejected',
      JSON.stringify([race3.queued, race3.rejectedNow.status, a3r.status, a3r.body]));

    // review.md #155 (จ): ปฏิเสธมาถึง "หลัง" การลบตรวจคำขอแล้ว ต้องรอจนลบจบ — ล็อกตารางรายงานเพื่อหยุดการลบไว้กลางทรานแซกชัน
    const R4 = await racer('race4');
    const reportsLock = await pool.connect();
    let race4;
    try {
      await reportsLock.query('BEGIN');
      await reportsLock.query('LOCK TABLE player_reports IN EXCLUSIVE MODE');
      const removed = adminDelete(R4.requestId);
      const first = await queuedOnLock(1);
      const rejected = call('POST', `/api/admin/account-deletions/requests/${R4.requestId}/reject`, { admin: true, body: { note: 'ทดสอบ' } });
      race4 = { removed, rejected, queued: first && (await queuedOnLock(2)) };
    } finally {
      await reportsLock.query('COMMIT');
      reportsLock.release();
    }
    const [a4r, j4r] = await Promise.all([race4.removed, race4.rejected]);
    check('ปฏิเสธระหว่างกำลังลบ → รอจนลบจบแล้วได้ 409 (ไม่ตอบว่าปฏิเสธสำเร็จทั้งที่บัญชีหาย) · คำขอ completed',
      race4.queued && a4r.status === 200 && j4r.status === 409 && !(await row(R4.user.id)) && (await requestStatus(R4.requestId)) === 'completed',
      JSON.stringify([race4.queued, a4r.status, j4r.status, j4r.body]));

    // ── DL-12 ──
    const joinedLogs = logs.join('\n');
    const leaked = [...names, W1.public_name, `apple-p-${rid}`, `apple-q-${rid}`, APPLE_CODE, fakeRefresh, `g3-${rid}`].filter((n) => joinedLogs.includes(n));
    check(`log ไม่มีอีเมล ชื่อ รหัส Apple/Google token หรือ device secret (${logs.length} บรรทัด)`, leaked.length === 0, leaked.join(' '));
  } finally {
    for (const s of sockets) s.close();
    realtime.io.close();
    server.close();
    await closePool();
    await db.drop();
  }
}

main()
  .catch((err) => { fail++; console.log('  FAIL error ที่ไม่คาด :: ' + err.stack); })
  .finally(() => {
    finished = true;
    console.log(`\nผ่าน ${pass} · ไม่ผ่าน ${fail}`);
    process.exit(fail === 0 ? 0 : 1);
  });

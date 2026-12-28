// T-1303 · T-1304 · T-1305 · T-1306 · T-1308 (plan.md เฟส 13 · test-plan.md TP-1308 ข้อ 1–12 · TP-1302 ข้อ 2)
// auth ของแอป ฝั่ง server: Bearer แทน cookie · ทุก socket ต้องมี token · Google หลาย audience · Sign in with Apple
//
// ต้องมี Postgres จริงที่รัน migration ถึง 0002_mobile_app แล้ว (users.account_kind · apple_id · NULL ได้ของ google_id/email/display_name)
// ไม่ต่อเน็ต: Google ใช้คีย์ของเทสต์ผ่านตัวดึงใบรับรองที่ถูกแทนที่ · Apple ใช้ JWKS ของเทสต์ผ่าน jwksSource — token ทุกใบสร้างจากคีย์ที่สุ่มในไฟล์นี้
// เส้นทางตรวจ "ทุกเส้น" ด้วยการวนจาก router จริง (ไม่เขียนรายชื่อเอง) เพื่อจับเส้นที่ลืมใส่ requireAuth (TP-1308 ข้อ 9)
//
// บัญชี guest: ชุดนี้ INSERT แถว guest ตรง ๆ เป็น fixture (ลบตอนจบ) · guest จากเส้นจริง POST /api/auth/guest ทดสอบใน guest-account.test.js
// เพื่อพิสูจน์ว่า (ก) ด่านอ่าน account_kind จากฐานไม่ใช่ claim (ข) โค้ดรับ google_id/email/display_name = NULL ได้ (T-1302)
process.env.RELEASE_MODE = process.env.RELEASE_MODE || 'full'; // ชุดนี้ทดสอบเส้นทางเต็ม (design.md RM-12) — ต้องตั้งก่อน require โค้ด server
process.env.JWT_SECRET = 'changeme'.repeat(5); // test-only placeholder (>=32 chars)

const crypto = require('crypto');
const http = require('http');
const { isDeepStrictEqual } = require('util');
const jwt = require('jsonwebtoken');
const { io: ioClient } = require('socket.io-client');
const ROOT = require('path').join(__dirname, '..');
const createApp = require(ROOT + '/server/src/app');
const createRealtimeServer = require(ROOT + '/server/src/realtime');
const apiRouter = require(ROOT + '/server/src/api/routes');
const { env } = require(ROOT + '/server/src/config/env');
const { query, closePool } = require(ROOT + '/server/src/db/pool');
const authService = require(ROOT + '/server/src/auth/authService');
const userRepository = require(ROOT + '/server/src/db/repositories/userRepository');
const { signAuthToken } = require(ROOT + '/server/src/auth/tokens');
const { googleClient } = require(ROOT + '/server/src/auth/googleVerify');
const appleVerify = require(ROOT + '/server/src/auth/appleVerify');

let pass = 0;
let fail = 0;
const check = (name, ok, extra = '') => {
  if (ok) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' :: ' + extra : '')); }
};
const section = (t) => console.log(`\n[${t}]`);
const rid = crypto.randomBytes(4).toString('hex');
const now = () => Math.floor(Date.now() / 1000);
const sha256hex = (s) => crypto.createHash('sha256').update(s, 'utf8').digest('hex');
const createdUserIds = [];

// ---------------------------------------------------------------------------------------------------------------------
// ตัวช่วย HTTP
// ---------------------------------------------------------------------------------------------------------------------
let port = 0;
async function call(method, path, { token, headers = {}, body, scheme = 'Bearer' } = {}) {
  const res = await fetch(`http://127.0.0.1:${port}${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `${scheme} ${token}` } : {}), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* ไม่ใช่ JSON */ }
  return { status: res.status, body: json, text, headers: res.headers };
}

// ---------------------------------------------------------------------------------------------------------------------
// คีย์ปลอมสำหรับ Apple/Google (เฉพาะเทสต์)
// ---------------------------------------------------------------------------------------------------------------------
function newKey(kid) {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  return { kid, privateKey, publicKey, jwk: { ...publicKey.export({ format: 'jwk' }), kid, alg: 'RS256', use: 'sig' } };
}
const APPLE_KEY = newKey('apple-test-kid');
const APPLE_OTHER = newKey('apple-test-kid');
const GOOGLE_KEY = newKey('google-test-kid');
const BUNDLE = 'com.example.changeme';
const CLIENT_A = `ios-${rid}.apps.example.test`;
const CLIENT_B = `android-${rid}.apps.example.test`;

function appleToken(rawNonce, overrides = {}, key = APPLE_KEY) {
  const payload = { iss: 'https://appleid.apple.com', aud: BUNDLE, sub: `apple-${rid}-1`, nonce: sha256hex(rawNonce), iat: now(), exp: now() + 600, ...overrides };
  for (const k of Object.keys(payload)) if (payload[k] === undefined) delete payload[k];
  return jwt.sign(payload, key.privateKey, { algorithm: 'RS256', keyid: APPLE_KEY.kid });
}
function googleToken(overrides = {}, key = GOOGLE_KEY) {
  const payload = { iss: 'https://accounts.google.com', aud: CLIENT_B, sub: `google-${rid}-1`, email: `g-${rid}@example.test`, name: `ชื่อจริงกูเกิล ${rid}`, picture: 'https://example.test/p.png', iat: now(), exp: now() + 600, ...overrides };
  for (const k of Object.keys(payload)) if (payload[k] === undefined) delete payload[k];
  return jwt.sign(payload, key.privateKey, { algorithm: 'RS256', keyid: GOOGLE_KEY.kid });
}

// ---------------------------------------------------------------------------------------------------------------------
// fixture บัญชี
// ---------------------------------------------------------------------------------------------------------------------
async function makeMember(tag) {
  const u = await authService.loginWithGoogle({ googleId: `qa-auth-${tag}-${rid}`, email: `qa-auth-${tag}-${rid}@example.test`, displayName: `QA auth ${tag}` });
  createdUserIds.push(u.id);
  return u;
}
async function makeGuestRow(tag) {
  const r = await query(
    "INSERT INTO users (account_kind, guest_device_hash, public_name) VALUES ('guest', $1, 'guest' || nextval('guest_name_seq')) RETURNING id",
    [`hash-${tag}-${rid}`]
  );
  createdUserIds.push(r.rows[0].id);
  return authService.resolveUserFromClaims({ sub: String(r.rows[0].id), tv: 0 });
}
const rawJwt = (claims, secret = env.jwtSecret, opts = {}) => jwt.sign(claims, secret, { issuer: 'football-blacksheep', ...opts });

// ---------------------------------------------------------------------------------------------------------------------
// socket
// ---------------------------------------------------------------------------------------------------------------------
function connectSocket(opts) {
  return new Promise((resolve) => {
    const s = ioClient(`http://127.0.0.1:${port}`, { transports: ['websocket'], reconnection: false, ...opts });
    s.on('connect', () => resolve({ socket: s, error: null }));
    s.on('connect_error', (error) => { s.close(); resolve({ socket: null, error }); });
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// วนรายการเส้นทางจริงจาก router (Express 4)
// ---------------------------------------------------------------------------------------------------------------------
const { listRoutes, fillParams } = require('./lib/list-routes'); // ใช้ร่วมกับ route-modes.test.js

// รายการยกเว้นของ design.md MA-11 (ข้อ 1–5) — ต้องตรงกับที่เขียนไว้ใน api/routes/index.js
const PUBLIC_ROUTES = new Set(['GET /ads/admob/ssv', 'GET /health', 'POST /auth/guest', 'POST /auth/google', 'POST /auth/apple', 'POST /auth/apple/nonce', 'GET /leaderboard',
  'POST /account/deletion/cancel', 'POST /account/deletion/web']); // สองเส้นนี้เชื่อ cancelToken / token ของ Google·Apple ใน body (design.md DL-7 · WD-2)
const ADMIN_PREFIXES = ['/entities', '/entity-pairs', '/quiz-questions', '/reports', '/admin', '/headsup/admin'];
const isAdminRoute = (p) => ADMIN_PREFIXES.some((a) => p === a || p.startsWith(a + '/'));

async function main() {
  // เส้น SSV ไม่มี auth ลง ad_ssv_callbacks ทุกคำขอ (T-1601) — ด่านตรวจ MA-11 ยิงโดยไม่มี query จึงได้แถวว่าง ๆ ไว้ล้างตอนจบ (ดู finally)
  const ssvBaselineId = Number((await query('SELECT COALESCE(max(id), 0) AS m FROM ad_ssv_callbacks')).rows[0].m);
  // เส้นแอดมินมีมากกว่าโควตาคีย์ผิดของ adminLimiter (60 ครั้ง/15 นาที/IP) — ให้แต่ละคำขอของด่านแอดมินมี IP ของตัวเองผ่าน X-Forwarded-For
  // จึงต้องเปิด trust proxy ก่อนสร้างแอป · คำขออื่นในไฟล์นี้ไม่ส่ง header นี้ จึงยังใช้ IP จริงของ socket
  env.trustProxy = 1;
  const server = http.createServer(createApp());
  const { io } = createRealtimeServer(server);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  port = server.address().port;

  // เปิดตัวตรวจ Google/Apple ด้วยคีย์ของเทสต์
  googleClient.getFederatedSignonCertsAsync = async () => ({ certs: { [GOOGLE_KEY.kid]: GOOGLE_KEY.publicKey.export({ type: 'spki', format: 'pem' }) }, format: 'PEM' });
  env.googleClientIds = [CLIENT_A, CLIENT_B];
  appleVerify.jwksSource.fetch = async () => [APPLE_KEY.jwk];
  env.apple.bundleId = BUNDLE;
  if (!env.adminKey) env.adminKey = 'changeme-test-admin-key-0000000';

  try {
    const A = await makeMember('a');
    const tokenA = signAuthToken(A);

    // ── 1) ทุกเส้นต้องมี Bearer ยกเว้นรายการ MA-11 (วนจาก router จริง) ───────────────────────────────
    section('1. MA-11 — ทุกเส้นของ router ต้องมี Bearer ยกเว้นรายการที่กำหนด (TP-1308 ข้อ 1 · 9)');
    const routes = listRoutes(apiRouter);
    check(`วนเจอเส้นทางจริงจาก router (${routes.length} เส้น — ต้องเกิน 25 ไม่ใช่ว่างเปล่า)`, routes.length > 25, String(routes.length));
    const have = (m, p) => routes.some((r) => r.method === m && r.path === p);
    check('เจอเส้นตัวอย่างครบ: /health · /auth/google · /auth/me · /leaderboard · /items/:code/purchase · /headsup/admin/categories',
      [['GET', '/health'], ['POST', '/auth/google'], ['GET', '/auth/me'], ['GET', '/leaderboard'], ['POST', '/items/:code/purchase'], ['GET', '/headsup/admin/categories']].every(([m, p]) => have(m, p)), JSON.stringify(routes.slice(0, 5)));
    check('รายการยกเว้น (public) ทุกข้อมีอยู่จริงใน router (กันรายการเก่าค้าง)', [...PUBLIC_ROUTES].every((s) => { const [m, p] = s.split(' '); return have(m, p); }));
    check('ไม่มีเส้นของเว็บที่ถอดแล้วค้างใน router (GET /auth/config)', !have('GET', '/auth/config'));

    const protectedRoutes = routes.filter((r) => !PUBLIC_ROUTES.has(`${r.method} ${r.path}`) && !isAdminRoute(r.path));
    const adminRoutes = routes.filter((r) => isAdminRoute(r.path));
    const publicRoutes = routes.filter((r) => PUBLIC_ROUTES.has(`${r.method} ${r.path}`));
    let leaks = [];
    for (const r of protectedRoutes) {
      const url = '/api' + fillParams(r.path);
      const noTok = await call(r.method, url, { body: r.method === 'GET' ? undefined : {} });
      const junk = await call(r.method, url, { token: 'not.a.jwt', body: r.method === 'GET' ? undefined : {} });
      const cookieOnly = await call(r.method, url, { headers: { cookie: `fbs_session=${tokenA}` }, body: r.method === 'GET' ? undefined : {} });
      if (noTok.status !== 401 || junk.status !== 401 || cookieOnly.status !== 401) leaks.push(`${r.method} ${r.path} → ${noTok.status}/${junk.status}/${cookieOnly.status}`);
    }
    check(`ทุกเส้นที่ต้องมี token (${protectedRoutes.length} เส้น): ไม่มี token · token มั่ว · cookie อย่างเดียว → 401 ทั้งสามแบบ`, leaks.length === 0, leaks.join(' | '));

    leaks = [];
    let adminProbe = 0;
    const fromOwnIp = (extra = {}) => ({ 'x-forwarded-for': `10.77.${(adminProbe >> 8) & 255}.${++adminProbe & 255}`, ...extra });
    for (const r of adminRoutes) {
      const url = '/api' + fillParams(r.path);
      const noKey = await call(r.method, url, { headers: fromOwnIp(), body: r.method === 'GET' ? undefined : {} });
      const bearerOnly = await call(r.method, url, { token: tokenA, headers: fromOwnIp(), body: r.method === 'GET' ? undefined : {} });
      const wrongKey = await call(r.method, url, { headers: fromOwnIp({ 'x-admin-key': 'wrong-key-wrong-key' }), body: r.method === 'GET' ? undefined : {} });
      if (noKey.status !== 401 || bearerOnly.status !== 401 || wrongKey.status !== 401) leaks.push(`${r.method} ${r.path} → ${noKey.status}/${bearerOnly.status}/${wrongKey.status}`);
    }
    check(`เส้นแอดมิน (${adminRoutes.length} เส้น) ใช้ ADMIN_KEY: ไม่มีคีย์ · Bearer สมาชิกอย่างเดียว · คีย์ผิด → 401 (ไม่ผสมสองระบบ)`, leaks.length === 0, leaks.join(' | '));
    const adminOk = await call('GET', '/api/entities', { headers: { 'x-admin-key': env.adminKey } });
    check('เส้นแอดมินที่มี ADMIN_KEY ถูก → ผ่าน (ไม่ต้องมี Bearer)', adminOk.status === 200, String(adminOk.status));

    const health = await call('GET', '/api/health');
    const board = await call('GET', '/api/leaderboard');
    check('GET /api/health ไม่มี token → 200', health.status === 200, String(health.status));
    check('GET /api/leaderboard ไม่มี token → 200 (LB-1 · TP-1308 ข้อ 8)', board.status === 200 && Array.isArray(board.body?.leaderboard), String(board.status));
    const gEmpty = await call('POST', '/api/auth/google', { body: {} });
    const aEmpty = await call('POST', '/api/auth/apple', { body: {} });
    check('POST /api/auth/google · /apple ไม่มี token เข้าถึงได้ (ตกที่ validation 400 ไม่ใช่ 401)', gEmpty.status === 400 && aEmpty.status === 400, `${gEmpty.status}/${aEmpty.status}`);
    // review.md #52 (M1601-b): เส้น callback SSV ของ AdMob ต้องเรียกได้โดยไม่มี token — ผู้เรียกคือ Google (MA-11 ข้อ 4 · AD-6)
    // ถ้ามีคนเพิ่ม requireAuth ให้เส้นนี้ ต้องแดงตรงนี้ (ลูปด้านบนข้ามเส้นนี้เพราะอยู่ใน PUBLIC_ROUTES) · แถวที่เส้นนี้บันทึกถูกล้างใน finally
    const ssvNoToken = await call('GET', '/api/ads/admob/ssv');
    const ssvJunkToken = await call('GET', '/api/ads/admob/ssv', { token: 'not.a.jwt' });
    check('GET /api/ads/admob/ssv ไม่มี token · token มั่ว → ไม่ถูกปฏิเสธด้วย 401 (เส้น public ของ Google · MA-11 ข้อ 4)', ssvNoToken.status !== 401 && ssvJunkToken.status !== 401, `${ssvNoToken.status}/${ssvJunkToken.status}`);
    check(`เส้น public ที่เหลือใน router มีเท่ารายการ MA-11 (${publicRoutes.length} เส้น)`, publicRoutes.length === PUBLIC_ROUTES.size, String(publicRoutes.length));

    // เส้นที่เปลี่ยนจากสาธารณะเป็นต้องมี token (TP-1308 ข้อ 10)
    const Z = await makeMember('z'); // บัญชีทิ้งขว้าง — logout เพิ่ม token_version จึงต้องไม่ใช้บัญชี A ที่ใช้ต่อทั้งไฟล์
    const tokenZ = signAuthToken(Z);
    for (const [m, p, body] of [['GET', '/api/ads/config'], ['GET', '/api/items'], ['GET', '/api/frames'], ['GET', '/api/headsup/categories'], ['POST', '/api/headsup/deck', { categories: [] }], ['POST', '/api/headsup/finish', { deckToken: 'x' }], ['POST', '/api/auth/logout']]) {
      const no = await call(m, p, { body });
      const yes = await call(m, p, { token: m === 'POST' && p === '/api/auth/logout' ? tokenZ : tokenA, body });
      check(`${m} ${p}: ไม่มี token → 401 · มี token → ไม่ใช่ 401 (${yes.status})`, no.status === 401 && yes.status !== 401, `${no.status}/${yes.status}`);
    }
    const noConfig = await call('GET', '/api/auth/config');
    const noConfig2 = await call('GET', '/api/auth/config', { token: tokenA });
    check('GET /api/auth/config → 404 ไม่ว่ามีหรือไม่มี token (ถอดแล้ว)', noConfig.status === 404 && noConfig2.status === 404, `${noConfig.status}/${noConfig2.status}`);

    // ── 2) Bearer ผิด/หมดอายุ/token_version เก่า ────────────────────────────────────────────────────
    section('2. Bearer — ผิด · หมดอายุ · token_version เก่า · บัญชีปิด (TP-1308 ข้อ 2)');
    const me = (token, extra = {}) => call('GET', '/api/auth/me', { token, ...extra });
    check('Bearer ถูกต้อง → 200', (await me(tokenA)).status === 200);
    check('scheme ตัวพิมพ์เล็ก "bearer" ก็ได้', (await me(tokenA, { scheme: 'bearer' })).status === 200);
    check('ไม่มี header → 401', (await call('GET', '/api/auth/me')).status === 401);
    check('scheme อื่น (Basic) แม้ token ถูก → 401', (await me(tokenA, { scheme: 'Basic' })).status === 401);
    check('token ในรูป cookie อย่างเดียว → 401 (เลิก cookie แล้ว)', (await call('GET', '/api/auth/me', { headers: { cookie: `fbs_session=${tokenA}` } })).status === 401);
    check('token ใน query string → 401', (await call('GET', `/api/auth/me?token=${tokenA}`)).status === 401);
    check('token เซ็นด้วย secret อื่น → 401', (await me(rawJwt({ sub: String(A.id), tv: 0 }, 'another-secret-another-secret-0000'))).status === 401);
    check('token หมดอายุ → 401', (await me(rawJwt({ sub: String(A.id), tv: 0, exp: now() - 30 }))).status === 401);
    check('token ที่ issuer ไม่ใช่ของเรา → 401', (await me(jwt.sign({ sub: String(A.id), tv: 0 }, env.jwtSecret, { issuer: 'someone-else' }))).status === 401);
    check('alg none → 401', (await me(`${Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url')}.${Buffer.from(JSON.stringify({ sub: String(A.id), tv: 0, iss: 'football-blacksheep' })).toString('base64url')}.`)).status === 401);
    check('sub ของบัญชีที่ไม่มีอยู่ → 401', (await me(rawJwt({ sub: '999999999999', tv: 0 }))).status === 401);
    check('sub ที่ไม่ใช่ตัวเลข → 401 (ไม่ทำให้ query พัง 500)', (await me(rawJwt({ sub: "1' OR '1'='1", tv: 0 }))).status === 401);
    check('tv ผิด (ไม่ตรงฐาน) → 401', (await me(rawJwt({ sub: String(A.id), tv: 99 }))).status === 401);

    const B = await makeMember('b');
    const tokenB = signAuthToken(B);
    await query('UPDATE users SET token_version = token_version + 1 WHERE id = $1', [B.id]);
    check('token_version ถูกเพิ่มหลังออก token → token เก่า 401 (token_version ยังเตะ token ได้)', (await me(tokenB)).status === 401);
    const Bnew = await authService.resolveUserFromClaims({ sub: String(B.id), tv: 1 });
    check('token ใหม่ที่ tv ตรงฐาน → 200', (await me(signAuthToken(Bnew))).status === 200);
    const C = await makeMember('c');
    const tokenC = signAuthToken(C);
    await query('UPDATE users SET is_active = false WHERE id = $1', [C.id]);
    check('บัญชีถูกปิด (is_active=false) → token ใช้ไม่ได้ 401', (await me(tokenC)).status === 401);

    // ── 3) MA-4: kind ใน token เป็นเรื่อง UI — ด่านสิทธิ์อ่านจากฐาน ──────────────────────────────────
    section('3. MA-4 — claim kind ไม่ถูกเชื่อ: ตัดสินตาม account_kind ของแถวในฐาน (TP-1308 ข้อ 3)');
    const G = await makeGuestRow('g1');
    check('fixture: แถว guest ในฐานมี account_kind=guest และ google_id/email/display_name เป็น NULL',
      G.account_kind === 'guest' && G.email === null && G.display_name === null && G.has_google === false && G.has_apple === false, JSON.stringify(G));
    const liar = rawJwt({ sub: String(G.id), tv: G.token_version, kind: 'member' }); // token โกหกว่าเป็นสมาชิก
    const liarMe = await me(liar);
    check('token อ้าง kind=member แต่แถวเป็น guest → ระบบตอบ kind=guest (ตามฐาน)', liarMe.status === 200 && liarMe.body.user.kind === 'guest', JSON.stringify(liarMe.body));
    const liar2 = await me(rawJwt({ sub: String(A.id), tv: 0, kind: 'guest' }));
    check('token อ้าง kind=guest แต่แถวเป็น member → ตอบ kind=member (ตามฐาน)', liar2.status === 200 && liar2.body.user.kind === 'member', JSON.stringify(liar2.body));
    check('token ที่ระบบออกให้ guest มี claim kind=guest · สมาชิก = member', jwt.decode(signAuthToken(G)).kind === 'guest' && jwt.decode(tokenA).kind === 'member');

    // ── 4) login: Google ────────────────────────────────────────────────────────────────────────
    section('4. POST /api/auth/google — { token, user } ไม่มี cookie · aud หลายค่า (TP-1308 ข้อ 4 · 5 · 11)');
    const g1 = await call('POST', '/api/auth/google', { body: { idToken: googleToken({ aud: CLIENT_A }) } });
    check('aud = client ID ตัวแรก → 200 { token, user }', g1.status === 200 && typeof g1.body?.token === 'string' && g1.body?.user?.id, `${g1.status} ${g1.text.slice(0, 120)}`);
    const g2 = await call('POST', '/api/auth/google', { body: { idToken: googleToken({ aud: CLIENT_B }) } });
    check('aud = client ID ตัวที่สอง → 200 (ตัวใดตัวหนึ่งก็ได้) · บัญชีเดียวกัน', g2.status === 200 && g2.body?.user?.id === g1.body?.user?.id, `${g2.status}`);
    check('ผลล็อกอินไม่มี Set-Cookie', g1.headers.get('set-cookie') === null, String(g1.headers.get('set-cookie')));
    createdUserIds.push(g1.body.user.id);
    const gUser = g1.body.user;
    const gMe = await me(g1.body.token);
    check('token ที่ได้จาก login ใช้เรียก /api/auth/me ได้', gMe.status === 200 && gMe.body.user.id === gUser.id);
    const keys = Object.keys(gMe.body.user).sort();
    check('MA-14: user = { id, kind, publicName, needsName, email, provider, coins, avatar }',
      JSON.stringify(keys) === JSON.stringify(['avatar', 'coins', 'email', 'id', 'kind', 'needsName', 'provider', 'publicName']), JSON.stringify(keys));
    // review.md #48 · TP-1308 ข้อ 11: /me = { user } ชั้นเดียว และ user เป็น "รูปเดียวกัน" กับ user ใน { token, user } ของผล login
    // (เทียบกับผลล็อกอินจริง ไม่ใช่รายการคีย์ที่เขียนซ้ำในเทสต์ — ถ้า login คืนฟิลด์เพิ่ม/ขาด หรือ /me ห่อ meta เพิ่ม ต้องแดง)
    check('MA-14 (#48): ชั้นนอกของ /me มีคีย์เดียวคือ user (Google)', JSON.stringify(Object.keys(gMe.body)) === JSON.stringify(['user']), JSON.stringify(Object.keys(gMe.body)));
    check('MA-14 (#48): user ของ /me เท่ากับ user ของผล login ทุกฟิลด์ (Google · deep-equal)', isDeepStrictEqual(gMe.body.user, g1.body.user), `${JSON.stringify(gMe.body.user)} vs ${JSON.stringify(g1.body.user)}`);
    check('บัญชี Google ใหม่: kind=member · provider=google · email ตามที่ Google ให้ · needsName=true · ชื่อ ผู้เล่น<id>',
      gUser.kind === 'member' && gUser.provider === 'google' && gUser.email === `g-${rid}@example.test` && gUser.needsName === true && /^ผู้เล่น\d+$/.test(gUser.publicName), JSON.stringify(gUser));
    check('MA-14: ไม่มี displayName ในผลล็อกอินและ /me (สแกนทั้ง payload — ไม่มีชื่อจริงจาก Google)',
      !g1.text.includes('displayName') && !gMe.text.includes('displayName') && !g1.text.includes('ชื่อจริงกูเกิล') && !gMe.text.includes('ชื่อจริงกูเกิล'), g1.text.slice(0, 200));
    check('ไม่มี google_id / token_version / รูป Google ใน payload', !/google_id|googleId|token_version|picture|googleusercontent/i.test(g1.text + gMe.text), g1.text.slice(0, 200));
    const gRow = (await query('SELECT google_id, display_name, account_kind, coin_balance FROM users WHERE id = $1', [gUser.id])).rows[0];
    check('ฐาน: google_id = sub · display_name เก็บไว้ (ไม่แสดง) · member', gRow.google_id === `google-${rid}-1` && gRow.display_name === `ชื่อจริงกูเกิล ${rid}` && gRow.account_kind === 'member', JSON.stringify(gRow));
    const bonus = (await query("SELECT count(*)::int n FROM coin_transactions WHERE user_id = $1 AND reason = 'signup_bonus'", [gUser.id])).rows[0].n;
    check('โบนัสสมัครครั้งเดียว (ล็อกอินซ้ำสองครั้งก็ไม่ได้เพิ่ม)', bonus === 1 && gRow.coin_balance === env.coins.signupBonus, `${bonus} / ${gRow.coin_balance}`);

    const gBad = [
      ['aud ผิด', googleToken({ aud: 'someone-else.apps.example.test' })],
      ['หมดอายุ', googleToken({ exp: now() - 3600, iat: now() - 7200 })],
      ['iss ผิด', googleToken({ iss: 'https://evil.example.test' })],
      ['ลายเซ็นจากคีย์อื่น', googleToken({}, newKey('x'))],
    ];
    for (const [why, tok] of gBad) {
      const r = await call('POST', '/api/auth/google', { body: { idToken: tok } });
      check(`Google: ${why} → 401 ไม่สร้างบัญชี ไม่มี token คืน`, r.status === 401 && !r.body?.token, `${r.status}`);
    }
    const gLegacy = await call('POST', '/api/auth/google', { body: { credential: googleToken() } });
    check('field เก่าของเว็บ "credential" ไม่ถูกรับแล้ว → 400', gLegacy.status === 400, String(gLegacy.status));
    const gNoEmail = await call('POST', '/api/auth/google', { body: { idToken: googleToken({ sub: `google-${rid}-noemail`, email: undefined, name: undefined }) } });
    createdUserIds.push(gNoEmail.body?.user?.id);
    check('Google ไม่ส่ง email/name → login สำเร็จ · email=null (T-1302)', gNoEmail.status === 200 && gNoEmail.body.user.email === null && gNoEmail.body.user.provider === 'google', JSON.stringify(gNoEmail.body));

    // สมัครพร้อมกันหลายคำขอ (ครั้งแรกของ sub เดียวกัน) → บัญชีเดียว ทุกคำขอสำเร็จ
    const raceTok = () => googleToken({ sub: `google-${rid}-race` });
    const raced = await Promise.all([1, 2, 3, 4].map(() => call('POST', '/api/auth/google', { body: { idToken: raceTok() } })));
    const raceIds = new Set(raced.map((r) => r.body?.user?.id));
    createdUserIds.push(...raceIds);
    check('ล็อกอินครั้งแรกพร้อมกัน 4 คำขอ (sub เดียวกัน) → บัญชีเดียว · ทุกคำขอ 200', raced.every((r) => r.status === 200) && raceIds.size === 1, JSON.stringify(raced.map((r) => r.status)));
    const raceBonus = (await query("SELECT count(*)::int n FROM coin_transactions WHERE user_id = $1 AND reason = 'signup_bonus'", [[...raceIds][0]])).rows[0].n;
    check('…และได้โบนัสสมัครครั้งเดียว', raceBonus === 1, String(raceBonus));

    // ── 5) login: Apple ─────────────────────────────────────────────────────────────────────────
    section('5. POST /api/auth/apple — JWKS · iss · aud · exp · nonce (TP-1308 ข้อ 6 · 7 · 11)');
    // nonce มาจาก server เท่านั้น ใช้ได้ครั้งเดียว (MA-8 · T-1310) — ทุกล็อกอินสำเร็จต้องขอ nonce ใหม่
    const issueNonce = async () => (await call('POST', '/api/auth/apple/nonce')).body.nonce;
    const nonceRes = await call('POST', '/api/auth/apple/nonce');
    check('6a. POST /api/auth/apple/nonce ไม่มี Bearer → 200 { nonce, expiresInSeconds: 600 } · ไม่มี Set-Cookie',
      nonceRes.status === 200 && JSON.stringify(Object.keys(nonceRes.body).sort()) === JSON.stringify(['expiresInSeconds', 'nonce']) && nonceRes.body.expiresInSeconds === 600 && nonceRes.headers.get('set-cookie') === null, `${nonceRes.status} ${nonceRes.text.slice(0, 120)}`);
    const nonceParts = nonceRes.body.nonce.split('.');
    check('6a. nonce รูป v1.<exp>.<rand>.<mac> (HMAC ไร้สถานะ · T-1312) · exp = ตอนออก + 600 วินาที · ออกสองครั้งได้ค่าต่างกัน',
      nonceParts.length === 4 && nonceParts[0] === 'v1' && Math.abs(Number(nonceParts[1]) - (now() + 600)) <= 5 && Buffer.from(nonceParts[2], 'base64url').length === 16 && Buffer.from(nonceParts[3], 'base64url').length === 32 && (await issueNonce()) !== nonceRes.body.nonce);
    const remainingOf = (r) => Number(/remaining=(\d+)/.exec(r.headers.get('ratelimit') || '')?.[1]);
    // 6e3 (T-1312): ถังของเส้น nonce แยกจาก authLimiter ของ /google · /apple — การเรียก nonce ต้องไม่กินโควตาของเส้น login
    const loginBefore = await call('POST', '/api/auth/google', { body: {} });
    const nonceBefore = await call('POST', '/api/auth/apple/nonce');
    for (let i = 0; i < 5; i++) await call('POST', '/api/auth/apple/nonce');
    const loginAfter = await call('POST', '/api/auth/google', { body: {} });
    const nonceAfter = await call('POST', '/api/auth/apple/nonce');
    check('6e3. เรียกเส้น nonce 6 ครั้งคั่นกลาง → โควตาของ /google ลดแค่ 1 (ตัวของมันเอง) ไม่ถูกเส้น nonce กิน',
      Number.isFinite(remainingOf(loginBefore)) && remainingOf(loginAfter) === remainingOf(loginBefore) - 1, `${loginBefore.headers.get('ratelimit')} -> ${loginAfter.headers.get('ratelimit')}`);
    check('6e3. ถังของเส้น nonce นับของตัวเอง (ลดต่อเนื่องจากการเรียกเส้น nonce เท่านั้น) · เพดานต่อ IP 60',
      Number.isFinite(remainingOf(nonceBefore)) && remainingOf(nonceAfter) === remainingOf(nonceBefore) - 6 && /limit=60/.test(nonceAfter.headers.get('ratelimit') || ''), `${nonceBefore.headers.get('ratelimit')} -> ${nonceAfter.headers.get('ratelimit')}`);
    const rawNonce = await issueNonce();
    const a1 = await call('POST', '/api/auth/apple', { body: { identityToken: appleToken(rawNonce, { email: `apple-${rid}@example.test` }), rawNonce, fullName: { givenName: 'สมชาย', familyName: `แอปเปิล${rid}` } } });
    check('Apple ถูกต้อง → 200 { token, user } ไม่มี Set-Cookie', a1.status === 200 && typeof a1.body?.token === 'string' && a1.headers.get('set-cookie') === null, `${a1.status} ${a1.text.slice(0, 120)}`);
    createdUserIds.push(a1.body.user.id);
    check('บัญชี Apple ใหม่: kind=member · provider=apple · email ตามที่ Apple ให้ · needsName', a1.body.user.kind === 'member' && a1.body.user.provider === 'apple' && a1.body.user.email === `apple-${rid}@example.test` && a1.body.user.needsName === true, JSON.stringify(a1.body.user));
    const aRow = (await query('SELECT apple_id, google_id, email, display_name, account_kind FROM users WHERE id = $1', [a1.body.user.id])).rows[0];
    check('ฐาน: apple_id = sub · google_id = NULL · fullName เก็บใน display_name', aRow.apple_id === `apple-${rid}-1` && aRow.google_id === null && aRow.display_name === `สมชาย แอปเปิล${rid}`, JSON.stringify(aRow));
    const aMe = await me(a1.body.token);
    check('MA-14 (#48): ชั้นนอกของ /me มีคีย์เดียวคือ user (Apple)', JSON.stringify(Object.keys(aMe.body || {})) === JSON.stringify(['user']), JSON.stringify(Object.keys(aMe.body || {})));
    check('MA-14 (#48): user ของ /me เท่ากับ user ของผล login ทุกฟิลด์ (Apple · deep-equal)', isDeepStrictEqual(aMe.body?.user, a1.body.user), `${JSON.stringify(aMe.body?.user)} vs ${JSON.stringify(a1.body.user)}`);
    check('payload ของ Apple ไม่มี displayName และไม่มี fullName ที่ส่งมา (F-2)', aMe.status === 200 && !aMe.text.includes('displayName') && !aMe.text.includes(`แอปเปิล${rid}`) && !a1.text.includes(`แอปเปิล${rid}`), aMe.text.slice(0, 200));
    const reuse = await call('POST', '/api/auth/apple', { body: { identityToken: appleToken(rawNonce, { email: undefined }), rawNonce } });
    check('6b. ใช้ nonce ซ้ำหลังล็อกอินสำเร็จแล้ว → 401 ข้อความกลาง ไม่มี token คืน', reuse.status === 401 && !reuse.body?.token && reuse.body?.error === 'เริ่มเข้าสู่ระบบใหม่อีกครั้ง', `${reuse.status} ${reuse.text.slice(0, 120)}`);
    const nonceA2 = await issueNonce();
    const a2 = await call('POST', '/api/auth/apple', { body: { identityToken: appleToken(nonceA2, { email: undefined }), rawNonce: nonceA2 } });
    check('ล็อกอินซ้ำ (Apple ไม่ส่ง email แล้ว) → บัญชีเดิม · ไม่สร้างใหม่ · email เดิมยังอยู่', a2.status === 200 && a2.body.user.id === a1.body.user.id && a2.body.user.email === `apple-${rid}@example.test`, JSON.stringify(a2.body));
    const nonceHidden = await issueNonce();
    const aHidden = await call('POST', '/api/auth/apple', { body: { identityToken: appleToken(nonceHidden, { sub: `apple-${rid}-hidden`, email: undefined }), rawNonce: nonceHidden } });
    createdUserIds.push(aHidden.body?.user?.id);
    check('Apple ซ่อนอีเมล (ไม่มี email) → สร้างได้ · email=null · provider=apple (MA-14: จอแสดง "เข้าสู่ระบบด้วย Apple")', aHidden.status === 200 && aHidden.body.user.email === null && aHidden.body.user.provider === 'apple', JSON.stringify(aHidden.body));

    const rawNonceBad = await issueNonce(); // nonce ที่ออกจริง — token ที่ไม่ผ่านต้องไม่ทำให้มันหมดไป (6c)
    const appleBad = [
      ['iss ผิด', appleToken(rawNonceBad, { iss: 'https://evil.example.test', sub: `apple-${rid}-b1` }), rawNonceBad],
      ['aud ≠ APPLE_BUNDLE_ID', appleToken(rawNonceBad, { aud: 'com.example.other', sub: `apple-${rid}-b2` }), rawNonceBad],
      ['หมดอายุ', appleToken(rawNonceBad, { exp: now() - 60, sub: `apple-${rid}-b3` }), rawNonceBad],
      ['nonce ≠ sha256(rawNonce)', appleToken(rawNonceBad, { nonce: sha256hex('x'), sub: `apple-${rid}-b4` }), rawNonceBad],
      ['rawNonce ไม่ตรง', appleToken(rawNonceBad, { sub: `apple-${rid}-b5` }), 'different-raw-nonce'],
      ['ลายเซ็นจากคีย์อื่น', appleToken(rawNonceBad, { sub: `apple-${rid}-b6` }, APPLE_OTHER), rawNonceBad],
    ];
    for (const [why, tok, nonce] of appleBad) {
      const r = await call('POST', '/api/auth/apple', { body: { identityToken: tok, rawNonce: nonce } });
      check(`Apple: ${why} → 401 ไม่สร้างบัญชี ไม่มี token คืน`, r.status === 401 && !r.body?.token, `${r.status}`);
    }
    const stray = (await query("SELECT count(*)::int n FROM users WHERE apple_id LIKE $1", [`apple-${rid}-b%`])).rows[0].n;
    check('ไม่มีบัญชีหลุดเข้าฐานจาก token ที่ถูกปฏิเสธ', stray === 0, String(stray));
    const aMissing = await call('POST', '/api/auth/apple', { body: { identityToken: appleToken(rawNonceBad) } });
    check('ไม่ส่ง rawNonce → 400', aMissing.status === 400, String(aMissing.status));
    const afterBad = await call('POST', '/api/auth/apple', { body: { identityToken: appleToken(rawNonceBad, { sub: `apple-${rid}-retry` }), rawNonce: rawNonceBad } });
    createdUserIds.push(afterBad.body?.user?.id);
    check('6c. JWT ไม่ผ่านไม่ใช้ nonce ทิ้ง: หลัง token เสียทั้งหมดข้างบน nonce เดิมยังล็อกอินสำเร็จได้ภายใน TTL', afterBad.status === 200 && typeof afterBad.body?.token === 'string', `${afterBad.status} ${afterBad.text.slice(0, 120)}`);

    // 6b: nonce ที่ server ไม่เคยออก (รวมกรณี server รีสตาร์ต = ที่เก็บว่าง · 6e) — token ถูกทุกข้อแต่ nonce ไม่รู้จัก → 401
    const neverIssued = `never-issued-${rid}`;
    const aUnknown = await call('POST', '/api/auth/apple', { body: { identityToken: appleToken(neverIssued, { sub: `apple-${rid}-unk` }), rawNonce: neverIssued } });
    check('6b/6e. nonce ที่ server ไม่เคยออก (หรือหายเพราะรีสตาร์ต) + token ถูกทุกข้อ → 401 ข้อความกลาง ไม่สร้างบัญชี',
      aUnknown.status === 401 && !aUnknown.body?.token && aUnknown.body?.error === 'เริ่มเข้าสู่ระบบใหม่อีกครั้ง' && (await query('SELECT count(*)::int n FROM users WHERE apple_id = $1', [`apple-${rid}-unk`])).rows[0].n === 0, `${aUnknown.status} ${aUnknown.text.slice(0, 120)}`);

    // 6b (T-1312): ปฏิเสธก่อนตรวจ JWT — mac ผิด · exp ที่ mac ไม่ครอบ · รูปผิด → 401 ข้อความกลาง · ไม่สร้างบัญชี · ไม่ทำให้ nonce จริงหมด
    const tamperBase = await issueNonce();
    const tp = tamperBase.split('.');
    const flippedMac = (tp[3][0] === 'A' ? 'B' : 'A') + tp[3].slice(1); // แก้ตัวแรก (เปลี่ยนไบต์จริงแน่นอน) — ตัวท้ายมี 2 บิตที่ไม่ใช้ (#57)
    const tampered = [
      ['mac ผิด (แก้ 1 ตัวอักษร)', `v1.${tp[1]}.${tp[2]}.${flippedMac}`],
      ['แก้ exp ให้ยาวขึ้น (mac ไม่ครอบ exp ใหม่)', `v1.${Number(tp[1]) + 100}.${tp[2]}.${tp[3]}`],
      ['เวอร์ชันไม่ใช่ v1', tamperBase.replace(/^v1/, 'v2')],
      ['ขาดส่วน', `v1.${tp[1]}.${tp[2]}`],
    ];
    for (const [why, bad] of tampered) {
      const r = await call('POST', '/api/auth/apple', { body: { identityToken: appleToken(bad, { sub: `apple-${rid}-tamper` }), rawNonce: bad } });
      check(`6b. nonce ${why} + token ถูกทุกข้อ → 401 ข้อความกลาง ไม่มี token คืน`, r.status === 401 && !r.body?.token && r.body?.error === 'เริ่มเข้าสู่ระบบใหม่อีกครั้ง', `${r.status} ${r.text.slice(0, 100)}`);
    }
    check('6b. …ไม่สร้างบัญชี', (await query('SELECT count(*)::int n FROM users WHERE apple_id = $1', [`apple-${rid}-tamper`])).rows[0].n === 0);
    const afterTamper = await call('POST', '/api/auth/apple', { body: { identityToken: appleToken(tamperBase, { sub: `apple-${rid}-tamper-ok` }), rawNonce: tamperBase } });
    createdUserIds.push(afterTamper.body?.user?.id);
    check('6c. nonce จริงใบเดิมยังใช้ได้หลังถูกปลอมแปลงข้างบน (การปฏิเสธไม่บันทึก/ไม่เผา nonce)', afterTamper.status === 200, `${afterTamper.status} ${afterTamper.text.slice(0, 100)}`);

    // 6d: 20 คำขอพร้อมกันด้วย nonce เดียวและ token ถูกทั้งหมด → สำเร็จ 1 ที่เหลือ 401 (ตรวจ-และ-ใส่ใน tick เดียว)
    const raceNonce = await issueNonce();
    const raceApple = await Promise.all(Array.from({ length: 20 }, (_, i) => i + 1).map((n) => call('POST', '/api/auth/apple', { body: { identityToken: appleToken(raceNonce, { sub: `apple-${rid}-nrace${n}` }), rawNonce: raceNonce } })));
    for (const r of raceApple) createdUserIds.push(r.body?.user?.id);
    check('6d. 20 คำขอพร้อมกันด้วย nonce เดียว (token ถูกทั้งหมด) → 200 หนึ่ง · 401 ที่เหลือ 19', raceApple.filter((r) => r.status === 200).length === 1 && raceApple.filter((r) => r.status === 401).length === 19, JSON.stringify(raceApple.map((r) => r.status)));
    const raceRows = (await query('SELECT count(*)::int n FROM users WHERE apple_id LIKE $1', [`apple-${rid}-nrace%`])).rows[0].n;
    check('6d. …และสร้างบัญชีแค่หนึ่ง', raceRows === 1, String(raceRows));

    // MA-9: อีเมลเดียวกัน = สองบัญชี
    section('6. MA-9 — Google กับ Apple อีเมลเดียวกัน = สองบัญชีแยกกัน (TP-1308 ข้อ 7)');
    const sameEmail = `same-${rid}@example.test`;
    const gs = await call('POST', '/api/auth/google', { body: { idToken: googleToken({ sub: `google-${rid}-same`, email: sameEmail }) } });
    const nonceSame = await issueNonce();
    const as = await call('POST', '/api/auth/apple', { body: { identityToken: appleToken(nonceSame, { sub: `apple-${rid}-same`, email: sameEmail }), rawNonce: nonceSame } });
    createdUserIds.push(gs.body?.user?.id, as.body?.user?.id);
    check('ทั้งสองล็อกอินสำเร็จ · id ต่างกัน · provider ต่างกัน', gs.status === 200 && as.status === 200 && gs.body.user.id !== as.body.user.id && gs.body.user.provider === 'google' && as.body.user.provider === 'apple', JSON.stringify([gs.status, as.status]));
    const sameRows = (await query('SELECT id, google_id, apple_id FROM users WHERE email = $1 ORDER BY id', [sameEmail])).rows;
    check('ฐาน: สองแถวอีเมลเดียวกัน (แถวหนึ่งมีแต่ google_id อีกแถวมีแต่ apple_id) — ไม่จับคู่ด้วยอีเมล', sameRows.length === 2 && sameRows.filter((r) => r.google_id && !r.apple_id).length === 1 && sameRows.filter((r) => r.apple_id && !r.google_id).length === 1, JSON.stringify(sameRows));
    check('token ของบัญชีหนึ่งเข้าบัญชีอีกอันไม่ได้ (/me คืนของตัวเอง)', (await me(gs.body.token)).body.user.id === gs.body.user.id && (await me(as.body.token)).body.user.id === as.body.user.id);

    // ── 7) logout ───────────────────────────────────────────────────────────────────────────────
    section('7. POST /api/auth/logout — ต้องมี token · เพิ่ม token_version (MA-11)');
    const L = await makeMember('l');
    const tokenL1 = signAuthToken(L);
    const tokenL2 = signAuthToken(L); // อีกเครื่องหนึ่งของบัญชีเดียวกัน
    check('logout ไม่มี token → 401', (await call('POST', '/api/auth/logout')).status === 401);
    const lo = await call('POST', '/api/auth/logout', { token: tokenL1 });
    check('logout ด้วย token ของตัวเอง → 204', lo.status === 204, String(lo.status));
    check('หลัง logout token เดิมใช้ไม่ได้ → 401', (await me(tokenL1)).status === 401);
    check('token ของอีกเครื่อง (tv เดียวกัน) ก็ตายด้วย (ออกจากระบบทุกเครื่อง)', (await me(tokenL2)).status === 401);
    const tvAfter = (await query('SELECT token_version FROM users WHERE id = $1', [L.id])).rows[0].token_version;
    check('token_version ในฐานเพิ่มขึ้น 1', tvAfter === L.token_version + 1, `${L.token_version} → ${tvAfter}`);
    check('บัญชีอื่นไม่ถูกกระทบ', (await me(tokenA)).status === 200);

    // ── 8) T-1302 — โค้ดรับ NULL ได้ ───────────────────────────────────────────────────────────────
    section('8. T-1302 — บัญชีที่ google_id/email/display_name เป็น NULL ใช้เส้นทางเดิมได้ไม่พัง (TP-1302 ข้อ 2)');
    const tokenG = signAuthToken(G);
    const gme = await me(tokenG);
    check('/api/auth/me: kind=guest · email=null · provider=null · needsName=false (guest ตั้งชื่อเองไม่ได้)', gme.status === 200 && gme.body.user.kind === 'guest' && gme.body.user.email === null && gme.body.user.provider === null && gme.body.user.needsName === false, JSON.stringify(gme.body));
    // guest: เทียบกับ toPublicUser ของแถวจริง · ผลจากเส้น login ของ guest เทียบใน guest-account.test.js หัวข้อ 2
    check('MA-14 (#48): ชั้นนอกของ /me มีคีย์เดียวคือ user (guest) · user = toPublicUser ของแถวในฐาน', JSON.stringify(Object.keys(gme.body)) === JSON.stringify(['user']) && isDeepStrictEqual(gme.body.user, authService.toPublicUser(await userRepository.findById(G.id))), JSON.stringify(gme.body));
    check('ชื่อ guest = guest<เลข> (public_name)', /^guest\d+$/.test(gme.body.user.publicName), gme.body.user.publicName);
    for (const p of ['/api/wallet', '/api/wallet/history', '/api/items', '/api/frames', '/api/headsup/categories', '/api/profile/options', '/api/ads/config']) {
      const r = await call('GET', p, { token: tokenG });
      check(`GET ${p} ด้วยบัญชีที่ identity เป็น NULL → 200 (ไม่ 500)`, r.status === 200, `${r.status} ${r.text.slice(0, 100)}`);
    }
    const lb = await call('GET', '/api/leaderboard');
    check('/api/leaderboard ยังตอบได้เมื่อมีแถวที่ identity เป็น NULL ในฐาน', lb.status === 200);
    const coinReasons = require(ROOT + '/server/src/shared/coinReasons');
    check('coinReasons มี label ครบ 4 ค่าใหม่ (iap_purchase · iap_refund · merge_in · merge_out)', ['iap_purchase', 'iap_refund', 'merge_in', 'merge_out'].every((k) => typeof coinReasons.COIN_REASON_LABELS[k] === 'string' && coinReasons.COIN_REASON_LABELS[k].length > 0));

    // ── 9) socket ───────────────────────────────────────────────────────────────────────────────
    section('9. Socket.io — ทุก socket ต้องมี token ใน handshake.auth.token (MA-6 · TP-1308 ข้อ 1)');
    const rejected = async (why, opts) => {
      const { socket, error } = await connectSocket(opts);
      if (socket) socket.close();
      check(`ปฏิเสธ handshake: ${why}`, !socket && error && error.message === 'unauthorized' && error.data?.code === 'UNAUTHORIZED', error ? `${error.message}` : 'เชื่อมต่อได้!');
    };
    await rejected('ไม่มี token', {});
    await rejected('auth ว่าง', { auth: {} });
    await rejected('token มั่ว', { auth: { token: 'not.a.jwt' } });
    await rejected('token ไม่ใช่สตริง', { auth: { token: 12345 } });
    await rejected('token หมดอายุ', { auth: { token: rawJwt({ sub: String(A.id), tv: 0, exp: now() - 30 }) } });
    await rejected('token เซ็นด้วย secret อื่น', { auth: { token: rawJwt({ sub: String(A.id), tv: 0 }, 'another-secret-another-secret-0000') } });
    await rejected('token_version เก่า', { auth: { token: tokenL1 } });
    await rejected('บัญชีถูกปิด', { auth: { token: tokenC } });
    await rejected('token ที่อยู่ใน cookie header อย่างเดียว (เลิก cookie แล้ว)', { extraHeaders: { Cookie: `fbs_session=${tokenA}` } });
    await rejected('token ที่อยู่ใน Authorization header อย่างเดียว (ต้องอยู่ใน handshake.auth)', { extraHeaders: { Authorization: `Bearer ${tokenA}` } });
    await rejected('token ใน query string อย่างเดียว', { query: { token: tokenA } });
    const okSock = await connectSocket({ auth: { token: tokenA } });
    check('token ถูกต้อง → เชื่อมต่อได้', Boolean(okSock.socket), okSock.error?.message);
    const okGuest = await connectSocket({ auth: { token: tokenG } });
    check('token ของบัญชี guest (แถวใน users) ก็เชื่อมต่อได้ — "ทุก socket มี token รวม guest" (MA-6)', Boolean(okGuest.socket), okGuest.error?.message);
    if (okSock.socket) {
      const created = await new Promise((resolve) => {
        const t = setTimeout(() => resolve({ timeout: true }), 4000);
        okSock.socket.once('roomCreated', (p) => { clearTimeout(t); resolve(p); });
        okSock.socket.once('gameError', (p) => { clearTimeout(t); resolve({ error: p }); });
        okSock.socket.emit('createRoom', { pid: `qa-auth-${rid}`, mode: 'blacksheep', clueRounds: 1 });
      });
      check('socket ที่ผ่านด่านสร้างห้องได้ · ชื่อในห้อง = public_name จากฐาน', created.code && created.nickname === A.public_name, JSON.stringify(created).slice(0, 160));
      okSock.socket.close();
    }
    okGuest.socket?.close();
    // ผู้ใช้ที่ถูกเตะระหว่างเชื่อมต่ออยู่: handshake ใหม่ต้องไม่ผ่านแม้ socket เดิมยังค้าง (ตรวจเฉพาะตอน handshake)
    const D = await makeMember('d');
    const tokenD = signAuthToken(D);
    const d1 = await connectSocket({ auth: { token: tokenD } });
    await call('POST', '/api/auth/logout', { token: tokenD });
    await rejected('token ที่เพิ่ง logout (เชื่อมต่อซ้ำ)', { auth: { token: tokenD } });
    d1.socket?.close();
  } finally {
    io.close();
    server.close();
    await query('DELETE FROM ad_ssv_callbacks WHERE id > $1 AND transaction_id IS NULL AND key_id IS NULL AND custom_data IS NULL AND ad_unit IS NULL', [ssvBaselineId]);
    await query('DELETE FROM coin_transactions WHERE user_id = ANY($1::bigint[])', [createdUserIds.filter(Boolean)]);
    await query('DELETE FROM users WHERE id = ANY($1::bigint[])', [createdUserIds.filter(Boolean)]);
    check('ลบข้อมูลทดสอบออกหมดแล้ว', (await query('SELECT count(*)::int n FROM users WHERE id = ANY($1::bigint[])', [createdUserIds.filter(Boolean)])).rows[0].n === 0);
    await closePool();
  }
}

main()
  .catch(async (err) => {
    fail++;
    console.error('ล้มระหว่างเทสต์:', err);
    try {
      await query('DELETE FROM coin_transactions WHERE user_id = ANY($1::bigint[])', [createdUserIds.filter(Boolean)]);
      await query('DELETE FROM users WHERE id = ANY($1::bigint[])', [createdUserIds.filter(Boolean)]);
      await closePool();
    } catch { /* ไม่มีอะไรทำต่อ */ }
  })
  .finally(() => {
    console.log(`\nรวม: ${pass} ผ่าน / ${fail} ไม่ผ่าน`);
    process.exit(fail === 0 ? 0 : 1);
  });

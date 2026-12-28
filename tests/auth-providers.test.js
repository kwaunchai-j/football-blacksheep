// T-1305 · T-1306 · T-1303 (ส่วนที่ไม่ต้องใช้ DB) — ตัวตรวจ token ของ Google/Apple · Bearer · validator · ค่า config
// (plan.md T-1308 · test-plan.md TP-1308 ข้อ 2 · 5 · 6 · design.md MA-4 · MA-7 · MA-8 · MA-9)
//
// ไม่ต้องใช้ DB และไม่ต่อเน็ต:
//   - Apple: createAppleVerifier({ fetchKeys }) ฉีด JWKS ของเทสต์ (คู่คีย์ RSA ที่สร้างในไฟล์นี้) — ตรวจ iss · aud · exp · nonce · ลายเซ็น · alg ทีละข้อ
//   - Google: แทนที่ตัวดึงใบรับรองของ google-auth-library ด้วยคีย์ของเทสต์ แล้วเรียก verifyGoogleCredential ตัวจริง (aud หลายค่า)
// token ทุกตัวสร้างจากคีย์ที่เพิ่งสุ่มในไฟล์นี้ — ไม่มี token/คีย์จริงของใครอยู่ในไฟล์
process.env.RELEASE_MODE = process.env.RELEASE_MODE || 'full'; // ชุดนี้ทดสอบเส้นทางเต็ม (design.md RM-12) — ต้องตั้งก่อน require โค้ด server
process.env.JWT_SECRET = 'changeme'.repeat(5); // test-only placeholder (>=32 chars)

const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const ROOT = require('path').join(__dirname, '..');
const { env, validateEnv } = require(ROOT + '/server/src/config/env');
const { createAppleVerifier, APPLE_ISSUER, APPLE_JWKS_URL } = require(ROOT + '/server/src/auth/appleVerify');
const { createAppleNonceStore, hashNonce, NONCE_TTL_SECONDS, NONCE_MAX_USED, NONCE_FUTURE_SKEW_SECONDS, appleNonceStore: defaultAppleStore } = require(ROOT + '/server/src/auth/appleNonceStore');
const { verifyGoogleCredential, googleClient } = require(ROOT + '/server/src/auth/googleVerify');
const { signAuthToken, verifyAuthToken, readBearerToken } = require(ROOT + '/server/src/auth/tokens');
const { parseGoogleLogin, parseAppleLogin, parseFullName } = require(ROOT + '/server/src/api/validators/authValidator');

let pass = 0;
let fail = 0;
const check = (name, ok, extra = '') => {
  if (ok) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' :: ' + extra : '')); }
};
const section = (t) => console.log(`\n[${t}]`);
const sha256hex = (s) => crypto.createHash('sha256').update(s, 'utf8').digest('hex');
const now = () => Math.floor(Date.now() / 1000);

async function rejects(fn) {
  try { await fn(); return null; } catch (e) { return e; }
}

function newKey(kid) {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  return { kid, privateKey, publicKey, jwk: { ...publicKey.export({ format: 'jwk' }), kid, alg: 'RS256', use: 'sig' } };
}

(async () => {
  const BUNDLE = 'com.example.changeme';
  const rawNonce = 'raw-nonce-' + crypto.randomBytes(8).toString('hex');
  const K1 = newKey('kid-test-1');
  const OTHER = newKey('kid-test-1'); // คีย์อื่นที่แอบใช้ kid เดียวกัน — ลายเซ็นต้องไม่ผ่าน

  function appleToken(overrides = {}, { key = K1, algorithm = 'RS256', kid = key.kid, secret } = {}) {
    const payload = {
      iss: APPLE_ISSUER, aud: BUNDLE, sub: 'apple-sub-' + rawNonce.slice(-6), email: 'user@example.test',
      nonce: sha256hex(rawNonce), iat: now(), exp: now() + 600, ...overrides,
    };
    for (const k of Object.keys(payload)) if (payload[k] === undefined) delete payload[k];
    return jwt.sign(payload, secret ?? key.privateKey, { algorithm, keyid: kid });
  }

  let fetches = 0;
  let fetchImpl = async () => [K1.jwk];
  const mk = (extra = {}) => createAppleVerifier({ fetchKeys: async () => { fetches += 1; return fetchImpl(); }, bundleId: () => BUNDLE, ...extra });

  // ── Apple ─────────────────────────────────────────────────────────────────
  section('Apple — token ที่ถูกต้อง (MA-8)');
  const v = mk();
  const okRes = await v.verifyAppleIdentityToken({ identityToken: appleToken(), rawNonce });
  check('token ถูกต้อง → appleId = sub · email คืนมา', okRes.appleId.startsWith('apple-sub-') && okRes.email === 'user@example.test', JSON.stringify(okRes));
  const noEmail = await v.verifyAppleIdentityToken({ identityToken: appleToken({ email: undefined }), rawNonce });
  check('ไม่มี email ใน token (ครั้งถัดไปของ Apple) → email เป็น null ไม่ล้ม', noEmail.email === null);
  check('URL JWKS ตรึงในโค้ดเป็นของ Apple', APPLE_JWKS_URL === 'https://appleid.apple.com/auth/keys' && APPLE_ISSUER === 'https://appleid.apple.com');

  section('Apple — ปฏิเสธทีละข้อ (TP-1308 ข้อ 6)');
  const bad = [
    ['iss ผิด', () => appleToken({ iss: 'https://evil.example.test' }), rawNonce],
    ['aud ≠ APPLE_BUNDLE_ID', () => appleToken({ aud: 'com.example.other' }), rawNonce],
    ['หมดอายุ (exp ผ่านไปแล้ว)', () => appleToken({ exp: now() - 60 }), rawNonce],
    ['nonce ≠ sha256(rawNonce)', () => appleToken({ nonce: sha256hex('another-nonce') }), rawNonce],
    ['rawNonce ที่ client ส่งมาไม่ตรงกับที่ hash ไว้', () => appleToken(), 'a-different-raw-nonce'],
    ['token ไม่มี nonce เลย', () => appleToken({ nonce: undefined }), rawNonce],
    ['nonce เป็นค่าดิบ ไม่ได้ hash', () => appleToken({ nonce: rawNonce }), rawNonce],
    ['ไม่มี sub', () => appleToken({ sub: undefined }), rawNonce],
    ['ลายเซ็นจากคีย์อื่น (kid เดียวกัน)', () => appleToken({}, { key: OTHER, kid: K1.kid }), rawNonce],
    ['kid ที่ไม่รู้จัก', () => appleToken({}, { key: K1, kid: 'kid-unknown' }), rawNonce],
    ['alg HS256 ใช้กุญแจสาธารณะเป็น secret (algorithm confusion)', () => appleToken({}, { algorithm: 'HS256', secret: K1.publicKey.export({ type: 'spki', format: 'pem' }) }), rawNonce],
    ['alg none', () => `${Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT', kid: K1.kid })).toString('base64url')}.${Buffer.from(JSON.stringify({ iss: APPLE_ISSUER, aud: BUNDLE, sub: 'x', nonce: sha256hex(rawNonce), exp: now() + 600 })).toString('base64url')}.`, rawNonce],
    ['ไม่ใช่ JWT', () => 'not-a-jwt', rawNonce],
    ['token ว่าง', () => '', rawNonce],
    ['ไม่มี rawNonce', () => appleToken(), ''],
    ['token ยาวผิดปกติ', () => 'a'.repeat(9000), rawNonce],
  ];
  const messages = new Set();
  for (const [why, make, nonce] of bad) {
    const e = await rejects(() => mk().verifyAppleIdentityToken({ identityToken: make(), rawNonce: nonce }));
    check(`ปฏิเสธ (401): ${why}`, e && e.statusCode === 401, e ? `${e.statusCode} ${e.message}` : 'ไม่ปฏิเสธ');
    if (e) messages.add(e.message);
  }
  check('ข้อความที่ผู้เรียกเห็นเหมือนกันทุกกรณี (ไม่บอกว่าผิดข้อไหน)', messages.size === 1, JSON.stringify([...messages]));

  section('Apple — config + แคช JWKS');
  const noBundle = await rejects(() => mk({ bundleId: () => '' }).verifyAppleIdentityToken({ identityToken: appleToken(), rawNonce }));
  check('ไม่ตั้ง APPLE_BUNDLE_ID → 401 "ยังไม่พร้อมใช้งาน" (ไม่ตรวจกับ aud ว่าง)', noBundle && noBundle.statusCode === 401 && /APPLE_BUNDLE_ID/.test(noBundle.message), noBundle?.message);
  fetches = 0;
  const cached = mk();
  await cached.verifyAppleIdentityToken({ identityToken: appleToken(), rawNonce });
  await cached.verifyAppleIdentityToken({ identityToken: appleToken(), rawNonce });
  check('ดึง JWKS ครั้งเดียว แล้วใช้แคชต่อ', fetches === 1, String(fetches));

  fetches = 0;
  let clock = 1_000_000;
  const rot = mk({ now: () => clock });
  fetchImpl = async () => [K1.jwk];
  await rot.verifyAppleIdentityToken({ identityToken: appleToken(), rawNonce });
  const K2 = newKey('kid-test-2');
  fetchImpl = async () => [K1.jwk, K2.jwk]; // Apple หมุนคีย์ → kid ใหม่
  clock += 61_000;
  const rotated = await rot.verifyAppleIdentityToken({ identityToken: appleToken({}, { key: K2 }), rawNonce });
  check('kid ใหม่ (Apple หมุนคีย์) → ดึง JWKS ใหม่ 1 ครั้งแล้วผ่าน', rotated.appleId && fetches === 2, String(fetches));

  fetches = 0;
  clock = 2_000_000;
  const flood = mk({ now: () => clock });
  fetchImpl = async () => [K1.jwk];
  await flood.verifyAppleIdentityToken({ identityToken: appleToken(), rawNonce }); // เติมแคช (fetch 1)
  for (let i = 0; i < 5; i++) await rejects(() => flood.verifyAppleIdentityToken({ identityToken: appleToken({}, { key: K1, kid: `kid-junk-${i}` }), rawNonce }));
  check('ยิง kid มั่วรัว ๆ → server ไม่ยิง Apple ถล่มตาม (ดึงซ้ำไม่ถี่กว่านาทีละครั้ง)', fetches <= 2, String(fetches));

  fetches = 0;
  clock = 3_000_000;
  fetchImpl = async () => [K1.jwk];
  const resilient = mk({ now: () => clock });
  await resilient.verifyAppleIdentityToken({ identityToken: appleToken(), rawNonce });
  clock += 2 * 60 * 60 * 1000; // แคชหมดอายุ
  fetchImpl = async () => { throw new Error('Apple ล่มชั่วคราว'); };
  const stale = await rejects(() => resilient.verifyAppleIdentityToken({ identityToken: appleToken(), rawNonce }));
  check('แคชหมดอายุ + ดึงใหม่ไม่ได้ → ใช้ชุดเดิมต่อ (ผู้ใช้ไม่ล็อกอินไม่ได้เพราะ Apple สะดุด)', stale === null, stale?.message);
  fetchImpl = async () => { throw new Error('Apple ล่ม'); };
  const cold = await rejects(() => mk().verifyAppleIdentityToken({ identityToken: appleToken(), rawNonce }));
  check('ไม่มีแคชเลย + ดึงไม่ได้ → 401 (ไม่ปล่อยผ่าน)', cold && cold.statusCode === 401, cold?.message);
  fetchImpl = async () => [K1.jwk];

  // ── Google ────────────────────────────────────────────────────────────────
  section('Google — aud หลายค่าจาก GOOGLE_CLIENT_IDS (MA-7 · TP-1308 ข้อ 5)');
  const GK = newKey('g-kid-1');
  const pubPem = GK.publicKey.export({ type: 'spki', format: 'pem' });
  googleClient.getFederatedSignonCertsAsync = async () => ({ certs: { [GK.kid]: pubPem }, format: 'PEM' });
  const CLIENT_IOS = 'ios-client-changeme.apps.example.test';
  const CLIENT_ANDROID = 'android-client-changeme.apps.example.test';
  env.googleClientIds = [CLIENT_IOS, CLIENT_ANDROID];
  function googleToken(overrides = {}, key = GK) {
    const payload = {
      iss: 'https://accounts.google.com', aud: CLIENT_ANDROID, sub: 'google-sub-1', email: 'g@example.test', name: 'ชื่อจริง ทดสอบ',
      picture: 'https://example.test/photo.png', iat: now(), exp: now() + 600, ...overrides,
    };
    for (const k of Object.keys(payload)) if (payload[k] === undefined) delete payload[k];
    return jwt.sign(payload, key.privateKey, { algorithm: 'RS256', keyid: GK.kid });
  }
  const g1 = await verifyGoogleCredential(googleToken({ aud: CLIENT_IOS }));
  const g2 = await verifyGoogleCredential(googleToken({ aud: CLIENT_ANDROID }));
  check('aud = client ID ตัวแรกของรายการ → ผ่าน', g1.googleId === 'google-sub-1');
  check('aud = client ID ตัวที่สองของรายการ → ผ่าน (ตัวใดตัวหนึ่งก็ได้)', g2.googleId === 'google-sub-1');
  check('ผลลัพธ์มีแค่ googleId/email/displayName — ไม่มี picture (AV-2)', JSON.stringify(Object.keys(g2).sort()) === JSON.stringify(['displayName', 'email', 'googleId']), JSON.stringify(Object.keys(g2)));
  const gNoEmail = await verifyGoogleCredential(googleToken({ email: undefined, name: undefined }));
  check('Google ไม่ส่ง email/name → null ไม่ล้ม (users.email/display_name เป็น NULL ได้)', gNoEmail.email === null && gNoEmail.displayName === null, JSON.stringify(gNoEmail));
  for (const [why, tok] of [
    ['aud ไม่อยู่ในรายการ', googleToken({ aud: 'someone-elses-client.apps.example.test' })],
    ['aud เป็นส่วนหนึ่งของ client ID ที่อนุญาต (ไม่ใช่ substring match)', googleToken({ aud: 'ios-client-changeme' })],
    ['iss ผิด', googleToken({ iss: 'https://evil.example.test' })],
    ['หมดอายุ', googleToken({ exp: now() - 3600, iat: now() - 7200 })],
    ['ลายเซ็นจากคีย์อื่น', googleToken({}, newKey('x'))],
    ['ไม่ใช่ JWT', 'garbage'],
  ]) {
    const e = await rejects(() => verifyGoogleCredential(tok));
    check(`ปฏิเสธ (401): ${why}`, e && e.statusCode === 401, e ? `${e.statusCode} ${e.message}` : 'ไม่ปฏิเสธ');
  }
  env.googleClientIds = [];
  const noIds = await rejects(() => verifyGoogleCredential(googleToken()));
  check('GOOGLE_CLIENT_IDS ว่าง → 401 "ยังไม่พร้อมใช้งาน" (ไม่ผ่านโดยไม่ตรวจ aud)', noIds && noIds.statusCode === 401 && /GOOGLE_CLIENT_IDS/.test(noIds.message), noIds?.message);
  check('GOOGLE_CLIENT_ID เดี่ยวของเว็บเลิกใช้แล้ว (ไม่มีใน env)', !('googleClientId' in env));

  section('FATAL_IN_PRODUCTION ตามค่าใหม่ (MA-7)');
  // ค่ากุญแจที่ถูกต้อง: สุ่มตอนรัน 32 ไบต์ hex (ไม่มีค่าลับในไฟล์) · ตัวถอดรหัสของเทสต์ตรงกับ config/env (hex คู่ → hex · ไม่งั้น base64)
  const VALID_NONCE_SECRET = crypto.randomBytes(32).toString('hex');
  const VALID_JWT_SECRET = crypto.randomBytes(36).toString('base64url'); // T-1314: ค่าตั้งต้นต้องไม่ใช่อักขระตัวเดียวซ้ำ
  const decodeForTest = (v) => (/^(?:[0-9a-fA-F]{2})+$/.test(v) ? Buffer.from(v, 'hex') : /^[A-Za-z0-9+/_-]+={0,2}$/.test(v) ? Buffer.from(v, 'base64') : Buffer.alloc(0));
  function runValidate(production, ids, bundleId = 'com.example.realapp', nonceSecret = VALID_NONCE_SECRET, jwtSecret = VALID_JWT_SECRET) {
    const saved = { nonce: env.apple.nonceSecret, nonceBytes: env.apple.nonceSecretBytes, bundle: env.apple.bundleId, prod: env.isProduction, ids: env.googleClientIds, jwt: env.jwtSecret, admin: env.adminKey, db: env.databaseUrl, mock: env.ads.mockRewarded };
    const exit = process.exit;
    let exited = null;
    const logs = [];
    // @ts-expect-error -- จำลอง process.exit ในเทสต์
    process.exit = (code) => { exited = code; throw new Error('exit'); };
    env.isProduction = production; env.googleClientIds = ids; env.apple.bundleId = bundleId;
    env.apple.nonceSecret = nonceSecret; env.apple.nonceSecretBytes = decodeForTest(nonceSecret);
    env.jwtSecret = jwtSecret; env.adminKey = 'y'.repeat(20); env.databaseUrl = 'postgresql://changeme@127.0.0.1:1/x'; env.ads.mockRewarded = false;
    try { validateEnv({ error: (m) => logs.push(m), warn: (m) => logs.push(m), info: (m) => logs.push(m) }); } catch (e) { if (e.message !== 'exit') throw e; }
    finally {
      process.exit = exit;
      env.apple.nonceSecret = saved.nonce; env.apple.nonceSecretBytes = saved.nonceBytes;
      env.apple.bundleId = saved.bundle; env.isProduction = saved.prod; env.googleClientIds = saved.ids; env.jwtSecret = saved.jwt; env.adminKey = saved.admin; env.databaseUrl = saved.db; env.ads.mockRewarded = saved.mock;
    }
    return { exited, logs: logs.join(' | ') };
  }
  const prodNone = runValidate(true, []);
  check('production + ไม่ตั้ง GOOGLE_CLIENT_IDS → server ไม่ยอมบูต (exit 1) และบอกชื่อค่า', prodNone.exited === 1 && /GOOGLE_CLIENT_IDS/.test(prodNone.logs), JSON.stringify(prodNone));
  const prodOk = runValidate(true, [CLIENT_IOS]);
  check('production + ตั้ง GOOGLE_CLIENT_IDS อย่างน้อย 1 ค่า → บูตได้', prodOk.exited === null, JSON.stringify(prodOk));
  const devNone = runValidate(false, []);
  check('dev + ไม่ตั้ง → แค่เตือน ไม่ exit', devNone.exited === null && /GOOGLE_CLIENT_IDS/.test(devNone.logs), JSON.stringify(devNone));

  // #155(ค): ปุ่ม Google บนหน้าขอลบบัญชีใช้ GOOGLE_WEB_CLIENT_ID — ไม่อยู่ในรายการที่ server ยอมรับต้องเตือนตอนบูต
  const savedWeb = env.deletionWeb.googleWebClientId;
  const webWarned = (production, webId) => {
    env.deletionWeb.googleWebClientId = webId;
    const r = runValidate(production, [CLIENT_IOS]);
    return { exited: r.exited, warned: r.logs.includes('GOOGLE_WEB_CLIENT_ID') };
  };
  for (const production of [true, false]) {
    const results = [webWarned(production, 'web-other.example'), webWarned(production, CLIENT_IOS), webWarned(production, '')];
    check(`#155. ${production ? 'production' : 'dev'}: GOOGLE_WEB_CLIENT_ID นอกรายการ → เตือน (ไม่ exit) · อยู่ในรายการ/ว่าง → ไม่เตือน`,
      results[0].warned && !results[1].warned && !results[2].warned && results.every((r) => r.exited === null), JSON.stringify(results));
  }
  env.deletionWeb.googleWebClientId = savedWeb;

  // T-1309 · TP-1308 ข้อ 13 (UQ-21): APPLE_BUNDLE_ID ใน FATAL_IN_PRODUCTION — ว่าง/ค่าตัวอย่างของ .env.example = ไม่บูต
  const prodNoBundle = runValidate(true, [CLIENT_IOS], '');
  check('production + APPLE_BUNDLE_ID ว่าง → ไม่บูต (exit 1) และบอกชื่อค่า', prodNoBundle.exited === 1 && /APPLE_BUNDLE_ID/.test(prodNoBundle.logs), JSON.stringify(prodNoBundle));
  const prodPlaceholder = runValidate(true, [CLIENT_IOS], 'com.example.changeme');
  check('production + APPLE_BUNDLE_ID = ค่าตัวอย่างของ .env.example (com.example.changeme) → ไม่บูตเช่นกัน', prodPlaceholder.exited === 1 && /APPLE_BUNDLE_ID/.test(prodPlaceholder.logs), JSON.stringify(prodPlaceholder));
  // #58 / security #42: ค่าใดที่มี changeme (ไม่สนตัวพิมพ์) = ไม่ได้ตั้ง — ไม่ใช่เทียบตรงตัวกับค่าตัวอย่าง
  for (const v of ['COM.EXAMPLE.CHANGEME', 'Com.Example.ChangeMe', 'com.example.changeme2', 'com.changeme.app', 'changeme', 'com.example.ChAnGeMe.dev']) {
    const r = runValidate(true, [CLIENT_IOS], v);
    check(`#58. production + APPLE_BUNDLE_ID = ${JSON.stringify(v)} (มี changeme) → ไม่บูต (exit 1) และบอกชื่อค่า`, r.exited === 1 && /APPLE_BUNDLE_ID/.test(r.logs), JSON.stringify(r));
  }
  const bundleNoChange = runValidate(true, [CLIENT_IOS], 'com.example.change.me');
  check('#58. ค่าที่คล้ายแต่ไม่มี changeme (com.example.change.me) → บูตได้ (ไม่เกินกว่าที่ design สั่ง)', bundleNoChange.exited === null, JSON.stringify(bundleNoChange));
  const bundleSpaced = runValidate(true, [CLIENT_IOS], '  COM.EXAMPLE.CHANGEME  '.trim());
  check('#58. ตัดช่องว่างแล้วมี changeme → ไม่บูต', bundleSpaced.exited === 1);
  const devUpper = runValidate(false, [CLIENT_IOS], 'COM.EXAMPLE.CHANGEME');
  check('#58. dev + ค่าตัวอย่างตัวพิมพ์ใหญ่ → ไม่ exit (ด่านเข้มเฉพาะ production)', devUpper.exited === null, JSON.stringify(devUpper));
  const prodRealBundle = runValidate(true, [CLIENT_IOS], 'com.example.realapp');
  check('production + APPLE_BUNDLE_ID ค่าจริง → บูตได้', prodRealBundle.exited === null, JSON.stringify(prodRealBundle));
  const devNoBundle = runValidate(false, [CLIENT_IOS], '');
  check('dev + APPLE_BUNDLE_ID ว่าง → แค่เตือน ไม่ exit', devNoBundle.exited === null && /APPLE_BUNDLE_ID/.test(devNoBundle.logs), JSON.stringify(devNoBundle));
  const devPlaceholder = runValidate(false, [CLIENT_IOS], 'com.example.changeme');
  check('dev + ค่าตัวอย่าง → ไม่ exit', devPlaceholder.exited === null, JSON.stringify(devPlaceholder));

  // T-1312 · TP-1308 ข้อ 6e4: APPLE_NONCE_SECRET ใน FATAL_IN_PRODUCTION
  const sec = (n) => crypto.randomBytes(n);
  const prodNoSecret = runValidate(true, [CLIENT_IOS], 'com.example.realapp', '');
  check('6e4. production + APPLE_NONCE_SECRET ว่าง → ไม่บูต (exit 1) และบอกชื่อค่า', prodNoSecret.exited === 1 && /APPLE_NONCE_SECRET/.test(prodNoSecret.logs), JSON.stringify(prodNoSecret));
  for (const [why, v] of [['hex 31 ไบต์', sec(31).toString('hex')], ['base64 31 ไบต์', sec(31).toString('base64')], ['base64url 31 ไบต์', sec(31).toString('base64url')], ['hex 16 ไบต์', sec(16).toString('hex')], ['รูปที่ไม่ใช่ hex/base64', 'not a valid secret!!']]) {
    const r = runValidate(true, [CLIENT_IOS], 'com.example.realapp', v);
    check(`6e4. production + APPLE_NONCE_SECRET สั้นกว่า 32 ไบต์หลังถอดรหัส (${why}) → ไม่บูต`, r.exited === 1 && /APPLE_NONCE_SECRET/.test(r.logs), JSON.stringify(r));
  }
  for (const [why, v] of [['changeme ตัวพิมพ์เล็ก', 'changeme' + sec(40).toString('hex')], ['CHANGEME ตัวพิมพ์ใหญ่', 'CHANGEME' + sec(40).toString('hex')], ['ChangeMe ปน', 'ChangeMe'.repeat(8)]]) {
    const r = runValidate(true, [CLIENT_IOS], 'com.example.realapp', v);
    check(`6e4. production + APPLE_NONCE_SECRET มี changeme (${why}) → ไม่บูต`, r.exited === 1 && /APPLE_NONCE_SECRET/.test(r.logs), JSON.stringify(r));
  }
  // #45a / security #45 (ก): กุญแจเอนโทรปีต่ำชัด ๆ — ตัวอักษร/ไบต์เดียวซ้ำทั้งสตริง
  for (const [why, v] of [['hex aa…a 64 ตัว', 'a'.repeat(64)], ['hex 00…0 64 ตัว', '0'.repeat(64)], ['base64 AAAA… 43 ตัว (ศูนย์ 32 ไบต์)', 'A'.repeat(43)], ['ตัวอักษรเดียวซ้ำ x 64 ตัว', 'x'.repeat(64)], ['hex ไบต์ ff ซ้ำ', 'ff'.repeat(32)], ['base64 ไบต์ 0x55 ซ้ำ', Buffer.alloc(32, 0x55).toString('base64')]]) {
    const r = runValidate(true, [CLIENT_IOS], 'com.example.realapp', v);
    check(`#45a. production + APPLE_NONCE_SECRET เอนโทรปีต่ำ (${why}) → ไม่บูต`, r.exited === 1 && /APPLE_NONCE_SECRET/.test(r.logs), JSON.stringify(r));
  }
  const notLow = runValidate(true, [CLIENT_IOS], 'com.example.realapp', Buffer.concat([Buffer.alloc(31, 0), Buffer.from([1])]).toString('hex'));
  check('#45a. มีไบต์ต่างกันอย่างน้อย 1 ไบต์ → ไม่ถือเป็นเอนโทรปีต่ำตามกติกานี้ (กติกากันเฉพาะค่าที่เดาได้แน่นอน ไม่ใช่วัดความสุ่ม)', notLow.exited === null, JSON.stringify(notLow));
  const sharedKey = sec(32).toString('hex');
  const prodShared = runValidate(true, [CLIENT_IOS], 'com.example.realapp', sharedKey, sharedKey);
  check('6e4. production + APPLE_NONCE_SECRET ซ้ำกับ JWT_SECRET → ไม่บูต (กุญแจต้องแยกกัน)', prodShared.exited === 1 && /APPLE_NONCE_SECRET/.test(prodShared.logs), JSON.stringify(prodShared));
  for (const [why, v] of [['hex 32 ไบต์', sec(32).toString('hex')], ['base64 32 ไบต์', sec(32).toString('base64')], ['base64url 48 ไบต์', sec(48).toString('base64url')]]) {
    const r = runValidate(true, [CLIENT_IOS], 'com.example.realapp', v);
    check(`6e4. production + APPLE_NONCE_SECRET ถูกต้อง (${why}) → บูตได้`, r.exited === null, JSON.stringify(r));
  }
  const devNoSecret = runValidate(false, [CLIENT_IOS], 'com.example.realapp', '');
  check('6e4. นอก production + APPLE_NONCE_SECRET ว่าง → แค่เตือน ไม่ exit', devNoSecret.exited === null && /APPLE_NONCE_SECRET/.test(devNoSecret.logs), JSON.stringify(devNoSecret));
  const devShort = runValidate(false, [CLIENT_IOS], 'com.example.realapp', sec(8).toString('hex'));
  check('6e4. นอก production + กุญแจสั้น → ไม่ล้ม (ด่านนี้เฉพาะ production)', devShort.exited === null);

  // T-1314 · TP-1308 ข้อ 14 (MA-4 · review.md #61 ก): JWT_SECRET บน production
  const jwtBoot = (v, production = true) => runValidate(production, [CLIENT_IOS], 'com.example.realapp', VALID_NONCE_SECRET, v);
  for (const [why, v] of [['j×40', 'j'.repeat(40)], ['x×64', 'x'.repeat(64)], ['0×32 (ยาวพอดี)', '0'.repeat(32)], ['อักขระไทยซ้ำ 40', 'ก'.repeat(40)]]) {
    const r = jwtBoot(v);
    check(`14. production + JWT_SECRET อักขระตัวเดียวซ้ำ (${why}) → ไม่บูต แม้ยาว ≥ 32`, r.exited === 1 && /JWT_SECRET/.test(r.logs), JSON.stringify(r));
  }
  const jwtShort = jwtBoot(crypto.randomBytes(12).toString('base64url'));
  check('14. production + JWT_SECRET สั้นกว่า 32 ตัวอักษร → ไม่บูต (ด่านเดิม)', jwtShort.exited === 1 && /JWT_SECRET/.test(jwtShort.logs), JSON.stringify(jwtShort));
  const hexLike = jwtBoot('6a'.repeat(32));
  check('14. ตรวจที่ตัวสตริงอย่างเดียว: "6a"×32 (ถอด hex แล้วไบต์ซ้ำ แต่สตริงมีสองอักขระ) → บูตได้', hexLike.exited === null, JSON.stringify(hexLike));
  const jwtReal = jwtBoot(VALID_JWT_SECRET);
  check('14. production + JWT_SECRET สุ่มจริง ≥ 32 → บูตได้', jwtReal.exited === null, JSON.stringify(jwtReal));
  const jwtDev = jwtBoot('j'.repeat(40), false);
  check('14. นอก production + อักขระซ้ำ → ไม่ล้ม', jwtDev.exited === null, JSON.stringify(jwtDev));

  // ── nonce ของ Apple แบบ HMAC ไร้สถานะ (T-1312 · MA-8 ข้อ 1–7 · TP-1308 ข้อ 6b–6e5) ────────────────────────────
  section('Apple nonce แบบ HMAC — รูป · mac · exp · ใช้ครั้งเดียว · ที่เก็บ "ใช้แล้ว" · เพดาน (TP-1308 ข้อ 6b · 6c · 6d · 6e)');
  let nonceClock = 1_000_000_000_000; // ms — นาฬิกาปลอม ไม่รอจริง
  const nowSec = () => Math.floor(nonceClock / 1000);
  const SECRET_A = crypto.randomBytes(32); // สร้างตอนรัน — ไม่มีค่าลับในไฟล์
  const SECRET_B = crypto.randomBytes(32);
  const mkStore = (extra = {}) => createAppleNonceStore({ now: () => nonceClock, secret: () => SECRET_A, ...extra });
  // ประกอบ nonce เองด้วยกุญแจที่ระบุ (ใช้ทำ nonce ที่ถูกรูปแต่ mac/exp ผิดเงื่อนไข)
  const forge = (exp, rand, key = SECRET_A) => `v1.${exp}.${rand}.${crypto.createHmac('sha256', key).update(`apple-nonce:v1.${exp}.${rand}`, 'utf8').digest('base64url')}`;
  const RAND = crypto.randomBytes(16).toString('base64url');
  const store = mkStore();
  const n1 = store.issue();
  const n2 = store.issue();
  const parts = n1.nonce.split('.');
  check('ออก { nonce, expiresInSeconds = 600 } รูป v1.<exp>.<rand>.<mac> · สองครั้งได้ค่าต่างกัน',
    parts.length === 4 && parts[0] === 'v1' && /^\d+$/.test(parts[1]) && n1.nonce !== n2.nonce && n1.expiresInSeconds === 600 && NONCE_TTL_SECONDS === 600, JSON.stringify(n1));
  check('exp = วินาที Unix ตอนออก + 600 · rand = 16 ไบต์ base64url · mac = HMAC-SHA256 32 ไบต์ base64url',
    Number(parts[1]) === nowSec() + 600 && Buffer.from(parts[2], 'base64url').length === 16 && Buffer.from(parts[3], 'base64url').length === 32);
  check('mac = HMAC-SHA256(secret, "apple-nonce:v1." + exp + "." + rand) ตามสูตรของ design (คำนวณซ้ำแยกจากโค้ดได้ค่าเดียวกัน)', parts[3] === forge(parts[1], parts[2]).split('.')[3]);
  check('การออกไม่เขียนอะไรลงที่เก็บเลย (ออก 1,000 ใบ → ที่เก็บ "ใช้แล้ว" ยังว่าง)', (() => { for (let i = 0; i < 1000; i++) store.issue(); return store._inspect().size === 0; })());
  check('check(): nonce ที่ออกจริง → ผ่านครบ (ก)(ข)(ค) · check ไม่เปลี่ยนสถานะ (เรียกซ้ำได้)', store.check(n1.nonce) === true && store.check(n1.nonce) === true && store._inspect().size === 0);

  // 6b — ปฏิเสธก่อนตรวจ JWT
  const badShapes = [
    ['ว่าง', ''], ['ไม่ใช่สตริง', 12345], ['ขาดส่วน (3 ส่วน)', `v1.${nowSec() + 100}.${RAND}`], ['เวอร์ชันไม่ใช่ v1', n1.nonce.replace(/^v1/, 'v2')],
    ['ส่วนเกิน (5 ส่วน)', `${n1.nonce}.extra`], ['exp ไม่ใช่ตัวเลข', `v1.abc.${RAND}.${parts[3]}`], ['rand สั้นเกิน', `v1.${parts[1]}.abc.${parts[3]}`],
    ['mac สั้นเกิน', `v1.${parts[1]}.${parts[2]}.abc`], ['nonce แบบเก่า (32 ไบต์สุ่ม)', crypto.randomBytes(32).toString('base64url')],
  ];
  for (const [why, bad] of badShapes) check(`6b. รูปผิด → ปฏิเสธ: ${why}`, store.check(bad) === false && store.markUsed(bad) === false);
  // แก้ "ตัวอักษรแรก" ของ mac (เปลี่ยนไบต์จริงแน่นอน) — เดิมแก้ตัวท้ายซึ่งมี 2 บิตที่ไม่ใช้ จึงไม่ปฏิเสธทุกค่า (review.md #57)
  const flippedFirst = (parts[3][0] === 'A' ? 'B' : 'A') + parts[3].slice(1);
  check('6b. mac ผิด (แก้ 1 ตัวอักษร ตำแหน่งแรก) → ปฏิเสธ', store.check(`v1.${parts[1]}.${parts[2]}.${flippedFirst}`) === false);
  // #57 / security #44: ตัวท้ายของ mac (43 ตัว) มี 2 บิตที่ไม่ใช้ — สตริงที่ถอดเป็นไบต์เดียวกันมี 4 แบบ ต้องผ่านได้แบบเดียว (canonical)
  // ทำแบบกำหนดแน่นอน: คำนวณทั้ง 4 ตัวอักษรที่มีบิตบน 4 บิตเท่ากับตัวท้ายจริง ไม่ใช่สุ่มลุ้น · ทำกับ nonce 40 ใบ
  const B64URL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  let canonOk = true; let variantsChecked = 0; let variantsReject = true; let canonUsedOnce = true;
  for (let i = 0; i < 40; i++) {
    const nn = store.issue().nonce;
    const pp = nn.split('.');
    const idx = B64URL.indexOf(pp[3].slice(-1));
    const base = idx & ~3;
    for (let k = 0; k < 4; k++) {
      const variant = `v1.${pp[1]}.${pp[2]}.${pp[3].slice(0, -1)}${B64URL[base + k]}`;
      variantsChecked++;
      if (base + k === idx) { if (!store.check(variant)) canonOk = false; } else if (store.check(variant) || store.markUsed(variant)) variantsReject = false;
    }
    // ใช้รูปจริง 1 ครั้ง แล้วตัวแปรทั้งสามต้องใช้ต่อไม่ได้อีก (ใช้ครั้งเดียวจริง ไม่ใช่ ≤ 4 ครั้ง)
    if (!store.markUsed(nn)) canonUsedOnce = false;
    for (let k = 0; k < 4; k++) { if (base + k !== idx && store.markUsed(`v1.${pp[1]}.${pp[2]}.${pp[3].slice(0, -1)}${B64URL[base + k]}`)) canonUsedOnce = false; }
  }
  check('#57: mac ตัวท้าย — เฉพาะรูป canonical ผ่าน · อีก 3 รูปที่ถอดเป็นไบต์เดียวกัน → ปฏิเสธทั้ง check และ markUsed (160 รูปจาก 40 nonce · กำหนดแน่นอน)', canonOk && variantsReject && variantsChecked === 160);
  check('#57: ใช้รูป canonical ไปแล้ว ตัวแปรอีก 3 รูปใช้ซ้ำไม่ได้ (ใช้ครั้งเดียวจริง ไม่ใช่ ≤ 4)', canonUsedOnce);
  check('6b. mac จากกุญแจอื่น → ปฏิเสธ', store.check(forge(parts[1], parts[2], SECRET_B)) === false);
  check('6b. mac คำนวณด้วย JWT_SECRET (กุญแจต้องแยกกัน) → ปฏิเสธ', store.check(forge(parts[1], parts[2], env.jwtSecret)) === false);
  check('6b. แก้ exp ให้ยาวขึ้นโดยคง mac เดิม → ปฏิเสธ (exp อยู่ใน mac)', store.check(`v1.${Number(parts[1]) + 1}.${parts[2]}.${parts[3]}`) === false);
  check('6b. exp ที่ mac ถูกแต่หมดอายุแล้ว (exp = now) → ปฏิเสธ · (exp = now+1) → ผ่าน', store.check(forge(nowSec(), RAND)) === false && store.check(forge(nowSec() + 1, RAND)) === true);
  check('6b. exp ล่วงหน้า: now + TTL + 60 → ผ่าน · now + TTL + 61 → ปฏิเสธ (ขอบ)', store.check(forge(nowSec() + 600 + NONCE_FUTURE_SKEW_SECONDS, RAND)) === true && store.check(forge(nowSec() + 600 + NONCE_FUTURE_SKEW_SECONDS + 1, RAND)) === false);
  nonceClock += 599_000;
  check('ก่อนครบ 10 นาที (นาฬิกาปลอม) → ยังผ่าน', store.check(n1.nonce) === true);
  nonceClock += 1_000;
  check('ครบ 10 นาที (exp = now) → หมดอายุ ปฏิเสธ', store.check(n1.nonce) === false && store.markUsed(n1.nonce) === false);
  check('[R] เทียบ mac ด้วย timingSafeEqual (ไม่ใช้ === ตรง ๆ ในซอร์ส)', (() => {
    const src = require('fs').readFileSync(ROOT + '/server/src/auth/appleNonceStore.js', 'utf8').split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
    return /timingSafeEqual\(/.test(src) && !/mac\s*===|===\s*mac|given\s*===/.test(src) && /toString\('base64url'\)/.test(src);
  })());

  // 6c/6d — บันทึก "ใช้แล้ว" หลัง JWT ผ่านเท่านั้น · ใช้ได้ครั้งเดียว
  const u1 = mkStore();
  const nU = u1.issue().nonce;
  check('6c. check ผ่านแล้วยังไม่บันทึก (JWT ไม่ผ่านที่ขั้น (ง) = ไม่เรียก markUsed) → ลองซ้ำได้ ที่เก็บยังว่าง', u1.check(nU) === true && u1.check(nU) === true && u1._inspect().size === 0);
  check('6d. markUsed ครั้งแรก → true · ครั้งที่สอง → false (ใช้ได้ครั้งเดียว)', u1.markUsed(nU) === true && u1.markUsed(nU) === false && u1.check(nU) === true);
  const ins = u1._inspect();
  check('6e. ที่เก็บ: key = sha256(rawNonce) · value = exp · ไม่มีค่าดิบของ nonce ทั้งใน key และ value',
    ins.size === 1 && ins.entries[0][0] === hashNonce(nU) && ins.entries[0][1] === Number(nU.split('.')[1]) && !JSON.stringify(ins.entries).includes(nU) && !JSON.stringify(ins.entries).includes(nU.split('.')[3]), JSON.stringify(ins.entries));
  // ตรวจ-และ-ใส่ใน tick เดียว: 20 ตัวเรียกต่อเนื่องใน tick เดียว (เทียบกับคำขอพร้อมกัน) → สำเร็จ 1
  const raceNonce = u1.issue().nonce;
  const raced = Array.from({ length: 20 }, () => u1.markUsed(raceNonce));
  check('6d. เรียก markUsed 20 ครั้งด้วย nonce เดียว → สำเร็จ 1 ที่เหลือ false', raced.filter(Boolean).length === 1, JSON.stringify(raced));
  check('[R] markUsed ไม่มี await/async (ตรวจและใส่ใน tick เดียว — MA-8 ข้อ 3 (จ))', (() => {
    const src = require('fs').readFileSync(ROOT + '/server/src/auth/appleNonceStore.js', 'utf8');
    const body = src.slice(src.indexOf('function markUsed'), src.indexOf('return {', src.indexOf('function markUsed')));
    return body.length > 100 && !/\bawait\b|\basync\b|\.then\(/.test(body);
  })());

  // 6e — กวาดแบบขี้เกียจ · เพดาน 100,000 → 503 · เพดานเดิม 10,000/429 ถอดแล้ว
  const sw = mkStore();
  const sNonces = [sw.issue().nonce, sw.issue().nonce, sw.issue().nonce];
  for (const x of sNonces) sw.markUsed(x);
  check('6e. ใช้ไป 3 ใบ → ที่เก็บ 3 แถว', sw._inspect().size === 3);
  nonceClock += 601_000; // พ้น exp ของทั้งสามใบ + ผ่านช่วงกวาด
  sw.markUsed(sw.issue().nonce);
  check('6e. กวาดแถวที่พ้น exp แบบขี้เกียจ (นาฬิกาปลอม): เหลือเฉพาะแถวใหม่', sw._inspect().size === 1, String(sw._inspect().size));
  check('6e. เพดานค่าตั้งต้น = 100,000 (ถอดเพดาน 10,000 เดิม)', NONCE_MAX_USED === 100000);
  const capped = mkStore({ maxUsed: 3 });
  const cNonces = Array.from({ length: 4 }, () => capped.issue().nonce);
  for (let i = 0; i < 3; i++) capped.markUsed(cNonces[i]);
  const capErr = await rejects(async () => capped.markUsed(cNonces[3]));
  check('6e. ที่เก็บเต็มเพดาน (ยังไม่หมดอายุ) → 503 ไม่ใช่ 429 · ที่เก็บไม่โต', capErr && capErr.statusCode === 503 && capped._inspect().size === 3, capErr?.message);
  check('6e. เต็มแล้ว nonce ที่ใช้ไปแล้วยังถูกปฏิเสธเป็น false (ไม่ใช่ 503)', capped.markUsed(cNonces[0]) === false);
  nonceClock += 601_000;
  check('6e. เต็มแต่ตัวเก่าหมดอายุแล้ว → กวาดแล้วใช้ใบใหม่ได้', capped.markUsed(capped.issue().nonce) === true && capped._inspect().size === 1);
  const many = mkStore();
  for (let i = 0; i < 10_001; i++) many.markUsed(many.issue().nonce);
  check('6e. ที่ 10,001 แถวยังไม่ได้ 429 (เพดาน 10,000 เดิมถอดแล้ว)', many._inspect().size === 10_001);
  const restarted = mkStore();
  check('6e2. จำลอง process ใหม่: nonce ที่ออกก่อนรีสตาร์ตยังผ่านการตรวจรูป/mac/exp (ไร้สถานะ) — รายการ "ใช้แล้ว" หายเป็นความเสี่ยงที่ยอมรับ (ไม่เขียนเคสยืนยันว่าใช้ซ้ำได้)', restarted.check(store.issue().nonce) === true);
  const timersBefore = process._getActiveHandles().length;
  mkStore().markUsed(mkStore().issue().nonce);
  check('[R] ไม่มี setInterval/handle ค้างจากที่เก็บ (กวาดแบบขี้เกียจ)', process._getActiveHandles().length === timersBefore && !/setInterval|setTimeout/.test(require('fs').readFileSync(ROOT + '/server/src/auth/appleNonceStore.js', 'utf8').split('\n').filter((l) => !l.trim().startsWith('//')).join('\n')));
  const defaultIssued = defaultAppleStore.issue();
  check('store ค่าตั้งต้นของ process (กุญแจจาก env หรือกุญแจสุ่ม dev) ออกและตรวจ nonce ของตัวเองได้', defaultAppleStore.check(defaultIssued.nonce) === true && defaultAppleStore.check(forge(nowSec(), RAND)) === false);
  check('[R] ไม่มีโค้ดอ่าน JWT_SECRET เพื่อเซ็น nonce (กุญแจแยกกัน)', !/jwtSecret|JWT_SECRET/.test(require('fs').readFileSync(ROOT + '/server/src/auth/appleNonceStore.js', 'utf8').split('\n').filter((l) => !l.trim().startsWith('//')).join('\n')));

  // ── Bearer / token ────────────────────────────────────────────────────────
  section('Bearer token — อ่านจาก header เท่านั้น (MA-4)');
  check('"Bearer <t>" → t', readBearerToken('Bearer abc.def.ghi') === 'abc.def.ghi');
  check('scheme ไม่สนตัวพิมพ์ ("bearer <t>")', readBearerToken('bearer abc') === 'abc');
  for (const [why, h] of [['Basic', 'Basic abc'], ['ไม่มี scheme', 'abc.def'], ['Bearer ไม่มี token', 'Bearer'], ['Bearer ตามด้วยช่องว่าง', 'Bearer   '], ['token สองก้อน', 'Bearer a b'], ['ไม่มี header', undefined], ['เป็นรูป cookie', 'fbs_session=abc'], ['ไม่ใช่สตริง', 123]]) {
    check(`ไม่ใช่ Bearer ที่ใช้ได้ → null: ${why}`, readBearerToken(h) === null);
  }
  const member = signAuthToken({ id: 7, token_version: 3 });
  const claims = verifyAuthToken(member);
  check('JWT มี sub · tv · iss · และ claim kind', claims && claims.sub === '7' && claims.tv === 3 && claims.iss === 'football-blacksheep' && claims.kind === 'member', JSON.stringify(claims));
  check('บัญชี guest → claim kind=guest (ใช้ฝั่ง UI เท่านั้น)', verifyAuthToken(signAuthToken({ id: 8, token_version: 0, account_kind: 'guest' })).kind === 'guest');
  check('token ปลอมลายเซ็น → null', verifyAuthToken(jwt.sign({ sub: '7', tv: 3 }, 'another-secret-another-secret-0000', { issuer: 'football-blacksheep' })) === null);
  check('token หมดอายุ → null', verifyAuthToken(jwt.sign({ sub: '7', tv: 3, exp: now() - 10 }, env.jwtSecret, { issuer: 'football-blacksheep' })) === null);
  check('token ของ issuer อื่น → null', verifyAuthToken(jwt.sign({ sub: '7', tv: 3 }, env.jwtSecret, { issuer: 'someone-else' })) === null);
  check('alg อื่นนอกจาก HS256 (HS512) → null', verifyAuthToken(jwt.sign({ sub: '7', tv: 3 }, env.jwtSecret, { issuer: 'football-blacksheep', algorithm: 'HS512' })) === null);
  check('alg none → null', verifyAuthToken(`${Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url')}.${Buffer.from(JSON.stringify({ sub: '7', tv: 3, iss: 'football-blacksheep' })).toString('base64url')}.`) === null);
  const tokensModule = require(ROOT + '/server/src/auth/tokens');
  check('เส้นทาง cookie ถูกถอดจากโมดูล token ทั้งชุด', !['AUTH_COOKIE', 'cookieOptions', 'setAuthCookie', 'clearAuthCookie', 'readAuthCookieFromHeader'].some((k) => k in tokensModule), Object.keys(tokensModule).join(','));

  // ── validator ─────────────────────────────────────────────────────────────
  section('validator ของ /api/auth/google · /api/auth/apple');
  check('Google: ต้องส่ง idToken', (await rejects(async () => parseGoogleLogin({}))).statusCode === 400);
  check('Google: field เก่าของเว็บ "credential" ไม่ถูกรับแล้ว', (await rejects(async () => parseGoogleLogin({ credential: 'x' }))).statusCode === 400);
  check('Google: idToken → คืนค่าที่ trim แล้ว · guestToken ผ่านมาเป็นสตริง (trim) ให้ authService ตัดสิน (T-1403)', JSON.stringify(parseGoogleLogin({ idToken: ' abc ', guestToken: ' g ' })) === JSON.stringify({ idToken: 'abc', guestToken: 'g' }));
  check('Google/Apple: guestToken ที่ไม่ใช่สตริง/ว่าง/ยาวเกิน → null ไม่ throw (GA-7: ไม่ล้ม login)',
    [undefined, null, 5, {}, [], '  ', 'a'.repeat(8193)].every((v) => parseGoogleLogin({ idToken: 'abc', guestToken: v }).guestToken === null && parseAppleLogin({ identityToken: 't', rawNonce: 'n', guestToken: v }).guestToken === null));
  check('Apple: ต้องมีทั้ง identityToken และ rawNonce', (await rejects(async () => parseAppleLogin({ identityToken: 't' }))).statusCode === 400 && (await rejects(async () => parseAppleLogin({ rawNonce: 'n' }))).statusCode === 400);
  check('Apple: rawNonce ไม่ถูก trim (ใช้ hash แบบไบต์ต่อไบต์)', parseAppleLogin({ identityToken: 't', rawNonce: ' n ' }).rawNonce === ' n ');
  check('Apple: fullName เป็นสตริง/อ็อบเจ็กต์ก็ได้', parseFullName('สมชาย ใจดี') === 'สมชาย ใจดี' && parseFullName({ givenName: 'สมชาย', familyName: 'ใจดี' }) === 'สมชาย ใจดี');
  check('Apple: fullName ที่ไม่ใช่ชื่อ/ยาวเกิน → null (ล็อกอินไม่ล้มเพราะชื่อ)', parseFullName(undefined) === null && parseFullName({}) === null && parseFullName('x'.repeat(101)) === null && parseFullName(42) === null);
  check('Apple: อักขระควบคุมในชื่อถูกตัด', parseFullName('ก\nข') === 'ก ข');

  console.log(`\nรวม: ${pass} ผ่าน / ${fail} ไม่ผ่าน`);
  process.exit(fail === 0 ? 0 : 1);
})().catch((e) => {
  console.error('ล้มระหว่างเทสต์:', e);
  process.exit(1);
});

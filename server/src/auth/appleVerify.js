const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { env } = require('../config/env');
const { UnauthorizedError } = require('../shared/errors');
const { safeCompare } = require('../game/random');
const logger = require('../shared/logger');

// Sign in with Apple — ตรวจ identity token ที่ expo-apple-authentication ได้จากเครื่อง (design.md MA-8 · plan.md T-1306)
//
// ตรวจตามเอกสาร "Verifying a user" ของ Apple: ลายเซ็น (JWKS ของ Apple) · iss · aud · exp · nonce
//   - iss ต้องเป็น https://appleid.apple.com
//   - aud ต้องเป็น bundle id ของแอป (APPLE_BUNDLE_ID) — แอป native ใช้ bundle id เป็น client_id
//   - nonce ใน token ต้องเท่ากับ sha256(rawNonce) แบบ hex — client ส่งค่า hash ให้ Apple แล้วส่ง rawNonce มาให้ server
//     (กัน replay ของ token ที่ถูกขโมย: ผู้โจมตีไม่รู้ rawNonce ของ session นี้)
//   - sub = apple_id (ตัวตนเดียวที่ใช้จับคู่บัญชี) · ห้ามจับคู่ด้วยอีเมลเด็ดขาด (MA-9) — Apple ให้อีเมลแค่ครั้งแรกและอาจเป็น relay
//
// URL ของ JWKS ตรึงในโค้ด ไม่รับจาก token/คำขอ (กัน SSRF) · token ใดก็ตามที่ไม่ผ่านตอบข้อความเดียวกัน (ไม่บอกว่าผิดข้อไหน)

const APPLE_ISSUER = 'https://appleid.apple.com';
const APPLE_JWKS_URL = 'https://appleid.apple.com/auth/keys';
const JWKS_TTL_MS = 60 * 60 * 1000; // แคชชุดคีย์ 1 ชั่วโมง
const JWKS_MIN_REFETCH_MS = 60 * 1000; // kid ที่ไม่รู้จัก → ดึงใหม่ได้ไม่ถี่กว่านาทีละครั้ง (กันคนยิง kid มั่วให้ server ยิง Apple ถล่ม)
const JWKS_FETCH_TIMEOUT_MS = 5000;
const MAX_TOKEN_LENGTH = 8192;

const FAIL_MESSAGE = 'ยืนยันตัวตนกับ Apple ไม่สำเร็จ';

/** @typedef {{ kid?: string, kty?: string, alg?: string, use?: string, n?: string, e?: string }} Jwk */

async function fetchAppleJwks() {
  const res = await fetch(APPLE_JWKS_URL, { signal: AbortSignal.timeout(JWKS_FETCH_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`JWKS ของ Apple ตอบ ${res.status}`);
  const body = await res.json();
  if (!body || !Array.isArray(body.keys)) throw new Error('รูปแบบ JWKS ของ Apple ไม่ถูกต้อง');
  return body.keys;
}

/**
 * ตัวตรวจ identity token — แยกเป็น factory เพื่อให้เทสต์ฉีดตัวดึง JWKS ของตัวเองได้ (ไม่ต้องต่อเน็ต)
 * @param {{ fetchKeys?: () => Promise<Jwk[]>, now?: () => number, bundleId?: () => string }} [deps]
 */
function createAppleVerifier({ fetchKeys = fetchAppleJwks, now = Date.now, bundleId = () => env.apple.bundleId } = {}) {
  /** @type {{ keys: Jwk[], fetchedAt: number } | null} */
  let cache = null;
  let lastRefetchAt = 0;

  async function loadKeys(force) {
    const t = now();
    const fresh = cache && t - cache.fetchedAt < JWKS_TTL_MS;
    if (fresh && !force) return cache.keys;
    if (force && cache && t - lastRefetchAt < JWKS_MIN_REFETCH_MS) return cache.keys;
    lastRefetchAt = t;
    try {
      const keys = await fetchKeys();
      cache = { keys, fetchedAt: t };
      return keys;
    } catch (err) {
      // ดึงใหม่ไม่ได้: ใช้ชุดเดิมที่แคชไว้ต่อ (ถ้ามี) ดีกว่าให้ผู้ใช้ล็อกอินไม่ได้ทั้งระบบเพราะ Apple สะดุดชั่วคราว
      if (cache) return cache.keys;
      throw err;
    }
  }

  async function findKey(kid) {
    let keys = await loadKeys(false);
    let jwk = keys.find((k) => k.kid === kid);
    if (!jwk) {
      keys = await loadKeys(true); // Apple หมุนคีย์ → kid ใหม่ยังไม่อยู่ในแคช
      jwk = keys.find((k) => k.kid === kid);
    }
    return jwk || null;
  }

  /**
   * @param {{ identityToken: string, rawNonce: string }} input
   * @returns {Promise<{ appleId: string, email: string | null }>}
   */
  async function verifyAppleIdentityToken({ identityToken, rawNonce }) {
    const expectedAudience = bundleId();
    if (!expectedAudience) throw new UnauthorizedError('ระบบสมาชิกยังไม่พร้อมใช้งาน (ยังไม่ได้ตั้ง APPLE_BUNDLE_ID)');
    try {
      if (typeof identityToken !== 'string' || identityToken.length === 0 || identityToken.length > MAX_TOKEN_LENGTH) {
        throw new Error('identityToken ไม่ถูกต้อง');
      }
      if (typeof rawNonce !== 'string' || rawNonce.length === 0) throw new Error('ไม่มี rawNonce');

      const decoded = jwt.decode(identityToken, { complete: true });
      const header = decoded && typeof decoded === 'object' ? decoded.header : null;
      // ล็อก alg ที่ RS256 เท่านั้น — ไม่ปล่อยให้ header ของ token เลือก alg เอง (alg=none / HS256 กับกุญแจสาธารณะ)
      if (!header || header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) throw new Error('header ไม่ถูกต้อง');

      const jwk = await findKey(header.kid);
      if (!jwk) throw new Error('ไม่รู้จัก kid');
      const publicKey = crypto.createPublicKey({ key: /** @type {any} */ (jwk), format: 'jwk' });

      // jsonwebtoken ตรวจลายเซ็น + exp + nbf + iss + aud ให้ (ค่าไม่ตรง/หมดอายุ = โยน)
      const claims = /** @type {Record<string, any>} */ (jwt.verify(identityToken, publicKey, {
        algorithms: ['RS256'],
        issuer: APPLE_ISSUER,
        audience: expectedAudience,
      }));

      const expectedNonce = crypto.createHash('sha256').update(rawNonce, 'utf8').digest('hex');
      if (typeof claims.nonce !== 'string' || !safeCompare(claims.nonce.toLowerCase(), expectedNonce)) throw new Error('nonce ไม่ตรง');
      if (typeof claims.sub !== 'string' || !claims.sub) throw new Error('ไม่มี sub');

      // email มีแค่ครั้งแรก และอาจเป็นที่อยู่ relay · ไม่ใช้จับคู่บัญชี (MA-9) แค่เก็บไว้แสดงให้เจ้าตัวเห็นในจอบัญชี
      const email = typeof claims.email === 'string' && claims.email ? claims.email : null;
      return { appleId: claims.sub, email };
    } catch (err) {
      if (err instanceof UnauthorizedError) throw err;
      // เหตุผลจริงลง log ฝั่ง server เท่านั้น (ไม่มีตัว token) — ผู้เรียกได้ข้อความเดียวกันทุกกรณี
      logger.warn(`ตรวจ identity token ของ Apple ไม่ผ่าน: ${err.message}`);
      throw new UnauthorizedError(FAIL_MESSAGE);
    }
  }

  return { verifyAppleIdentityToken };
}

// ตัวดึง JWKS ของตัวตรวจค่าตั้งต้น — เป็นอ็อบเจ็กต์เพื่อให้เทสต์ระดับ API (tests/auth-bearer.test.js) สลับเป็นชุดคีย์ของเทสต์ได้โดยไม่ต่อเน็ต
// (โค้ด production ไม่แตะค่านี้)
const jwksSource = { fetch: fetchAppleJwks };

const defaultVerifier = createAppleVerifier({ fetchKeys: () => jwksSource.fetch() });
// หน้าเว็บขอลบบัญชี (design.md WD-2) — audience ของ token จากเว็บคือ Services ID ไม่ใช่ bundle id ของแอป
const webVerifier = createAppleVerifier({ fetchKeys: () => jwksSource.fetch(), bundleId: () => env.deletionWeb.appleServicesId });

module.exports = {
  APPLE_ISSUER,
  APPLE_JWKS_URL,
  jwksSource,
  createAppleVerifier,
  verifyAppleIdentityToken: defaultVerifier.verifyAppleIdentityToken,
  verifyAppleWebIdentityToken: webVerifier.verifyAppleIdentityToken,
};

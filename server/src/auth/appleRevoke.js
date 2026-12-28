const jwt = require('jsonwebtoken');
const { env } = require('../config/env');
const logger = require('../shared/logger');

// ยกเลิกสิทธิ์ Sign in with Apple ตอนผู้ใช้ขอลบบัญชี (design.md DL-4 · ST-4)
// ตามเอกสาร Apple (อ่าน 2026-12-27): "Generate and validate tokens" · "Revoke tokens" · "Creating a client secret"
//   1. แลก authorization code (ใช้ครั้งเดียว อายุ 5 นาที) ที่ /auth/token → ได้ refresh_token
//   2. เรียก /auth/revoke ด้วย token นั้น (สำเร็จ = 200 ไม่มี body)
//   client_secret = JWT ES256 · header kid · iss = Team ID · sub = client_id · aud = https://appleid.apple.com
// **ไม่เก็บ token ของ Apple ที่ไหนเลย** · ไม่สำเร็จ = การลบยังเดินต่อ (คืน false + log + ตัวนับ) ห้ามโยน error

const TOKEN_URL = 'https://appleid.apple.com/auth/token';
const REVOKE_URL = 'https://appleid.apple.com/auth/revoke';
const TIMEOUT_MS = 5000;
const CLIENT_SECRET_TTL_SECONDS = 5 * 60; // สร้างใหม่ทุกครั้ง ไม่ต้องอายุยาว (Apple ยอมสูงสุด 6 เดือน)

// เป็นอ็อบเจ็กต์เพื่อให้เทสต์สลับตัวส่งได้โดยไม่ต่อเน็ต (แบบ jwksSource ของ appleVerify)
const appleHttp = {
  async post(url, params) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(params).toString(),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const text = await res.text();
    let body = null;
    try { body = JSON.parse(text); } catch { /* revoke สำเร็จไม่มี body */ }
    return { status: res.status, body };
  },
};

// จำนวนครั้งที่ revoke ไม่สำเร็จ — นับในหน่วยความจำ (schema ที่ยืนยันไม่มีที่เก็บ) เริ่มนับใหม่เมื่อ server รีสตาร์ท
let failures = 0;
const failureCount = () => failures;

function clientSecret(clientId) {
  return jwt.sign({}, env.apple.privateKey, {
    algorithm: 'ES256',
    keyid: env.apple.keyId,
    issuer: env.apple.teamId,
    subject: clientId,
    audience: 'https://appleid.apple.com',
    expiresIn: CLIENT_SECRET_TTL_SECONDS,
  });
}

/**
 * @param {{ code: string, appleId: string, clientId: string, redirectUri?: string }} input
 *   appleId = `sub` ของบัญชีที่กำลังลบ — code ที่เป็นของ Apple ID อื่นไม่ถูกใช้ revoke · redirectUri เฉพาะ code จากหน้าเว็บ
 * @returns {Promise<boolean>}
 */
async function revokeAppleAuthorization({ code, appleId, clientId, redirectUri }) {
  try {
    if (!env.apple.teamId || !env.apple.keyId || !env.apple.privateKey || !clientId) throw new Error('not_configured');
    if (!code) throw new Error('no_code');
    const credentials = { client_id: clientId, client_secret: clientSecret(clientId) };
    const token = await appleHttp.post(TOKEN_URL, {
      ...credentials,
      code,
      grant_type: 'authorization_code',
      ...(redirectUri ? { redirect_uri: redirectUri } : {}),
    });
    if (token.status !== 200) throw new Error(`token_${token.status}_${token.body?.error || ''}`);
    // id_token มาจาก Apple โดยตรงผ่าน TLS ในคำตอบของคำขอที่เราเซ็นเอง — อ่านเพื่อเทียบ sub เท่านั้น
    const claims = /** @type {any} */ (jwt.decode(token.body?.id_token || ''));
    if (claims?.sub !== appleId) throw new Error('sub_mismatch');
    const refresh = token.body.refresh_token;
    const value = refresh || token.body.access_token;
    if (!value) throw new Error('no_token');
    const revoked = await appleHttp.post(REVOKE_URL, {
      ...credentials,
      token: value,
      token_type_hint: refresh ? 'refresh_token' : 'access_token',
    });
    if (revoked.status !== 200) throw new Error(`revoke_${revoked.status}_${revoked.body?.error || ''}`);
    return true;
  } catch (err) {
    failures += 1;
    logger.error(`apple_revoke_failed: ${err.message}`);
    return false;
  }
}

module.exports = { TOKEN_URL, REVOKE_URL, appleHttp, failureCount, revokeAppleAuthorization };

const jwt = require('jsonwebtoken');
const { env } = require('../config/env');
const { UnauthorizedError } = require('../shared/errors');

// auth เป็น Bearer token ใน header `Authorization: Bearer <token>` (design.md MA-4 · เลิก cookie แล้ว)
// ทุกเส้น login คืน { token, user } · client เก็บ token เอง (สมาชิก = expo-secure-store · guest = AsyncStorage — MA-5)

// claim `kind` (guest/member) มีไว้ให้ฝั่ง UI เลือกจอเท่านั้น — **ด่านสิทธิ์ห้ามอ่าน claim นี้** ต้องอ่าน account_kind จากฐานเสมอ
// (design.md MA-4: token อายุ 30 วัน บัญชี guest อาจถูกอัปเกรดเป็นสมาชิกไปแล้ว claim จึงเก่าได้)
function signAuthToken(user) {
  if (!env.jwtSecret) throw new UnauthorizedError('ระบบสมาชิกยังไม่พร้อมใช้งาน (ยังไม่ได้ตั้ง JWT_SECRET)');
  // tv = token_version — ถ้าฝั่ง DB เพิ่มเลขนี้ token เก่าทุกใบใช้ไม่ได้ทันที
  return jwt.sign(
    { sub: String(user.id), tv: user.token_version, kind: user.account_kind === 'guest' ? 'guest' : 'member' },
    env.jwtSecret,
    { expiresIn: env.jwtTtlSeconds, issuer: 'football-blacksheep' }
  );
}

function verifyAuthToken(token) {
  if (!env.jwtSecret || !token) return null;
  try {
    // ล็อก algorithm ไว้ที่ HS256 — ไม่ให้ header ของ token เลือก alg เอง
    return jwt.verify(token, env.jwtSecret, { issuer: 'football-blacksheep', algorithms: ['HS256'] });
  } catch {
    return null; // token หมดอายุ/ปลอม/ถูกแก้ — ถือว่าไม่ได้ล็อกอิน ไม่ต้องแยกสาเหตุให้ผู้ใช้รู้
  }
}

// ดึง token จาก header `Authorization: Bearer <token>` — รูปแบบอื่น (Basic · ไม่มี scheme · token ว่าง) ได้ null
function readBearerToken(authorizationHeader) {
  if (typeof authorizationHeader !== 'string') return null;
  const match = /^Bearer[ \t]+(\S+)$/i.exec(authorizationHeader.trim());
  return match ? match[1] : null;
}

module.exports = { signAuthToken, verifyAuthToken, readBearerToken };

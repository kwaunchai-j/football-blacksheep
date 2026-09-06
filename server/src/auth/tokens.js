const jwt = require('jsonwebtoken');
const { env } = require('../config/env');
const { UnauthorizedError } = require('../shared/errors');

// ชื่อ cookie ที่เก็บ session — httpOnly ทำให้ JavaScript ฝั่งหน้าเว็บอ่านไม่ได้
// (ต่างจากเก็บ token ใน localStorage ที่ XSS ตัวเดียวก็ขโมย session ได้ทั้งเว็บ)
const AUTH_COOKIE = 'fbs_session';

function signAuthToken(user) {
  if (!env.jwtSecret) throw new UnauthorizedError('ระบบสมาชิกยังไม่พร้อมใช้งาน (ยังไม่ได้ตั้ง JWT_SECRET)');
  // tv = token_version — ถ้าฝั่ง DB เพิ่มเลขนี้ token เก่าทุกใบใช้ไม่ได้ทันที
  return jwt.sign({ sub: String(user.id), tv: user.token_version }, env.jwtSecret, {
    expiresIn: env.jwtTtlSeconds,
    issuer: 'football-blacksheep',
  });
}

function verifyAuthToken(token) {
  if (!env.jwtSecret || !token) return null;
  try {
    return jwt.verify(token, env.jwtSecret, { issuer: 'football-blacksheep' });
  } catch {
    return null; // token หมดอายุ/ปลอม/ถูกแก้ — ถือว่าไม่ได้ล็อกอิน ไม่ต้องแยกสาเหตุให้ผู้ใช้รู้
  }
}

function cookieOptions() {
  return {
    httpOnly: true,
    // 'lax' ทำให้ cookie ยังติดไปตอนผู้ใช้ถูก redirect กลับจากหน้าจ่ายเงินของ Omise
    // แต่ยังกัน CSRF จากฟอร์ม POST ข้ามเว็บได้
    sameSite: 'lax',
    secure: env.cookieSecure,
    maxAge: env.jwtTtlSeconds * 1000,
    path: '/',
  };
}

function setAuthCookie(res, token) {
  res.cookie(AUTH_COOKIE, token, cookieOptions());
}

function clearAuthCookie(res) {
  res.clearCookie(AUTH_COOKIE, { ...cookieOptions(), maxAge: undefined });
}

// ดึง cookie จาก header ดิบ ใช้ตอน handshake ของ socket.io ที่ไม่ได้ผ่าน middleware ของ express
function readAuthCookieFromHeader(cookieHeader) {
  if (!cookieHeader) return null;
  for (const part of String(cookieHeader).split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    if (part.slice(0, index).trim() === AUTH_COOKIE) {
      return decodeURIComponent(part.slice(index + 1).trim());
    }
  }
  return null;
}

module.exports = {
  AUTH_COOKIE,
  signAuthToken,
  verifyAuthToken,
  setAuthCookie,
  clearAuthCookie,
  readAuthCookieFromHeader,
};

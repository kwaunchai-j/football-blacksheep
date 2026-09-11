const { OAuth2Client } = require('google-auth-library');
const { env } = require('../config/env');
const { UnauthorizedError } = require('../shared/errors');

const client = new OAuth2Client(env.googleClientId);

// ตรวจ ID token ที่ Google Identity Services ส่งมาจาก client (ปุ่ม Sign in with Google)
// verifyIdToken เช็คลายเซ็นกับ audience (ต้องตรงกับ GOOGLE_CLIENT_ID) และวันหมดอายุให้เอง
async function verifyGoogleCredential(credential) {
  if (!env.googleClientId) throw new UnauthorizedError('ระบบสมาชิกยังไม่พร้อมใช้งาน (ยังไม่ได้ตั้ง GOOGLE_CLIENT_ID)');
  try {
    const ticket = await client.verifyIdToken({ idToken: credential, audience: env.googleClientId });
    const payload = ticket.getPayload();
    // picture = URL รูปโปรไฟล์ Google (โฮสต์ที่ googleusercontent.com) — เป็น optional claim
    // บัญชีที่ตั้งค่าความเป็นส่วนตัวไว้ หรือไม่เคยตั้งรูป จะไม่มี claim นี้มาเลย จึงต้องรับ undefined ได้เสมอ
    return {
      googleId: payload.sub,
      email: payload.email,
      displayName: payload.name || payload.email,
      picture: payload.picture || null,
    };
  } catch {
    throw new UnauthorizedError('ยืนยันตัวตนกับ Google ไม่สำเร็จ');
  }
}

module.exports = { verifyGoogleCredential };

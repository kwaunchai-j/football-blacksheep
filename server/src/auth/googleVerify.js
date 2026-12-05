const { OAuth2Client } = require('google-auth-library');
const { env } = require('../config/env');
const { UnauthorizedError } = require('../shared/errors');

// ไม่ผูก client ID กับ constructor — audience ส่งตอน verify เป็นรายการจาก env (GOOGLE_CLIENT_IDS)
const client = new OAuth2Client();

// ตรวจ ID token ที่แอปได้จาก native Google Sign-In (design.md MA-7 · plan.md T-1305)
// ตามเอกสาร "Verify the Google ID token on your server" ของ Google: ตรวจลายเซ็นด้วยคีย์สาธารณะของ Google ·
// `aud` ต้องเท่ากับ "หนึ่งใน client ID ของแอปเรา" (กัน token ที่ออกให้แอปอื่นถูกเอามาใช้กับ server เรา) ·
// `iss` เป็น accounts.google.com หรือ https://accounts.google.com · `exp` ยังไม่หมดอายุ
// verifyIdToken ของ google-auth-library ตรวจครบทั้งสี่ข้อให้ และรับ audience เป็นรายการได้ (iOS กับ Android ใช้ client ID คนละตัว)
// identity ที่ใช้จับคู่บัญชีคือ `sub` เท่านั้น — อีเมลเปลี่ยนได้และไม่ใช้จับคู่ (MA-9)
async function verifyGoogleCredential(idToken) {
  if (env.googleClientIds.length === 0) {
    throw new UnauthorizedError('ระบบสมาชิกยังไม่พร้อมใช้งาน (ยังไม่ได้ตั้ง GOOGLE_CLIENT_IDS)');
  }
  try {
    const ticket = await client.verifyIdToken({ idToken, audience: env.googleClientIds });
    const payload = ticket.getPayload();
    if (!payload?.sub) throw new Error('ไม่มี sub');
    // claim `picture` ของ Google ไม่ถูกอ่านโดยเจตนา — ระบบเลิกใช้รูปจากบัญชี Google ทั้งหมด (design.md AV-2)
    return {
      googleId: payload.sub,
      email: payload.email || null,
      displayName: payload.name || payload.email || null,
    };
  } catch {
    throw new UnauthorizedError('ยืนยันตัวตนกับ Google ไม่สำเร็จ');
  }
}

module.exports = { verifyGoogleCredential, googleClient: client };

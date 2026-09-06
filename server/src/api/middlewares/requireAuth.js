const authService = require('../../auth/authService');
const { AUTH_COOKIE, verifyAuthToken } = require('../../auth/tokens');
const { UnauthorizedError } = require('../../shared/errors');

// อ่าน session จาก cookie แล้วแปะ req.user ให้ (ไม่พบก็ปล่อยผ่านเป็น null)
// ใช้กับ endpoint ที่แสดงผลต่างกันระหว่างล็อกอินกับไม่ล็อกอิน
async function attachUser(req, res, next) {
  try {
    const claims = verifyAuthToken(req.cookies?.[AUTH_COOKIE]);
    req.user = claims ? await authService.resolveUserFromClaims(claims) : null;
    return next();
  } catch (err) {
    return next(err);
  }
}

// บังคับว่าต้องล็อกอิน — ต้องวางหลัง attachUser เสมอ
function requireAuth(req, res, next) {
  if (!req.user) return next(new UnauthorizedError('กรุณาเข้าสู่ระบบก่อน'));
  return next();
}

module.exports = { attachUser, requireAuth };

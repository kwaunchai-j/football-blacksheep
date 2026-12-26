const authService = require('../../auth/authService');
const { readBearerToken, verifyAuthToken } = require('../../auth/tokens');
const { UnauthorizedError } = require('../../shared/errors');

// ด่านยืนยันตัวตนของ REST ทุกเส้นที่ไม่อยู่ในรายการยกเว้นของ design.md MA-11
// อ่าน token จาก header `Authorization: Bearer <token>` เท่านั้น (ไม่มี cookie แล้ว — MA-4) แล้วเทียบกับฐานทุกครั้ง:
// token ปลอม/หมดอายุ · token_version เก่า · guest ที่ถูกรวม → 401 เหมือนกันหมด (ไม่บอกว่าผิดเพราะอะไร)
// ข้อยกเว้นเดียว: บัญชีถูกปิด → 401 code ACCOUNT_DISABLED ให้แอปบอกผู้ใช้ได้ (design.md MA-18 · ลำดับเช็กอยู่ที่ authService.authenticateClaims)
// สำเร็จ → แปะ req.user (แถวจากฐาน รวม account_kind) ให้ controller · ไม่มี token → 401 ทันที ไม่มี "ปล่อยผ่านเป็น guest" อีกแล้ว
//
// ตัวนี้แค่บอกว่า "มี token ที่ใช้ได้" — **ไม่ได้แปลว่าเป็นสมาชิก**: บัญชี guest ผ่านด่านนี้เช่นกัน
// ด่านสิทธิ์ของสมาชิกต้องเช็ก req.user.account_kind แยกต่างหาก (design.md GA-4 · R-16 · security.md #24 — งาน T-1402)
// ฐานล่ม/ข้อผิดพลาดภายในระหว่างค้นบัญชี **ต้องเป็น 5xx ไม่ใช่ 401** (security.md #46 — แอปล้าง token เมื่อได้ 401) —
// ส่ง err ต่อให้ errorHandler (ไม่ใช่ AppError → 500 ข้อความกลาง) ห้ามจับแล้วแปลงเป็น UnauthorizedError
async function requireAuth(req, res, next) {
  try {
    const claims = verifyAuthToken(readBearerToken(req.get('authorization')));
    const user = claims ? await authService.authenticateClaims(claims) : null;
    if (!user) return next(new UnauthorizedError('กรุณาเข้าสู่ระบบก่อน'));
    req.user = user;
    return next();
  } catch (err) {
    return next(err);
  }
}

module.exports = { requireAuth };

const { env } = require('../../config/env');
const { safeCompare } = require('../../game/random');
const { AppError, UnauthorizedError } = require('../../shared/errors');

// ป้องกันทุก endpoint ที่หน้าแอดมินใช้ ด้วย shared secret ในเฮดเดอร์ x-admin-key
// ใช้ safeCompare (constant-time) แทน !== เพราะการเทียบสตริงแบบปกติจะหยุดทันทีที่เจอตัวอักษรต่าง
// ทำให้เดาคีย์ทีละตัวจากเวลาที่ใช้ตอบกลับได้ (timing attack)
function requireAdmin(req, res, next) {
  if (!env.adminKey) {
    return next(new AppError('เซิร์ฟเวอร์ยังไม่ได้กำหนด ADMIN_KEY', 500));
  }
  if (!safeCompare(req.get('x-admin-key'), env.adminKey)) {
    return next(new UnauthorizedError('ไม่มีสิทธิ์เข้าถึงส่วนนี้'));
  }
  return next();
}

module.exports = requireAdmin;

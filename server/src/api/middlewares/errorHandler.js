const logger = require('../../shared/logger');
const { NotFoundError } = require('../../shared/errors');

function notFoundHandler(req, res, next) {
  next(new NotFoundError(`ไม่พบ endpoint ${req.method} ${req.originalUrl}`));
}

// จุดเดียวที่แปลง error เป็น HTTP response — controller แค่โยน error ออกมาก็พอ
// eslint-disable-next-line no-unused-vars -- express ดูจากจำนวน argument ว่านี่คือ error middleware
function errorHandler(err, req, res, next) {
  // คำขอเสียที่ express/body-parser ตรวจเจอเอง ติด status 4xx มาแล้ว: URL ถอดรหัสไม่ได้ เช่น /images/% (URIError จาก router)
  // · JSON พัง/ใหญ่เกิน (body-parser ตั้ง expose)
  // → ตอบตามนั้นด้วยข้อความกลาง ไม่ใช่ 500 + stack ใน log (security #58 · review #102)
  const clientError = !err.isAppError && (err.expose === true || err instanceof URIError) && err.status >= 400 && err.status < 500;
  const statusCode = err.isAppError ? err.statusCode : clientError ? err.status : 500;
  const detail = err.cause ? `${err.message} (${err.cause.message})` : err.message;

  if (statusCode >= 500) {
    logger.error(`${req.method} ${req.originalUrl} ->`, detail, err.cause?.stack || err.stack);
  } else {
    logger.warn(`${req.method} ${req.originalUrl} ->`, detail);
  }

  // code ออกไปเฉพาะ error ที่ประกาศ exposeCode (ForbiddenError ที่ใส่ code — GA-12) · error อื่นที่มี .code ภายใน (เช่น INSUFFICIENT_COINS) ไม่เปลี่ยนรูป body เดิม
  // details = ข้อมูลประกอบ code ที่ตั้งใจให้ client เห็น (DL-3: deletionDueAt · cancelToken) — ไม่ถูกเขียนลง log
  const code = err.isAppError && err.exposeCode ? { code: err.code, ...err.details } : {};
  res.status(statusCode).json({ error: err.isAppError ? err.message : clientError ? 'คำขอไม่ถูกต้อง' : 'เกิดข้อผิดพลาดภายในระบบ', ...code });
}

module.exports = { notFoundHandler, errorHandler };

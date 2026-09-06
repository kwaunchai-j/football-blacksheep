const logger = require('../../shared/logger');
const { NotFoundError } = require('../../shared/errors');

function notFoundHandler(req, res, next) {
  next(new NotFoundError(`ไม่พบ endpoint ${req.method} ${req.originalUrl}`));
}

// จุดเดียวที่แปลง error เป็น HTTP response — controller แค่โยน error ออกมาก็พอ
// eslint-disable-next-line no-unused-vars -- express ดูจากจำนวน argument ว่านี่คือ error middleware
function errorHandler(err, req, res, next) {
  const statusCode = err.isAppError ? err.statusCode : 500;
  const detail = err.cause ? `${err.message} (${err.cause.message})` : err.message;

  if (statusCode >= 500) {
    logger.error(`${req.method} ${req.originalUrl} ->`, detail, err.cause?.stack || err.stack);
  } else {
    logger.warn(`${req.method} ${req.originalUrl} ->`, detail);
  }

  res.status(statusCode).json({ error: err.isAppError ? err.message : 'เกิดข้อผิดพลาดภายในระบบ' });
}

module.exports = { notFoundHandler, errorHandler };

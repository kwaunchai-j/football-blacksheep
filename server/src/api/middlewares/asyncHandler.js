const { AppError } = require('../../shared/errors');

// ครอบ controller ที่เป็น async ให้ error ทุกตัววิ่งไปที่ errorHandler เสมอ (ไม่ต้องเขียน try/catch ซ้ำทุกตัว)
// failureMessage = ข้อความภาษาไทยที่จะตอบกลับ ถ้าเจอ error ที่ไม่ได้ตั้งใจโยน (เช่น ฐานข้อมูลล่ม)
function asyncHandler(handler, failureMessage) {
  return (req, res, next) =>
    Promise.resolve(handler(req, res, next)).catch((err) => {
      if (failureMessage && !err.isAppError) {
        const wrapped = new AppError(failureMessage, 500);
        wrapped.cause = err;
        return next(wrapped);
      }
      return next(err);
    });
}

module.exports = asyncHandler;

// error ที่ "ตั้งใจโยน" ทั้งหมดของฝั่ง server สืบทอดจาก AppError
// ทำให้ชั้น transport (REST/Socket.IO) แยกออกได้ว่าอะไรคือความผิดของผู้ใช้ (ส่งข้อความกลับไปตรงๆ ได้)
// กับอะไรคือ bug/ระบบพัง (ต้องซ่อนรายละเอียดแล้วตอบ 500)
class AppError extends Error {
  constructor(message, statusCode = 500) {
    super(message);
    this.name = new.target.name;
    this.statusCode = statusCode;
    this.isAppError = true;
    Error.captureStackTrace(this, new.target);
  }
}

class ValidationError extends AppError {
  constructor(message) {
    super(message, 400);
  }
}

class UnauthorizedError extends AppError {
  constructor(message) {
    super(message, 401);
  }
}

class NotFoundError extends AppError {
  constructor(message) {
    super(message, 404);
  }
}

class ForbiddenError extends AppError {
  constructor(message) {
    super(message, 403);
  }
}

// ความสามารถที่ปิดอยู่ในโหมดปล่อยนี้ (design.md RM-4) — ด่านชั้นข้อมูลใช้กันเส้นที่ลืมเช็ก features
class FeatureDisabledError extends AppError {
  constructor(message = 'ยังไม่เปิดในรุ่นนี้') {
    super(message, 403);
  }
}

class ConflictError extends AppError {
  constructor(message) {
    super(message, 409);
  }
}

class TooManyRequestsError extends AppError {
  constructor(message) {
    super(message, 429);
  }
}

// เหรียญไม่พอ — แยกออกมาเป็นชนิดของตัวเองเพราะ client ต้องรู้ว่าให้เด้งหน้าเติมเหรียญ
// (ไม่ใช่แค่โชว์ข้อความ error เฉยๆ) และ 402 สื่อความหมายนี้ตรงตัว
class InsufficientCoinsError extends AppError {
  /**
   * @param {string} message
   * @param {{ required?: number, balance?: number }} [details]
   */
  constructor(message, { required, balance } = {}) {
    super(message, 402);
    this.code = 'INSUFFICIENT_COINS';
    this.required = required;
    this.balance = balance;
  }
}

// กติกาเกมไม่อนุญาตให้ทำสิ่งนี้ตอนนี้ (ยังไม่ถึงตา, ห้องเต็ม, โหวตไปแล้ว ฯลฯ)
class GameError extends AppError {
  constructor(message) {
    super(message, 400);
  }
}

module.exports = {
  AppError,
  ValidationError,
  UnauthorizedError,
  ForbiddenError,
  FeatureDisabledError,
  NotFoundError,
  ConflictError,
  TooManyRequestsError,
  InsufficientCoinsError,
  GameError,
};

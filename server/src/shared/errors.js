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
  // code (ไม่บังคับ) ออกไปใน body เหมือน ForbiddenError — เช่น 'APPLE_REAUTH_REQUIRED' (design.md DL-1)
  constructor(message, code) {
    super(message, 400);
    if (code) {
      this.code = code;
      this.exposeCode = true;
    }
  }
}

class UnauthorizedError extends AppError {
  // code (ไม่บังคับ) ใส่ใน body ของ HTTP response เหมือน ForbiddenError — เช่น 'ACCOUNT_DISABLED' (design.md MA-18)
  constructor(message, code) {
    super(message, 401);
    if (code) {
      this.code = code;
      this.exposeCode = true;
    }
  }
}

class NotFoundError extends AppError {
  constructor(message) {
    super(message, 404);
  }
}

class ForbiddenError extends AppError {
  // code (ไม่บังคับ) = รหัสที่ client ใช้ตัดสินใจ — ถูกใส่ใน body ของ HTTP response ด้วย (errorHandler) เช่น 'ACCOUNT_DISABLED' (design.md GA-12)
  constructor(message, code) {
    super(message, 403);
    if (code) {
      this.code = code;
      this.exposeCode = true;
    }
  }
}

// บัญชีที่ถูกปิด (design.md GA-12 · MD-10) — code ให้แอปแยกจาก 403 อื่น
const ACCOUNT_DISABLED_MESSAGE = 'บัญชีนี้ถูกปิดการใช้งาน';
const ACCOUNT_DISABLED_CODE = 'ACCOUNT_DISABLED';

// ล็อกอินระหว่างรอลบ (design.md DL-3) — errorHandler ใส่ details ลง body ด้วย: { error, code, deletionDueAt, cancelToken }
class AccountDeletionPendingError extends ForbiddenError {
  /** @param {Date|string} deletionDueAt @param {string} cancelToken */
  constructor(deletionDueAt, cancelToken) {
    super('บัญชีนี้อยู่ระหว่างรอลบ ต้องยกเลิกการลบก่อนจึงจะใช้งานได้', 'ACCOUNT_DELETION_PENDING');
    this.details = { deletionDueAt, cancelToken };
  }
}

// ล็อกอินของบัญชีที่ถูกปิด (design.md DL-13) — body: { error, code, deletionToken } หรือ { error, code, deletionDueAt } เมื่อขอลบไว้แล้ว
class AccountDisabledError extends ForbiddenError {
  /** @param {{ deletionToken?: string, deletionDueAt?: Date|string }} details */
  constructor(details) {
    super(ACCOUNT_DISABLED_MESSAGE, ACCOUNT_DISABLED_CODE);
    this.details = details;
  }
}

// ยกเลิกการลบไม่ทันแล้ว (design.md DL-7)
class AccountDeletedError extends AppError {
  constructor() {
    super('บัญชีนี้ถูกลบแล้ว', 410);
    this.code = 'ACCOUNT_DELETED';
    this.exposeCode = true;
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
  ACCOUNT_DISABLED_MESSAGE,
  ACCOUNT_DISABLED_CODE,
  AccountDeletionPendingError,
  AccountDisabledError,
  AccountDeletedError,
  FeatureDisabledError,
  NotFoundError,
  ConflictError,
  TooManyRequestsError,
  InsufficientCoinsError,
  GameError,
};

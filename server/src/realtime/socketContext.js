const { GameError } = require('../shared/errors');
const { SERVER_EVENTS } = require('./events');
const logger = require('../shared/logger');
const { MAX_PID_LENGTH } = require('../game/constants');

// ครอบ handler ทุกตัวไม่ให้ error หลุดไปล้ม process — ผู้เล่นคนที่ทำ action ผิดจะได้ gameError กลับไปคนเดียว
function safeHandler(socket, fn) {
  return async (...args) => {
    try {
      await fn(...args);
    } catch (err) {
      if (!err.isAppError) logger.error('Socket handler error:', err);
      // error บางชนิด (เช่น InsufficientCoinsError) แนบ code/required/balance มาด้วย เพื่อให้ client
      // ตัดสินใจ UI ต่อได้ (เช่นเด้งหน้าเติมเหรียญ) ไม่ใช่แค่โชว์ข้อความเฉยๆ — ต้องส่งต่อไปด้วย ไม่ใช่แค่ message
      socket.emit(SERVER_EVENTS.GAME_ERROR, {
        message: err.message || 'เกิดข้อผิดพลาด',
        ...(err.code ? { code: err.code, required: err.required, balance: err.balance } : {}),
      });
    }
  };
}

// pid คือ session id ที่ client สุ่มเก็บไว้ใน localStorage เอง ใช้แทน socket.id
// เพื่อให้กลับเข้าที่นั่งเดิมในห้องได้หลังเน็ตหลุด/รีเฟรชหน้า (ดูฝั่ง client ใน client/src/socket.js)
// รับเฉพาะสตริง/ตัวเลข — object/array/ค่าอื่นให้ null (เดิม String(x) กับ object ที่ toString ผิดรูปโยน TypeError · review.md #117)
function plainText(value) {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return '';
}

function sanitizePid(pid) {
  const value = plainText(pid).trim();
  if (!value || value.length > MAX_PID_LENGTH) return null;
  if (value === 'skip') return null; // ค่าสงวนของการข้ามโหวต (blacksheepMode) — ถ้ามีผู้เล่นใช้เป็น pid โหวตที่ชี้เขาจะถูกนับเป็นข้ามโหวตและเอาออกไม่ได้
  return value;
}

function sanitizeRoomCode(code) {
  return plainText(code).trim().toUpperCase();
}

// ชั้นสุดท้ายกัน process ดับ (review.md #117): ครอบ listener ทุกตัวที่ลงทะเบียนผ่าน guardRegistration — throw แบบ sync (เช่น destructure payload null
// ในพารามิเตอร์) และ promise ที่ reject ถูกจับ+log ที่นี่ ไม่หลุดเป็น unhandled rejection · listener ที่จัดการ error เองอยู่แล้ว (safeHandler) ไม่ถึงชั้นนี้
// ไม่ใช้ process.on('unhandledRejection') — การกลืน error ทั้งระบบทำให้บั๊กที่ควรเห็นหายเงียบ
function guardListener(socket, event, listener) {
  const onError = (err) => {
    logger.error(`socket listener "${String(event)}" ล้มเหลว:`, err && err.stack ? err.stack : err);
    if (typeof event === 'string' && event !== 'disconnect') {
      try { socket.emit(SERVER_EVENTS.GAME_ERROR, { message: 'เกิดข้อผิดพลาด' }); } catch (_) { /* socket ปิดไปแล้ว */ }
    }
  };
  return function guarded(...args) {
    try {
      const result = listener.apply(this, args);
      if (result && typeof result.then === 'function') result.then(undefined, onError);
    } catch (err) {
      onError(err);
    }
  };
}

// ลงทะเบียน handler หลายชุดพร้อมกันโดยครอบ `socket.on` ทุกตัวด้วย guardListener — event ใหม่ที่เพิ่มภายหลังถูกครอบเองโดยไม่ต้องจำ
function guardRegistration(socket, register) {
  const rawOn = socket.on;
  socket.on = function guardedOn(event, listener) {
    return rawOn.call(this, event, typeof listener === 'function' ? guardListener(socket, event, listener) : listener);
  };
  try {
    register();
  } finally {
    delete socket.on; // คืนเป็นเมธอดของ prototype
  }
}

// จำห้องที่ socket นี้สังกัดไว้บน socket.data เพื่อไม่ต้องให้ client ส่ง code มาทุก event
function bindSocketToRoom(socket, code, pid) {
  socket.join(code);
  socket.data.roomCode = code;
  socket.data.pid = pid;
}

function requireSocketSession(socket) {
  const { roomCode, pid } = socket.data;
  if (!roomCode || !pid) throw new GameError('คุณยังไม่ได้อยู่ในห้อง');
  return { code: roomCode, pid };
}

module.exports = {
  safeHandler,
  guardRegistration,
  sanitizePid,
  sanitizeRoomCode,
  bindSocketToRoom,
  requireSocketSession,
};

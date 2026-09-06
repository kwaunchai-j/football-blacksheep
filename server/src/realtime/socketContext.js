const { GameError } = require('../shared/errors');
const { SERVER_EVENTS } = require('./events');
const logger = require('../shared/logger');
const { MAX_NICKNAME_LENGTH, MAX_PID_LENGTH } = require('../game/constants');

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
function sanitizePid(pid) {
  const value = String(pid || '').trim();
  if (!value || value.length > MAX_PID_LENGTH) return null;
  return value;
}

function sanitizeNickname(nickname) {
  return String(nickname || '').trim().slice(0, MAX_NICKNAME_LENGTH);
}

function sanitizeRoomCode(code) {
  return String(code || '').trim().toUpperCase();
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
  sanitizePid,
  sanitizeNickname,
  sanitizeRoomCode,
  bindSocketToRoom,
  requireSocketSession,
};

const { Server } = require('socket.io');
const RoomManager = require('../game/RoomManager');
const { TimerRegistry } = require('./timers');
const registerRoomHandlers = require('./handlers/roomHandlers');
const { registerRateLimit } = require('./rateLimit');
const registerBlacksheepHandlers = require('./handlers/blacksheepHandlers');
const registerQuizHandlers = require('./handlers/quizHandlers');
const registerWhoamiHandlers = require('./handlers/whoamiHandlers');
const { env } = require('../config/env');
const { readAuthCookieFromHeader, verifyAuthToken } = require('../auth/tokens');
const authService = require('../auth/authService');
const logger = require('../shared/logger');

// ประกอบชั้น realtime ทั้งหมด: socket.io + ทะเบียนห้อง + ตัวจับเวลา
// ctx ถูกส่งต่อไปให้ทุก handler/flow แทนการใช้ตัวแปร global ทำให้เขียนเทสต์แยกได้ง่าย
function createRealtimeServer(httpServer) {
  const io = new Server(httpServer, env.corsOrigins.length > 0 ? { cors: { origin: env.corsOrigins } } : {});
  const ctx = {
    io,
    rooms: new RoomManager(),
    timers: new TimerRegistry(),
  };

  // ถอด session จาก cookie ตอน handshake (socket.io ไม่ผ่าน middleware ของ express)
  // เพื่อผูก user ที่ล็อกอินอยู่เข้ากับห้อง — ไม่ล็อกอินก็ยังเล่นได้ (เข้าเป็น guest, socket.data.user = null)
  //
  // สำคัญ: ต้อง register handler (socket.on(...)) แบบ synchronous ก่อน await ใดๆ เสมอ
  // ถ้า await ค้างอยู่ตรงนี้ก่อน event ที่ client ยิงมาทันทีตอน connect (เช่น rejoinRoom) จะหายเงียบๆ
  // เพราะ socket.io ส่ง event ให้ listener ที่ "ลงทะเบียนไว้แล้ว ณ ตอนนั้น" เท่านั้น ไม่มีการ buffer รอ
  io.on('connection', (socket) => {
    socket.data.userReady = resolveSocketUser(socket).catch((err) => {
      logger.error('ถอด session ตอน socket เชื่อมต่อไม่สำเร็จ:', err.message);
      socket.data.user = null;
      return null;
    });

    // ต้องมาก่อน handler ทุกตัว: middleware ของ socket ทำงานกับทุก packet ที่เข้ามา
    // ไม่ว่าจะมี handler รออยู่หรือไม่ (ดู realtime/rateLimit.js)
    registerRateLimit(socket);

    registerRoomHandlers(ctx, socket);
    registerBlacksheepHandlers(ctx, socket);
    registerQuizHandlers(ctx, socket);
    registerWhoamiHandlers(ctx, socket);
  });

  return { io, ctx };
}

// ตั้ง socket.data.user ให้ (ใช้ตอนอ่านแบบ sync ที่อื่น) แล้วคืน user ตัวเดียวกันให้ที่ที่ต้อง await
// (ดู roomHandlers.js — CREATE_ROOM/JOIN_ROOM ต้อง await socket.data.userReady ก่อนอ่าน socket.data.user
// เพราะ event อาจมาถึงก่อนที่ query DB บรรทัดนี้จะเสร็จ)
async function resolveSocketUser(socket) {
  const token = readAuthCookieFromHeader(socket.handshake.headers.cookie);
  const claims = verifyAuthToken(token);
  const user = claims ? await authService.resolveUserFromClaims(claims) : null;
  socket.data.user = user;
  return user;
}

module.exports = createRealtimeServer;

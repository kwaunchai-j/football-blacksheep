const { Server } = require('socket.io');
const RoomManager = require('../game/RoomManager');
const { TimerRegistry } = require('./timers');
const registerRoomHandlers = require('./handlers/roomHandlers');
const { registerRateLimit } = require('./rateLimit');
const { limitConnections } = require('./connectionLimit');
const { limitInbound, MAX_MESSAGE_BYTES } = require('./floodGuard');
const registerBlacksheepHandlers = require('./handlers/blacksheepHandlers');
const registerQuizHandlers = require('./handlers/quizHandlers');
const registerWhoamiHandlers = require('./handlers/whoamiHandlers');
const registerReportHandlers = require('./handlers/reportHandlers');
const registerBlockHandlers = require('./handlers/blockHandlers');
const blockNotifier = require('./blockNotifier');
const registerMatchmakingHandlers = require('./handlers/matchmakingHandlers');
const { guardRegistration } = require('./socketContext');
const { verifyAuthToken } = require('../auth/tokens');
const authService = require('../auth/authService');
const sessionRevocation = require('../auth/sessionRevocation');
const walletNotifier = require('../ads/walletNotifier');
const betaFrameNotifier = require('./betaFrameNotifier');
const liveStats = require('../admin/liveStats');
const logger = require('../shared/logger');
const { limitBodyChunks } = require('../shared/httpLimits');

// ประกอบชั้น realtime ทั้งหมด: socket.io + ทะเบียนห้อง + ตัวจับเวลา
// ctx ถูกส่งต่อไปให้ทุก handler/flow แทนการใช้ตัวแปร global ทำให้เขียนเทสต์แยกได้ง่าย
function createRealtimeServer(httpServer) {
  // ไม่มี CORS: แอป native ไม่ผ่าน CORS ของเบราว์เซอร์ (design.md MA-10)
  const connections = limitConnections(); // เพดานการเชื่อมต่อต่อ IP (security.md #67)
  const inbound = limitInbound(); // เพดานข้อมูลขาเข้าต่อการเชื่อมต่อ (security.md #78)
  const io = new Server(httpServer, {
    allowRequest: connections.allowRequest,
    maxHttpBufferSize: MAX_MESSAGE_BYTES,
    // client ทุกตัว (แอปตั้งแต่ v0.2.1 · เว็บ · บอต) ใช้ websocket อย่างเดียว — ปิด polling ตัดทั้งช่องรับ body ของ socket.io (security.md #79)
    transports: ['websocket'],
    allowUpgrades: false,
    serveClient: false, // ไม่มีใครโหลด client จาก server
  });
  // คำขอใต้ /socket.io/ ไม่ผ่าน express จึงต้องติดด่านนับชิ้นของ body เอง (ก่อน listener ของ socket.io)
  httpServer.prependListener('request', (req, res) => {
    if (req.url.startsWith('/socket.io/')) limitBodyChunks(req, res, () => {});
  });
  connections.watch(io.engine);
  inbound.watch(io.engine, httpServer);
  const ctx = {
    io,
    rooms: new RoomManager(),
    timers: new TimerRegistry(),
  };

  // ด่านตอน handshake (design.md MA-6 · T-1304): **ทุก socket ต้องมี token** (guest ก็มี) —
  // ไม่มี/ผิด/หมดอายุ/token_version เก่า/บัญชีถูกปิด → ปฏิเสธ handshake (client ได้ connect_error ไม่ได้ socket)
  // token มาจาก socket.handshake.auth.token (client: io(url, { auth: { token } })) ไม่ใช่ cookie/header
  // ตรวจเสร็จก่อนเกิด 'connection' จึงไม่มีช่วงที่ socket ใช้งานได้โดยยังไม่รู้ว่าเป็นใคร
  io.use(onePendingHandshake(authenticateHandshake, inbound.drop));
  // ให้ฟังก์ชันยกเลิก token (auth/sessionRevocation.js) หา socket ของบัญชีหนึ่งเจอและตัดได้ (MA-16 · T-1407)
  sessionRevocation.attachIo(io, httpServer);
  // ให้โค้ดที่ให้เหรียญ (SSV callback · T-1603) ส่ง `walletUpdated` เข้า room user:<id> ของเจ้าของได้ (T-1602 · AD-3) — ไม่แตะ handshake/การตัด socket
  walletNotifier.attachIo(io, httpServer);
  // ให้จุดแจกกรอบ beta (game/eventFrames · T-2722) ส่ง `betaFrameGranted` เข้า room user:<id> ของผู้ได้คนเดียว
  betaFrameNotifier.attachIo(io, httpServer);
  // ให้ GET /api/admin/stats อ่านจำนวน socket/ห้องตอนนี้ได้ (อ่านอย่างเดียว)
  liveStats.attach(ctx, httpServer);
  // ให้ DELETE /api/blocks/:userId ส่ง blockedPlayers/อัปเดตคิวได้ (BL-2)
  blockNotifier.attach(ctx, httpServer);

  io.on('connection', (socket) => {
    inbound.authenticated(socket.conn);
    try {
      onConnection(socket);
    } catch (err) {
      // ลงทะเบียนไม่สำเร็จ = socket นี้ไม่มี handler ครบ → ตัดทิ้ง ดีกว่าปล่อย error ออกไปล้ม process (review.md #117)
      logger.error('ตั้งค่า socket ใหม่ไม่สำเร็จ:', err && err.stack ? err.stack : err);
      socket.disconnect(true);
    }
  });

  function onConnection(socket) {
    // socket เข้า room `user:<id>` ตอน handshake ผ่าน (MA-16) — ตอน logout / ปิดบัญชี / รวมบัญชี ฟังก์ชันเดียวใน
    // sessionRevocation จะเรียก io.in('user:<id>').disconnectSockets(true) หลัง COMMIT · user มาจากแถวในฐาน ไม่ใช่ claim ใน token
    // (handshake ตรวจ token แล้วแต่ยังไม่อยู่ใน room: ถ้าบัญชีถูกยกเลิกพอดีระหว่างนั้น การตัดจะพลาด จึงตรวจซ้ำหลัง join
    // — ถ้า token ใช้ไม่ได้แล้วให้ตัดทันที · handler ทั้งหมด await userReady จึงไม่ทำงานกับ socket ที่ถูกยกเลิก)
    const user = socket.data.user;
    socket.join(sessionRevocation.userRoom(user.id));
    socket.data.userReady = authService
      .resolveUserFromClaims({ sub: user.id, tv: user.token_version })
      .catch((err) => {
        // ตรวจซ้ำไม่ได้ = ตัดไว้ก่อน (fail-closed) · เป็น 'io server disconnect' ไม่ใช่ UNAUTHORIZED แอปจึงต่อใหม่ด้วย token เดิม (security.md #46)
        logger.error('ตรวจ token ซ้ำหลัง socket เชื่อมต่อไม่สำเร็จ:', err.message);
        return null;
      })
      .then((fresh) => {
        if (fresh) return fresh;
        socket.disconnect(true);
        return new Promise(() => {}); // ไม่คืนผู้ใช้ให้ handler ใด ๆ — socket นี้ตายแล้ว
      });

    // ต้องมาก่อน handler ทุกตัว: middleware ของ socket ทำงานกับทุก packet ที่เข้ามา
    // ไม่ว่าจะมี handler รออยู่หรือไม่ (ดู realtime/rateLimit.js)
    registerRateLimit(socket);

    guardRegistration(socket, () => {
      registerRoomHandlers(ctx, socket);
      registerBlacksheepHandlers(ctx, socket);
      registerReportHandlers(ctx, socket);
      registerBlockHandlers(ctx, socket);
      registerMatchmakingHandlers(ctx, socket);
      registerQuizHandlers(ctx, socket);
      registerWhoamiHandlers(ctx, socket);
    });
  }

  return { io, ctx };
}

// ด่าน handshake ค้างได้ครั้งละหนึ่งต่อการเชื่อมต่อ (security.md #76): socket.io จดว่าการเชื่อมต่อนี้มี socket แล้วหลังด่านผ่านเท่านั้น
// CONNECT ที่ส่งซ้อนระหว่างรอฐานจึงได้ socket ใหม่ทุกตัว ข้ามเพดานต่อ IP (ซึ่งนับการเชื่อมต่อ) จนหน่วยความจำหมด → ตัดการเชื่อมต่อนั้น
// ส่วน CONNECT ที่ตามมาหลังผ่านแล้ว socket.io ตัดการเชื่อมต่อให้เอง · namespace อื่นไม่มี จึงไม่เกิด socket
function onePendingHandshake(middleware, drop) {
  const pending = new WeakSet(); // socket.conn ที่ด่านยังไม่ตอบ
  return (socket, next) => {
    const { conn } = socket;
    if (pending.has(conn)) {
      drop(conn);
      // ยังต้องเรียก next: socket.io ถือ socket ที่รอด่านไว้จนกว่าจะเรียก — เห็นว่าการเชื่อมต่อปิดแล้วจึงทิ้ง
      return next(serviceUnavailable());
    }
    pending.add(conn);
    return middleware(socket, (err) => {
      pending.delete(conn); // ทุกคำตอบของด่าน (ผ่าน ปฏิเสธ ฐานล้ม หลุดไปแล้ว) — ให้ลองใหม่บนการเชื่อมต่อเดิมได้
      next(err);
    });
  };
}

// middleware ของ socket.io: ถอด token จาก handshake → เทียบกับฐาน → ตั้ง socket.data.user · ไม่ผ่าน = next(error) ปฏิเสธ handshake
// token ใช้ไม่ได้ทุกแบบ (ไม่มี/ผิด/หมดอายุ/ถูกยกเลิก/บัญชีปิด) = `UNAUTHORIZED` เหมือนกันหมด (ไม่บอกว่าผิดเพราะอะไร)
// ฐานล่ม/ข้อผิดพลาดภายใน = ปฏิเสธเช่นกัน (ไม่ปล่อยเข้าโดยไม่รู้ตัวตน) แต่ตอบ `SERVICE_UNAVAILABLE` **ห้ามเป็น UNAUTHORIZED**
// (security.md #46): แอปถือว่า UNAUTHORIZED = token ตายแล้วล้างทิ้ง — guest มี token เป็นตัวตนเดียว ล้างแล้วกู้บัญชีคืนไม่ได้
async function authenticateHandshake(socket, next) {
  try {
    const token = socket.handshake.auth?.token;
    const claims = typeof token === 'string' ? verifyAuthToken(token) : null;
    const user = claims ? await authService.resolveUserFromClaims(claims) : null;
    if (!user) return next(unauthorized());
    socket.data.user = user;
    return next();
  } catch (err) {
    logger.error('ตรวจ token ตอน socket เชื่อมต่อไม่สำเร็จ:', err.message);
    return next(serviceUnavailable());
  }
}

function handshakeError(message, code) {
  const err = /** @type {Error & { data?: { code: string } }} */ (new Error(message));
  err.data = { code };
  return err;
}
const unauthorized = () => handshakeError('unauthorized', 'UNAUTHORIZED');
// ชั่วคราว: token อาจยังดีอยู่ ให้ client เก็บ token ไว้แล้วลองต่อใหม่ (socket.io ไม่ต่อใหม่เองหลัง middleware ปฏิเสธ)
const serviceUnavailable = () => handshakeError('service_unavailable', 'SERVICE_UNAVAILABLE');

module.exports = createRealtimeServer;

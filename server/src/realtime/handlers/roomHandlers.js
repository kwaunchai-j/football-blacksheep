const { CLIENT_EVENTS, SERVER_EVENTS } = require('../events');
const { TIMER } = require('../timers');
const { rejoinPayload } = require('../payloads');
const roomFlow = require('../flows/roomFlow');
const { clearReadyTimer } = require('../flows/readyFlow');
const {
  safeHandler,
  sanitizePid,
  sanitizeRoomCode,
  bindSocketToRoom,
  requireSocketSession,
} = require('../socketContext');
const { GameError } = require('../../shared/errors');
const { publicAvatar } = require('../../shared/avatar');
const userRepository = require('../../db/repositories/userRepository');
const hardMode = require('../../game/hardMode');
const { features } = require('../../config/features');
const { ROOM_STATUS } = require('../../game/constants');

// ชื่อในห้องเป็นของที่ server กำหนด client ไม่ส่งมาอีก (design.md PN-12 · เคาะ 2026-09-12 รอบสอง):
//   สมาชิก = public_name (ชื่อเดียวกับบนตารางคะแนน — ปิดช่องเลี่ยงกฎห้ามซ้ำในห้อง)
//   guest  = 'guest<เลข>' จาก SEQUENCE ของฐานข้อมูล (PN-10) ออกใหม่ทุกครั้งที่เข้าห้อง
// ฟิลด์ nickname ที่ client รุ่นเก่ายังอาจส่งมาถูกมองข้ามเงียบ ๆ
async function roomNameFor(user) {
  return user ? user.public_name : userRepository.nextGuestName();
}

// อวาตาร์/กรอบ ณ ตอนเข้าห้อง — socket.data.user เป็นภาพตอน handshake ซึ่งอาจเก่า (เพิ่งเปลี่ยนกรอบ หรือเพิ่งได้กรอบ beta)
async function currentAvatar(user) {
  if (!user) return null;
  return publicAvatar((await userRepository.findById(user.id)) || user);
}

// event ที่ใช้ร่วมกันทุกโหมด: เข้า/ออกห้อง, กลับเข้าห้องหลังเน็ตหลุด, เริ่มรอบ, กดพร้อม, จบรอบ

function registerRoomHandlers(ctx, socket) {
  socket.on(
    CLIENT_EVENTS.CREATE_ROOM,
    safeHandler(socket, async ({ pid: rawPid, mode, clueRounds, difficulty } =
      /** @type {{ pid?: string, mode?: string, clueRounds?: number, difficulty?: string }} */ ({})) => {
      const pid = sanitizePid(rawPid);
      if (!pid) throw new GameError('เซสชันไม่ถูกต้อง กรุณารีเฟรชหน้า');
      // โหมดที่ปิดด้วยสวิตช์ (RM-18 · "ฉันคือใคร") → error ก่อนแตะฐานข้อมูล (ไม่กินเลขชื่อ guest) · ไม่ตกไปเป็นแกะดำ
      ctx.rooms.assertModeOpen(mode);
      // ห้อง Hard ปิดในโหมดนี้ → ข้อความกลาง ไม่สร้างห้อง (design.md RM-4 ข)
      if (!features.hard && hardMode.parseDifficulty(difficulty) === 'hard') throw new GameError('ยังไม่เปิดในรุ่นนี้');
      // สร้างห้องฟรีสำหรับทุกคน ทั้งสมาชิกและ guest — ไม่หักเหรียญ ไม่ต้องมีบัตรผ่าน ไม่ต้องล็อกอิน
      // (design.md RC-1/RC-2 · เคาะ 2026-09-12) handler นี้จึงห้ามแตะกระเป๋าเหรียญเลย
      // ด่านกันสแปมมีแค่เพดานความถี่บน socket เดิม (RC-5) ผู้ใช้เคาะว่าไม่เพิ่มด่านอื่น
      // ทุก socket ผ่านด่าน token ตอน handshake มาแล้ว (realtime/index.js · MA-6) — userId/avatar จากแถวในฐานติดไปกับห้อง
      // await userReady: คือการตรวจ token ซ้ำหลัง join room (realtime/index.js) — socket ที่ถูกยกเลิกจะไม่ได้ผู้ใช้คืนมา
      // handler นี้ไม่มีด่านสมาชิก: guest สร้างห้องได้ รวมถึงห้อง Hard (จ่ายต่อครั้ง) · ด่านสิทธิ์ตาม account_kind / guest_allowed
      // ของห้อง Hard อยู่ที่ game/hardMode.js#chargeHost ตอนเริ่มเกม (isMember · IT-8)
      const user = await socket.data.userReady;
      const nickname = await roomNameFor(user);
      // โหมด hard ต้องมีหัวห้องที่จ่ายได้ (requirement.md F-10 · หัวห้องจ่ายคนเดียว) — ทุก socket มีแถวผู้ใช้ (รวม guest) จึงมี
      // กระเป๋าเหรียญเสมอ ด่าน `!user` นี้เหลือไว้กันกรณีผิดปกติ · ด่านสิทธิ์ guest_allowed อยู่ที่ game/hardMode.js#chargeHost (IT-8)
      if (hardMode.parseDifficulty(difficulty) === 'hard' && !user) {
        throw new GameError('โหมดยากต้องล็อกอินก่อน (หัวห้องจ่ายด้วยเหรียญ) ระดับมาตรฐานเล่นฟรีได้เลย');
      }

      const { room, rejoinToken } = ctx.rooms.createRoom({
        pid,
        socketId: socket.id,
        nickname,
        mode,
        clueRounds,
        difficulty,
        userId: user?.id ?? null,
        avatar: await currentAvatar(user),
      });
      bindSocketToRoom(socket, room.code, pid);
      socket.emit(SERVER_EVENTS.ROOM_CREATED, {
        code: room.code,
        nickname, // ชื่อที่ server กำหนดให้ — client เอาไปเก็บใน session ของตัวเอง
        players: room.playerList(),
        isHost: true,
        mode: room.mode,
        difficulty: room.difficulty,
        clueRoundsRequired: room.initialClueRounds,
        rejoinToken, // ส่งให้เจ้าตัวคนเดียว (socket.emit ไม่ใช่ broadcast)
      });
    })
  );

  socket.on(
    CLIENT_EVENTS.JOIN_ROOM,
    safeHandler(socket, async ({ code, pid: rawPid } =
      /** @type {{ code?: string, pid?: string }} */ ({})) => {
      const pid = sanitizePid(rawPid);
      if (!pid) throw new GameError('เซสชันไม่ถูกต้อง กรุณารีเฟรชหน้า');

      const user = await socket.data.userReady;
      const nickname = await roomNameFor(user);
      const { room, rejoinToken } = ctx.rooms.joinRoom({
        code,
        pid,
        socketId: socket.id,
        nickname,
        userId: user?.id ?? null,
        avatar: await currentAvatar(user),
      });
      bindSocketToRoom(socket, room.code, pid);
      socket.emit(SERVER_EVENTS.ROOM_JOINED, {
        code: room.code,
        nickname,
        players: room.playerList(),
        isHost: pid === room.hostId,
        mode: room.mode,
        difficulty: room.difficulty,
        clueRoundsRequired: room.initialClueRounds,
        rejoinToken, // ส่งให้เจ้าตัวคนเดียว (socket.emit ไม่ใช่ broadcast)
      });
      socket.to(room.code).emit(SERVER_EVENTS.PLAYER_LIST_UPDATE, { players: room.playerList() });
    })
  );

  // ไม่ใช้ safeHandler เพราะฝั่ง client รอ event rejoinFailed เป็นการเฉพาะ (ไม่ใช่ gameError ทั่วไป)
  socket.on(CLIENT_EVENTS.REJOIN_ROOM, ({ code, pid: rawPid, rejoinToken } =
    /** @type {{ code?: string, pid?: string, rejoinToken?: string }} */ ({})) => {
    const pid = sanitizePid(rawPid);
    const roomCode = sanitizeRoomCode(code);
    if (!pid || !roomCode || !rejoinToken) {
      socket.emit(SERVER_EVENTS.REJOIN_FAILED, { message: 'ไม่สามารถกลับเข้าห้องได้' });
      return;
    }

    let room;
    try {
      room = ctx.rooms.rejoinRoom(roomCode, pid, socket.id, rejoinToken);
    } catch (err) {
      if (!err.isAppError) throw err;
      socket.emit(SERVER_EVENTS.REJOIN_FAILED, { message: err.message }); // โหมดปิดอยู่ (RM-18) — ข้อความเดียวกับ createRoom/joinRoom
      return;
    }
    if (!room) {
      socket.emit(SERVER_EVENTS.REJOIN_FAILED, { message: 'ไม่พบห้องหรือเซสชันหมดอายุ กรุณาเข้าห้องใหม่' });
      return;
    }

    ctx.timers.clear(TIMER.DISCONNECT, roomCode, pid);
    bindSocketToRoom(socket, room.code, pid);
    socket.emit(SERVER_EVENTS.REJOINED, rejoinPayload(room, pid));
    roomFlow.broadcastPlayers(ctx, room);
  });

  socket.on(
    CLIENT_EVENTS.START_ROUND,
    safeHandler(socket, async () => {
      const { code, pid } = requireSocketSession(socket);
      // โหมด hard: หักค่าเข้าจากหัวห้อง "ตอนเกมเริ่มจริง" (เริ่มจากห้องรอเท่านั้น) ก่อนสุ่มเนื้อหา — game/hardMode.js
      // ต้องเป็นหัวห้อง (requireHost) และห้องต้องอยู่ในห้องรอ ไม่งั้นข้ามไปให้ startRound โยน error ตามปกติ
      const room = ctx.rooms.requireHost(code, pid, 'เริ่มเกม');
      let charge = { charged: false };
      if (room.status === ROOM_STATUS.LOBBY && room.difficulty === 'hard') {
        if (room.playerCount() < 3) throw new GameError('ต้องมีผู้เล่นอย่างน้อย 3 คน'); // เช็คก่อนหัก ไม่งั้นหักแล้วเริ่มไม่ได้
        charge = await hardMode.chargeHost(room, await socket.data.userReady);
      }
      const started = await ctx.rooms.startRound(code, pid);
      if (charge.charged) {
        socket.emit(SERVER_EVENTS.HARD_MODE_CHARGED, { price: charge.price, balance: charge.balance });
      }
      roomFlow.broadcastRoundStart(ctx, started);
    })
  );

  socket.on(
    CLIENT_EVENTS.READY_FOR_NEXT_ROUND,
    safeHandler(socket, async () => {
      const { code, pid } = requireSocketSession(socket);
      const { room, allReady } = ctx.rooms.markReady(code, pid);
      ctx.io.to(code).emit(SERVER_EVENTS.READY_PROGRESS, {
        readyCount: room.readyPlayers.size,
        totalPlayers: room.playerCount(),
      });
      if (!allReady) return;
      clearReadyTimer(ctx, code);
      await ctx.rooms.continueToNextRound(code);
      roomFlow.broadcastRoundStart(ctx, room);
    })
  );

  socket.on(
    CLIENT_EVENTS.PLAY_AGAIN,
    safeHandler(socket, () => {
      const { code, pid } = requireSocketSession(socket);
      ctx.rooms.requireHost(code, pid, 'จบรอบนี้');
      ctx.timers.clearRoundTimers(code);
      const room = ctx.rooms.backToLobby(code);
      ctx.io.to(code).emit(SERVER_EVENTS.BACK_TO_LOBBY, { players: room.playerList() });
    })
  );

  socket.on(
    CLIENT_EVENTS.LEAVE_ROOM,
    safeHandler(socket, async () => {
      const { roomCode: code, pid } = socket.data;
      if (!code || !pid) return;
      ctx.timers.clear(TIMER.DISCONNECT, code, pid);
      socket.leave(code);
      socket.data.roomCode = null;
      await roomFlow.applyRemovalOutcome(ctx, code, ctx.rooms.removePlayer(code, pid));
    })
  );

  // เน็ตหลุด/ปิดแท็บ — ยังไม่ตัดออกจากห้องทันที ให้เวลากลับมา (rejoinRoom) ก่อน
  socket.on(CLIENT_EVENTS.DISCONNECT, () => {
    const { roomCode: code, pid } = socket.data;
    if (!code || !pid) return;
    const room = ctx.rooms.markDisconnected(code, pid);
    if (!room) return;
    roomFlow.broadcastPlayers(ctx, room);
    ctx.io.to(code).emit(SERVER_EVENTS.PLAYER_DISCONNECTED, { nickname: room.nicknameOf(pid) });
    roomFlow.scheduleDisconnectTimer(ctx, code, pid);
  });
}

module.exports = registerRoomHandlers;

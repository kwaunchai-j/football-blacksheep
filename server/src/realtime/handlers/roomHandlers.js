const { CLIENT_EVENTS, SERVER_EVENTS } = require('../events');
const { TIMER } = require('../timers');
const { rejoinPayload } = require('../payloads');
const roomFlow = require('../flows/roomFlow');
const { clearReadyTimer } = require('../flows/readyFlow');
const {
  safeHandler,
  sanitizePid,
  sanitizeNickname,
  sanitizeRoomCode,
  bindSocketToRoom,
  requireSocketSession,
} = require('../socketContext');
const { GameError } = require('../../shared/errors');
const walletRepository = require('../../db/repositories/walletRepository');
const guestPassStore = require('../../ads/guestPassStore');
const { env } = require('../../config/env');
const { generateSecretToken } = require('../../game/random');
const { publicAvatar } = require('../../shared/avatar');

// event ที่ใช้ร่วมกันทุกโหมด: เข้า/ออกห้อง, กลับเข้าห้องหลังเน็ตหลุด, เริ่มรอบ, กดพร้อม, จบรอบ

function registerRoomHandlers(ctx, socket) {
  socket.on(
    CLIENT_EVENTS.CREATE_ROOM,
    safeHandler(socket, async ({ nickname: rawNickname, pid: rawPid, mode, clueRounds, roomPass } =
      /** @type {{ nickname?: string, pid?: string, mode?: string, clueRounds?: number, roomPass?: string }} */ ({})) => {
      const nickname = sanitizeNickname(rawNickname);
      const pid = sanitizePid(rawPid);
      if (!nickname) throw new GameError('กรุณาใส่ชื่อเล่น');
      if (!pid) throw new GameError('เซสชันไม่ถูกต้อง กรุณารีเฟรชหน้า');
      // สร้างห้องมีต้นทุนเสมอ แต่จ่ายได้สองทาง: สมาชิกจ่ายด้วยเหรียญ, guest จ่ายด้วยการดูโฆษณา 1 คลิป
      // (บัตรผ่านที่แลกมาจากโฆษณา — ดู ads/guestPassStore.js) การเข้าร่วมห้องคนอื่นยังฟรีทั้งสองแบบ
      // ต้อง await ให้ session ถอดคุกกี้เสร็จก่อนเสมอ — ถ้าอ่าน socket.data.user ตรงๆ อาจยังไม่เซ็ต
      // ถ้า event นี้มาถึงไวกว่า query DB ตอน connect (โดยเฉพาะหลัง reconnectSocket() ตอนเพิ่งล็อกอิน)
      const user = await socket.data.userReady;
      const userId = user?.id ?? null;

      // reference ต้องไม่ซ้ำต่อการสร้างห้อง "หนึ่งครั้ง" — pid อยู่ถาวรใน localStorage ของ client
      // ถ้าใช้ pid เป็น reference ตรงๆ จะหักเหรียญได้แค่ครั้งแรกในชีวิตของ pid นั้น (ตัวกันซ้ำใน
      // coin_transactions ตาม UNIQUE(reason, reference) จะมองว่าเป็นการหักซ้ำตลอดไป)
      let balance = null;
      if (userId) {
        ({ balance } = await walletRepository.debit(userId, env.coins.roomCost, 'room_create', generateSecretToken(16)));
      } else {
        guestPassStore.consumePass({ pid, pass: roomPass });
      }

      const { room, rejoinToken } = ctx.rooms.createRoom({
        pid,
        socketId: socket.id,
        nickname,
        mode,
        clueRounds,
        userId,
        avatar: publicAvatar(user),
      });
      bindSocketToRoom(socket, room.code, pid);
      socket.emit(SERVER_EVENTS.ROOM_CREATED, {
        code: room.code,
        players: room.playerList(),
        isHost: true,
        mode: room.mode,
        clueRoundsRequired: room.initialClueRounds,
        rejoinToken, // ส่งให้เจ้าตัวคนเดียว (socket.emit ไม่ใช่ broadcast)
        coinBalance: balance,
      });
    })
  );

  socket.on(
    CLIENT_EVENTS.JOIN_ROOM,
    safeHandler(socket, async ({ code, nickname: rawNickname, pid: rawPid } =
      /** @type {{ code?: string, nickname?: string, pid?: string }} */ ({})) => {
      const nickname = sanitizeNickname(rawNickname);
      const pid = sanitizePid(rawPid);
      if (!nickname) throw new GameError('กรุณาใส่ชื่อเล่น');
      if (!pid) throw new GameError('เซสชันไม่ถูกต้อง กรุณารีเฟรชหน้า');

      const user = await socket.data.userReady;
      const { room, rejoinToken } = ctx.rooms.joinRoom({
        code,
        pid,
        socketId: socket.id,
        nickname,
        userId: user?.id ?? null,
        avatar: publicAvatar(user),
      });
      bindSocketToRoom(socket, room.code, pid);
      socket.emit(SERVER_EVENTS.ROOM_JOINED, {
        code: room.code,
        players: room.playerList(),
        isHost: pid === room.hostId,
        mode: room.mode,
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

    const room = ctx.rooms.rejoinRoom(roomCode, pid, socket.id, rejoinToken);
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
      const room = await ctx.rooms.startRound(code, pid);
      roomFlow.broadcastRoundStart(ctx, room);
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
      const outcome = ctx.rooms.removePlayer(code, pid);
      await roomFlow.applyRemovalOutcome(ctx, code, outcome);

      // คู่ขนานกับการคืนเหรียญให้สมาชิก (ดู roomFlow.applyRemovalOutcome): guest ที่สร้างห้องด้วย
      // การดูโฆษณาแล้วปิดห้องทิ้งก่อนเริ่มเกม ควรได้สิทธิ์คืนแทนที่จะต้องดูโฆษณาใหม่
      // ทำที่นี่ไม่ใช่ใน flow เพราะบัตรผ่านใหม่เป็นความลับที่ส่งให้เจ้าตัวคนเดียว — ต้องมี socket ของคนที่ออก
      // (กรณีเน็ตหลุดจนเกิน grace period จึงไม่คืนให้ ซึ่งตรงกับกติกา "จบเซสชัน guest แล้วไม่เหลืออะไร")
      if (outcome?.deleted && outcome.refundEligible && !outcome.creatorUserId && outcome.creatorPid === pid) {
        socket.emit(SERVER_EVENTS.GUEST_PASS_RESTORED, { pass: guestPassStore.grantPass(pid) });
      }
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

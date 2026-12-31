const { CLIENT_EVENTS, SERVER_EVENTS } = require('../events');
const { TIMER } = require('../timers');
const { rejoinPayload } = require('../payloads');
const roomFlow = require('../flows/roomFlow');
const blockFlow = require('../flows/blockFlow');
const { withdrawFromQueue } = require('../flows/queueFlow');
const matchmaking = require('../../game/matchmaking');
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
const logger = require('../../shared/logger');
const userRepository = require('../../db/repositories/userRepository');
const hardMode = require('../../game/hardMode');
const { features } = require('../../config/features');
const { whoamiMode } = require('../../game/modes');
const { ROOM_STATUS } = require('../../game/constants');

const REJOIN_DENIED_MESSAGE = 'ไม่สามารถกลับเข้าห้องได้';

// ชื่อในห้องเป็นของที่ server กำหนด client ไม่ส่งมาอีก (design.md PN-12 · เคาะ 2026-09-12 รอบสอง):
//   สมาชิก = public_name (ชื่อเดียวกับบนตารางคะแนน — ปิดช่องเลี่ยงกฎห้ามซ้ำในห้อง)
//   guest  = 'guest<เลข>' จาก SEQUENCE ของฐานข้อมูล (PN-10)
// ฟิลด์ nickname ที่ client รุ่นเก่ายังอาจส่งมาถูกมองข้ามเงียบ ๆ
// ชื่อ+อวาตาร์/กรอบ ณ ตอนเข้าห้องอ่านจาก **แถวสด** — ค่าใน socket เป็นภาพตอนต่อ ซึ่งเก่าได้ (เพิ่งตั้งชื่อ review.md #127 · เปลี่ยนกรอบ · ได้กรอบ beta)
async function roomIdentity(user) {
  if (!user) return { nickname: await userRepository.nextGuestName(), avatar: null };
  const row = (await userRepository.findById(user.id)) || user;
  return { nickname: row.public_name, avatar: publicAvatar(row) };
}

// event ที่ใช้ร่วมกันทุกโหมด: เข้า/ออกห้อง, กลับเข้าห้องหลังเน็ตหลุด, เริ่มรอบ, กดพร้อม, จบรอบ

function registerRoomHandlers(ctx, socket) {
  // socket เดียวสร้าง/เข้าห้องใหม่ทั้งที่ยังนั่งห้องอื่นอยู่ (review.md #122): ย้ายที่นั่ง — ห้องใหม่สำเร็จแล้วค่อยเอาที่นั่งเดิมออก (เหมือนกดออกห้องเดิมให้เอง)
  // ไม่ปฏิเสธ: socket.data.roomCode ค้างได้ (เช่นห้องเดิมถูกลบไปแล้ว) การปฏิเสธจะล็อกผู้เล่นปกติไว้ · ห้องใหม่ล้มเหลว (รหัสผิด/ห้องเต็ม) ที่นั่งเดิมต้องไม่หาย
  // ที่นั่งเดิมถูก socket อื่นรับช่วงไปแล้ว (rejoin ด้วยเครื่องใหม่) = ไม่แตะที่นั่ง แค่ออกจากช่องห้อง (ตรรกะเดียวกับ #121)
  const previousSeat = () => {
    const { roomCode, pid } = socket.data;
    return roomCode && pid ? { code: roomCode, pid } : null;
  };
  const releasePreviousSeat = async (prev, next) => {
    if (!prev || (prev.code === next.code && prev.pid === next.pid)) return;
    if (prev.code !== next.code) socket.leave(prev.code);
    const room = ctx.rooms.getRoom(prev.code);
    if (!room || room.connections.get(prev.pid) !== socket.id) return;
    ctx.timers.clear(TIMER.DISCONNECT, prev.code, prev.pid);
    await roomFlow.applyRemovalOutcome(ctx, prev.code, ctx.rooms.removePlayer(prev.code, prev.pid));
  };

  socket.on(
    CLIENT_EVENTS.CREATE_ROOM,
    safeHandler(socket, async ({ pid: rawPid, mode, clueRounds, difficulty, webRoom } =
      /** @type {{ pid?: string, mode?: string, clueRounds?: number, difficulty?: string, webRoom?: boolean }} */ ({})) => {
      const pid = sanitizePid(rawPid);
      if (!pid) throw new GameError('เซสชันไม่ถูกต้อง กรุณารีเฟรชหน้า');
      // โหมดที่ปิดด้วยสวิตช์ (RM-18 · "ฉันคือใคร") → error ก่อนแตะฐานข้อมูล (ไม่กินเลขชื่อ guest) · ไม่ตกไปเป็นแกะดำ
      ctx.rooms.assertModeOpen(mode, webRoom);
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
      // โหมด hard ต้องมีหัวห้องที่จ่ายได้ (requirement.md F-10 · หัวห้องจ่ายคนเดียว) — ทุก socket มีแถวผู้ใช้ (รวม guest) จึงมี
      // กระเป๋าเหรียญเสมอ ด่าน `!user` นี้เหลือไว้กันกรณีผิดปกติ · ด่านสิทธิ์ guest_allowed อยู่ที่ game/hardMode.js#chargeHost (IT-8)
      if (hardMode.parseDifficulty(difficulty) === 'hard' && !user) {
        throw new GameError('โหมดยากต้องล็อกอินก่อน (หัวห้องจ่ายด้วยเหรียญ) ระดับมาตรฐานเล่นฟรีได้เลย');
      }

      const { nickname, avatar } = await roomIdentity(user);
      // socket อาจตายระหว่าง await ข้างบน — handler 'disconnect' ทำงานไปแล้วโดยที่ยังไม่ผูกห้อง ถ้าสร้างต่อจะได้ห้อง/หัวห้องผีที่ไม่มีใครเอาออก (review.md #116)
      if (!socket.connected) return;
      matchmaking.assertSocketNotMatching(socket.id); // review.md #145 — ต้องเช็กหลัง await ตัวสุดท้าย
      const prev = previousSeat();
      const { room, rejoinToken } = ctx.rooms.createRoom({
        pid,
        socketId: socket.id,
        nickname,
        mode,
        clueRounds,
        difficulty,
        webRoom, // เว็บส่ง true — เป็นคำบอกของ client ไม่ได้ตรวจว่ามาจากเว็บจริง จึงมีผลแค่เลือกเพดานที่ server กำหนด
        userId: user?.id ?? null,
        avatar,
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
        maxPlayers: room.maxPlayers,
        rejoinToken, // ส่งให้เจ้าตัวคนเดียว (socket.emit ไม่ใช่ broadcast)
      });
      blockFlow.syncRoom(ctx, room.code);
      withdrawFromQueue(ctx, user?.id);
      await releasePreviousSeat(prev, { code: room.code, pid });
    })
  );

  socket.on(
    CLIENT_EVENTS.JOIN_ROOM,
    safeHandler(socket, async ({ code, pid: rawPid, webRoom } =
      /** @type {{ code?: string, pid?: string, webRoom?: boolean }} */ ({})) => {
      const pid = sanitizePid(rawPid);
      if (!pid) throw new GameError('เซสชันไม่ถูกต้อง กรุณารีเฟรชหน้า');

      const user = await socket.data.userReady;
      const { nickname, avatar } = await roomIdentity(user);
      if (!socket.connected) return; // เหตุเดียวกับ createRoom (review.md #116) — ไม่ให้เกิดที่นั่งผี
      matchmaking.assertSocketNotMatching(socket.id);
      const prev = previousSeat();
      const { room, rejoinToken } = ctx.rooms.joinRoom({
        code,
        pid,
        socketId: socket.id,
        nickname,
        userId: user?.id ?? null,
        avatar,
        web: webRoom,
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
        maxPlayers: room.maxPlayers,
        rejoinToken, // ส่งให้เจ้าตัวคนเดียว (socket.emit ไม่ใช่ broadcast)
      });
      socket.to(room.code).emit(SERVER_EVENTS.PLAYER_LIST_UPDATE, { players: room.playerList() });
      blockFlow.syncRoom(ctx, room.code); // มีคนเข้า = ทุกคนในห้องได้รายการของตัวเองใหม่ (BL-4)
      withdrawFromQueue(ctx, user?.id);
      await releasePreviousSeat(prev, { code: room.code, pid });
    })
  );

  // ไม่ใช้ safeHandler เพราะฝั่ง client รอ event rejoinFailed เป็นการเฉพาะ (ไม่ใช่ gameError ทั่วไป)
  // กลับเข้าได้เฉพาะที่นั่งของบัญชีตัวเอง หรือที่นั่งของ guest ที่รวมเข้าบัญชีตัวเอง (design.md GA-13 · security.md #64) — บัญชีอื่นที่ถือ rejoinToken ถูกก็เข้าไม่ได้
  // ทุกอย่างอยู่ใน try (review.md #117): payload เป็น null/ไม่ใช่ object หรือ pid/code เป็น object ที่ toString ผิดรูป ต้องได้ rejoinFailed — ห้ามหลุดเป็น unhandled rejection (process ดับ)
  socket.on(CLIENT_EVENTS.REJOIN_ROOM, async (payload) => {
    const failWith = (message) => socket.emit(SERVER_EVENTS.REJOIN_FAILED, { message });
    let rejoined = false;
    try {
      const { code, pid: rawPid, rejoinToken } = payload !== null && typeof payload === 'object' ? payload : {};
      const pid = sanitizePid(rawPid);
      const roomCode = sanitizeRoomCode(code);
      if (!pid || !roomCode || typeof rejoinToken !== 'string' || !rejoinToken) {
        failWith(REJOIN_DENIED_MESSAGE);
        return;
      }

      // อ่านฐานข้อมูล (async) ให้เสร็จ **ก่อน** เรียก RoomManager — แล้วตรวจ+เปลี่ยนเจ้าของที่นั่งในการเรียกเดียวแบบ sync (ห้ามผูก connection ไปก่อนแล้วค่อยปฏิเสธ)
      const user = await socket.data.userReady;
      const seatOwner = ctx.rooms.getRoom(roomCode)?.players.get(pid)?.userId;
      // อ่าน merged_into เฉพาะเมื่อที่นั่งเป็นของบัญชีอื่น (ทางปกติ S = U ไม่แตะฐาน) · ฐานล้ม → ตกไปเป็น rejoinFailed ใน catch
      const needsLookup = seatOwner !== null && seatOwner !== undefined && String(seatOwner) !== String(user?.id ?? '');
      const seatOwnerMergedInto = needsLookup ? await userRepository.findMergedInto(seatOwner) : null;
      // socket ตายระหว่าง await ข้างบน (แอปส่ง rejoinRoom ทันทีที่ connect ขณะการตรวจ token ซ้ำยังค้าง) — handler 'disconnect' ทำงานไปแล้วโดยที่ยังไม่ผูกห้อง
      // ถ้าทำต่อ ที่นั่งจะถูกผูกกับ socket ที่ตายแล้วและตัวจับเวลาหลุดถูกยกเลิก = ผู้เล่นผีถาวร (review.md #116) · ต้องเป็นด่านสุดท้ายก่อนเรียก RoomManager (sync หลังจากนี้)
      if (!socket.connected) return;
      matchmaking.assertSocketNotMatching(socket.id);
      const prev = previousSeat();
      const room = ctx.rooms.rejoinRoom(roomCode, pid, socket.id, rejoinToken, { userId: user?.id ?? null, seatOwnerMergedInto, seatOwnerLookedUp: seatOwner });
      if (!room) {
        failWith('ไม่พบห้องหรือเซสชันหมดอายุ กรุณาเข้าห้องใหม่');
        return;
      }

      rejoined = true;
      ctx.timers.clear(TIMER.DISCONNECT, roomCode, pid);
      bindSocketToRoom(socket, room.code, pid);
      socket.emit(SERVER_EVENTS.REJOINED, rejoinPayload(room, pid, ctx.timers));
      roomFlow.broadcastPlayers(ctx, room);
      blockFlow.syncRoom(ctx, room.code, { only: socket.id });
      withdrawFromQueue(ctx, user?.id);
      await releasePreviousSeat(prev, { code: room.code, pid });
    } catch (err) {
      if (!err.isAppError) logger.error('rejoinRoom ล้มเหลว:', err && err.stack ? err.stack : err);
      if (rejoined) return; // กลับเข้าห้องสำเร็จไปแล้ว มีแต่ขั้นแจ้งคนอื่นที่พลาด — ไม่ส่ง rejoinFailed ซ้อนหลัง rejoined
      // โหมดปิดอยู่ (RM-18) · ไม่ใช่เจ้าของที่นั่ง (GA-13) — ข้อความเดียวกับ createRoom/joinRoom · ข้อผิดพลาดภายในไม่เปิดรายละเอียด
      failWith(err.isAppError ? err.message : REJOIN_DENIED_MESSAGE);
    }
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
      const current = ctx.rooms.requireRoom(code);
      const whoamiPlayed = current.whoamiRevealed.size > 0;
      const room = ctx.rooms.backToLobby(code);
      ctx.io.to(code).emit(SERVER_EVENTS.BACK_TO_LOBBY, { players: room.playerList() });
      roomFlow.releaseHeldSeats(ctx, room);
      if (whoamiPlayed) return whoamiMode.persistOutcome(room);
      return undefined;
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
    // ส่ง socket.id ไปด้วย: ถ้าที่นั่งถูกผูกกับ socket ใหม่แล้ว (rejoin ก่อนที่ socket เก่าจะหมดเวลา ping) การหลุดของตัวเก่าห้ามแตะที่นั่ง (review.md #121)
    const room = ctx.rooms.markDisconnected(code, pid, socket.id);
    if (!room) return;
    roomFlow.broadcastPlayers(ctx, room);
    ctx.io.to(code).emit(SERVER_EVENTS.PLAYER_DISCONNECTED, { nickname: room.nicknameOf(pid) });
    roomFlow.scheduleDisconnectTimer(ctx, code, pid);
  });
}

module.exports = registerRoomHandlers;

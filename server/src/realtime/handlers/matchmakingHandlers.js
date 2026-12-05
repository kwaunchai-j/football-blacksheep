const { CLIENT_EVENTS, SERVER_EVENTS } = require('../events');
const { safeHandler, sanitizePid, bindSocketToRoom } = require('../socketContext');
const { GameError } = require('../../shared/errors');
const { publicAvatar } = require('../../shared/avatar');
const matchmaking = require('../../game/matchmaking');
const { features } = require('../../config/features');
const userRepository = require('../../db/repositories/userRepository');
const roomFlow = require('../flows/roomFlow');
const logger = require('../../shared/logger');

// event ของคิวสุ่มหาผู้เล่น (design.md §3.11) — joinQueue / leaveQueue · server ยิง queueUpdate / matchFound / matchFailed
//
// ลำดับตอนคิวครบ (MM-4/MM-5 — หักตอนเกมเริ่มจริง):
//   1. สร้างห้องให้เอง (ค่าตั้งจาก env.matchmaking · ไม่มีใครตั้งค่าเกม — MM-7) แล้วพาทุก socket เข้าห้อง
//   2. ถ้ามีใครหลุดไปก่อน (socket หาย) → ยกเลิกทั้งเกม ไม่มีใครถูกหัก แจ้ง matchFailed
//   3. หักเหรียญทุกคนในทรานแซกชันเดียว — ใครไม่พอ = โรลแบ็กทั้งหมด คนนั้นได้ "เหรียญไม่พอ" คนอื่นได้ "จับคู่ไม่สำเร็จ" (MM-12)
//   4. startRound → เกมเริ่ม (นับสถิติ/ให้เหรียญตามปกติ — MM-9 · เป็นห้องธรรมดาห้องหนึ่ง)

function registerMatchmakingHandlers(ctx, socket) {
  socket.on(
    CLIENT_EVENTS.JOIN_QUEUE,
    safeHandler(socket, async ({ pid: rawPid, queue } = /** @type {{ pid?: string, queue?: string }} */ ({})) => {
      matchmaking.assertQueueOpen(queue); // hard (RM-4 ข) และชื่อที่ไม่มี → ไม่เข้าคิว
      const pid = sanitizePid(rawPid);
      if (!pid) throw new GameError('เซสชันไม่ถูกต้อง กรุณารีเฟรชหน้า');
      if (socket.data.roomCode) throw new GameError('ออกจากห้องปัจจุบันก่อนเข้าคิว');
      const user = await socket.data.userReady;
      // คิวนี้คือคิว standard: **guest และสมาชิกเข้าได้** (design.md MM-2 แก้ 2026-11-25 · GA-4 · จ่ายเท่ากัน MM-13)
      // คิว hard (สมาชิกเท่านั้น) ยังไม่มีโค้ด — เมื่อทำต้องเช็ก isMember (auth/membership.js) ห้ามเช็กแค่ว่ามี userId (R-16)
      // `!user` เหลือไว้กันกรณีผิดปกติ (ทุก socket ผ่านด่าน token แล้ว)
      if (!user) throw new GameError('กรุณาเข้าสู่ระบบก่อน');
      await matchmaking.assertCanAfford(user.id); // MM-11
      const row = (await userRepository.findById(user.id)) || user;
      // ระหว่าง await ข้างบน socket อาจหลุด (disconnect ผ่านไปแล้ว จะไม่มีใครถอดออกจากคิวให้) หรือเข้าห้องไปแล้ว
      if (!socket.connected) return;
      if (socket.data.roomCode) throw new GameError('ออกจากห้องปัจจุบันก่อนเข้าคิว');

      const matched = matchmaking.enqueue({
        userId: user.id,
        pid,
        socketId: socket.id,
        publicName: user.public_name,
        avatar: publicAvatar(row),
      });
      socket.data.inQueue = true;
      if (!matched) {
        broadcastQueueStatus(ctx);
        return;
      }
      await startMatchedGame(ctx, matched);
      broadcastQueueStatus(ctx);
    })
  );

  socket.on(
    CLIENT_EVENTS.LEAVE_QUEUE,
    safeHandler(socket, async () => {
      const user = await socket.data.userReady;
      if (user) matchmaking.dequeueByUser(user.id);
      else matchmaking.dequeueBySocket(socket.id);
      socket.data.inQueue = false;
      socket.emit(SERVER_EVENTS.QUEUE_LEFT, {});
      broadcastQueueStatus(ctx);
    })
  );

  // เน็ตหลุด/ปิดแท็บระหว่างรอคิว — ออกจากคิวเงียบ ๆ (รอคิวฟรี ไม่มีอะไรให้เสีย · MM-3)
  socket.on(CLIENT_EVENTS.DISCONNECT, () => {
    if (matchmaking.dequeueBySocket(socket.id)) broadcastQueueStatus(ctx);
  });
}

function broadcastQueueStatus(ctx) {
  for (const q of matchmaking.snapshot()) {
    ctx.io.to(q.socketId).emit(SERVER_EVENTS.QUEUE_UPDATE, matchmaking.statusFor(q.userId));
  }
}

async function startMatchedGame(ctx, members) {
  const cfg = matchmaking.settings();
  const sockets = members.map((m) => ({ m, socket: ctx.io.sockets.sockets.get(m.socketId) }));
  // คนที่สร้าง/เข้าห้องอื่นไปแล้วระหว่างรอคิว นับเหมือนหลุด — ห้ามดึงออกจากห้องนั้นมาเข้าเกมของคิว
  const present = sockets.filter((s) => s.socket && s.socket.connected && !s.socket.data.roomCode);

  // มีคนหลุดระหว่างจับคู่ → ไม่มีใครถูกหัก (MM-4) คนที่เหลือถูกส่งกลับไปเข้าคิวใหม่เอง
  if (present.length < members.length) {
    for (const { socket } of sockets) if (socket) socket.data.inQueue = false;
    for (const { socket } of present) {
      socket.data.inQueue = false;
      socket.emit(SERVER_EVENTS.MATCH_FAILED, { message: 'มีผู้เล่นหลุดไประหว่างจับคู่ ไม่มีใครเสียเหรียญ — กดเข้าคิวใหม่ได้เลย' });
    }
    return;
  }

  // 1. สร้างห้อง — คนแรกในคิวถือ hostId ตามโครง Room (ใช้แค่กับปุ่ม "กลับห้องรอ" หลังจบเกม) แต่เกมเริ่มเองไม่มีใครตั้งค่า
  //
  // ด่านป้องกันหลักของ pid ชนกันอยู่ที่ matchmaking.js#enqueue (กัน pid ซ้ำเข้าคิวพร้อมกันตั้งแต่ต้นทาง) ·
  // try/catch นี้เป็นด่านสำรอง (security.md #13) เผื่อ joinRoom() throw ด้วยเหตุอื่นที่ enqueue กันไม่ได้
  // (เช่น ชื่อชนกัน — แทบเป็นไปไม่ได้เพราะ public_name unique ทั้งระบบ แต่ยังดีกว่าปล่อยให้ห้องค้าง +
  // ผู้เล่นที่ไม่ได้ทำอะไรผิดไม่ได้รับ event ไหนเลยเหมือนก่อนแก้)
  const [first, ...rest] = present;
  const { room, rejoinToken: hostToken } = ctx.rooms.createRoom({
    pid: first.m.pid,
    socketId: first.socket.id,
    nickname: first.m.publicName,
    mode: cfg.mode,
    clueRounds: cfg.clueRounds,
    difficulty: 'standard', // MM-1 ระดับมาตรฐาน
    userId: first.m.userId,
    avatar: first.m.avatar,
  });
  room.matchmade = true;
  const tokens = new Map([[first.m.pid, hostToken]]);
  try {
    for (const { m, socket } of rest) {
      const { rejoinToken } = ctx.rooms.joinRoom({
        code: room.code, pid: m.pid, socketId: socket.id, nickname: m.publicName, userId: m.userId, avatar: m.avatar,
      });
      tokens.set(m.pid, rejoinToken);
    }
  } catch (err) {
    ctx.rooms.rooms.delete(room.code);
    for (const { socket } of present) {
      socket.data.inQueue = false;
      socket.emit(SERVER_EVENTS.MATCH_FAILED, { message: 'จับคู่ไม่สำเร็จ ไม่มีใครเสียเหรียญ — กดเข้าคิวใหม่ได้เลย' });
    }
    logger.error('สร้างห้องจากคิวไม่สำเร็จ:', err.message);
    return;
  }

  // 2. หักเหรียญทุกคนในทรานแซกชันเดียว (MM-5) — ก่อน bind socket เข้าห้อง เพื่อให้ยกเลิกได้สะอาดถ้าไม่ผ่าน
  let charged;
  try {
    charged = await matchmaking.chargeEntry(room.code, present.map((p) => p.m));
  } catch (err) {
    ctx.rooms.rooms.delete(room.code);
    const failedUserId = /** @type {any} */ (err).failedUserId;
    for (const { m, socket } of present) {
      socket.data.inQueue = false;
      const mine = failedUserId !== undefined && String(m.userId) === String(failedUserId);
      socket.emit(SERVER_EVENTS.MATCH_FAILED, {
        message: mine
          ? `เหรียญไม่พอสำหรับค่าเข้าคิว (${cfg.entryCoins} เหรียญ) — ยอดลดลงระหว่างรอคิว`
          : 'จับคู่ไม่สำเร็จ (ผู้เล่นคนหนึ่งมีเหรียญไม่พอ) ไม่มีใครเสียเหรียญ — กดเข้าคิวใหม่ได้เลย',
      });
    }
    if (!failedUserId) logger.error('หักค่าเข้าคิวไม่สำเร็จ:', err.message);
    return;
  }

  // 3. พาทุกคนเข้าห้อง + บอกยอดใหม่ + เริ่มเกมทันที
  const balanceOf = new Map(charged.map((c) => [String(c.userId), c.balance]));
  for (const { m, socket } of present) {
    socket.data.inQueue = false;
    bindSocketToRoom(socket, room.code, m.pid);
    socket.emit(SERVER_EVENTS.MATCH_FOUND, {
      code: room.code,
      nickname: m.publicName,
      players: room.playerList(),
      isHost: m.pid === room.hostId,
      mode: room.mode,
      difficulty: room.difficulty,
      clueRoundsRequired: room.initialClueRounds,
      rejoinToken: tokens.get(m.pid),
      matchmade: true,
      entryCoins: features.queueFee ? cfg.entryCoins : 0, // คิวฟรีใน beta (RM-5)
      balance: balanceOf.get(String(m.userId)) ?? null,
    });
  }
  try {
    const started = await ctx.rooms.startRound(room.code, room.hostId);
    roomFlow.broadcastRoundStart(ctx, started);
  } catch (err) {
    // หักไปแล้วแต่เริ่มไม่ได้ (เช่น คลังคำว่าง) — เป็นความผิดพลาดของระบบ ไม่ใช่ผู้เล่น: บันทึกไว้ ห้องยังอยู่ให้กดเริ่มเองได้
    logger.error('เกมจากคิวเริ่มไม่สำเร็จหลังหักเหรียญ:', err.message);
    ctx.io.to(room.code).emit(SERVER_EVENTS.GAME_ERROR, { message: 'เริ่มเกมไม่สำเร็จ กรุณากด "เริ่มเกม" อีกครั้ง' });
  }
}

module.exports = registerMatchmakingHandlers;

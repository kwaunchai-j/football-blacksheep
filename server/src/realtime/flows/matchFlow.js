const { SERVER_EVENTS } = require('../events');
const { bindSocketToRoom } = require('../socketContext');
const matchmaking = require('../../game/matchmaking');
const { features } = require('../../config/features');
const roomFlow = require('./roomFlow');
const blockFlow = require('./blockFlow');
const { broadcastQueueStatus } = require('./queueFlow');
const logger = require('../../shared/logger');

// ตั้งเกมจากคิว (design.md §3.11) — เรียกจาก joinQueue และหลังเลิกบล็อก (BL-3)
//
// ลำดับตอนคิวครบ (MM-4/MM-5 — หักตอนเกมเริ่มจริง):
//   1. สร้างห้องให้เอง (ค่าตั้งจาก env.matchmaking · ไม่มีใครตั้งค่าเกม — MM-7) แล้วพาทุก socket เข้าห้อง
//   2. ถ้ามีใครหลุดไปก่อน (socket หาย) → ยกเลิกทั้งเกม ไม่มีใครถูกหัก แจ้ง matchFailed
//   3. หักเหรียญทุกคนในทรานแซกชันเดียว — ใครไม่พอ = โรลแบ็กทั้งหมด คนนั้นได้ "เหรียญไม่พอ" คนอื่นได้ "จับคู่ไม่สำเร็จ" (MM-12)
//   4. startRound → เกมเริ่ม (นับสถิติ/ให้เหรียญตามปกติ — MM-9 · เป็นห้องธรรมดาห้องหนึ่ง)

// ตั้งเกมให้กลุ่มที่ดึงออกจากคิวแล้ว (matchmaking.enqueue/takeMatch คืนมา)
async function playMatch(ctx, members) {
  try {
    await startMatchedGame(ctx, members);
  } finally {
    matchmaking.finishMatching(members);
  }
}

// จับคู่ที่เพิ่งเป็นไปได้จากคนที่รออยู่แล้ว (เลิกบล็อก) — ไม่มีกลุ่มที่ครบ = ไม่ทำอะไร
async function runMatches(ctx) {
  let matched = false;
  for (let batch = matchmaking.takeMatch(); batch; batch = matchmaking.takeMatch()) {
    matched = true;
    await playMatch(ctx, batch);
  }
  if (matched) broadcastQueueStatus(ctx);
}

// โหมดคิวฟรี (beta) ไม่มีเหรียญ ข้อความจึงไม่พูดถึง (design.md RM-5 · RM-8 · review.md #131)
function matchFailedMessage(reason) {
  return `${reason}${features.queueFee ? ' ไม่มีใครเสียเหรียญ' : ''} — กดเข้าคิวใหม่ได้เลย`;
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
      socket.emit(SERVER_EVENTS.MATCH_FAILED, { message: matchFailedMessage('มีผู้เล่นหลุดไประหว่างจับคู่') });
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
      socket.emit(SERVER_EVENTS.MATCH_FAILED, { message: matchFailedMessage('จับคู่ไม่สำเร็จ') });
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
  const lateDisconnects = []; // socket ที่ตายระหว่าง await หักเหรียญ — handler 'disconnect' ผ่านไปแล้วโดยยังไม่ผูกห้อง จึงต้องตั้งสถานะหลุด+ตัวจับเวลาให้เองตรงนี้ ไม่งั้นเป็นที่นั่งผี (review.md #116 · แบบเดียวกับ rejoinRoom)
  for (const { m, socket } of present) {
    socket.data.inQueue = false;
    // roomCode มีค่าแล้ว = ไปสร้าง/เข้าห้องอื่นระหว่าง await หักเหรียญ — ไม่ดึงกลับมาเข้าเกมคิว (ที่นั่งนี้ถูกเก็บตาม grace เหมือนคนหลุด)
    if (!socket.connected || socket.data.roomCode) { lateDisconnects.push(m.pid); continue; }
    bindSocketToRoom(socket, room.code, m.pid);
    socket.emit(SERVER_EVENTS.MATCH_FOUND, {
      code: room.code,
      nickname: m.publicName,
      players: room.playerList(),
      isHost: m.pid === room.hostId,
      mode: room.mode,
      difficulty: room.difficulty,
      clueRoundsRequired: room.initialClueRounds,
      maxPlayers: room.maxPlayers,
      rejoinToken: tokens.get(m.pid),
      matchmade: true,
      entryCoins: features.queueFee ? cfg.entryCoins : 0, // คิวฟรีใน beta (RM-5)
      balance: balanceOf.get(String(m.userId)) ?? null,
    });
  }
  for (const pid of lateDisconnects) {
    ctx.rooms.markDisconnected(room.code, pid);
    roomFlow.scheduleDisconnectTimer(ctx, room.code, pid); // หมด grace แล้วถูกเอาออกจากห้องตามปกติ
  }
  blockFlow.syncRoom(ctx, room.code); // BL-5: ห้องจากคิวใช้ blockedPlayers แบบเดียวกัน (บล็อกที่เกิดคั่นระหว่างตั้งเกม)
  try {
    const started = await ctx.rooms.startRound(room.code, room.hostId);
    roomFlow.broadcastRoundStart(ctx, started);
  } catch (err) {
    // หักไปแล้วแต่เริ่มไม่ได้ (เช่น คลังคำว่าง) — เป็นความผิดพลาดของระบบ ไม่ใช่ผู้เล่น: บันทึกไว้ ห้องยังอยู่ให้กดเริ่มเองได้
    logger.error('เกมจากคิวเริ่มไม่สำเร็จหลังหักเหรียญ:', err.message);
    ctx.io.to(room.code).emit(SERVER_EVENTS.GAME_ERROR, { message: 'เริ่มเกมไม่สำเร็จ กรุณากด "เริ่มเกม" อีกครั้ง' });
  }
}

module.exports = { playMatch, runMatches };

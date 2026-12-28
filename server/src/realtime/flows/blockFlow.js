const { SERVER_EVENTS } = require('../events');
const blockRepository = require('../../db/repositories/blockRepository');
const logger = require('../../shared/logger');

// ส่ง `blockedPlayers { pids, nicknames }` = คนที่ "ผู้รับ" บล็อกไว้ (design.md BL-4) ให้แอปซ่อน — payload ของเกมไม่เปลี่ยน
// รวมคนที่ออกระหว่างเกมไปแล้ว (room.departed) เพราะคำใบ้/ผล/ตารางคะแนนยังมีชื่อเขา · nicknames = ชื่อในห้องของคนใน pids
// ตารางคะแนน/ผลรอบมีแต่ชื่อ ไม่มี pid: ผู้รับที่โหลดหน้าใหม่ไม่เคยเห็นที่นั่งของคนที่ออกไปแล้ว จึงต้องได้ชื่อไปด้วย
// คนใหม่ชื่อซ้ำกับคนที่ออกจะไม่ถูกซ่อนผิดคน: เข้าห้องได้เฉพาะตอนเป็นห้องรอ ซึ่ง departed ถูกล้างแล้ว (Room.resetRoundState)
// ส่งรายคน (socket.emit) เท่านั้น ห้ามส่งทั้งห้อง: ผู้ถูกบล็อกต้องไม่รู้ · ส่งแม้รายการว่าง ทุกคนจึงได้ event เหมือนกันไม่ว่ามีการบล็อกหรือไม่

// คิวต่อห้อง — ผลที่อ่านก่อนต้องไม่ถูกส่งทับผลที่อ่านทีหลัง
const chains = new WeakMap();

async function send(ctx, room, only) {
  const viewers = [];
  for (const [pid, socketId] of room.connections) {
    if (only && socketId !== only) continue;
    const socket = ctx.io.sockets.sockets.get(socketId);
    if (socket?.data?.user) viewers.push({ pid, socket, userId: String(socket.data.user.id) }); // บัญชีปัจจุบันของผู้รับ (GA-14)
  }
  if (viewers.length === 0) return;
  const present = [...room.players];
  const departed = [...room.departed].filter(([pid]) => !room.players.has(pid));
  const seats = [...present, ...departed]
    .filter(([, player]) => player.userId !== null && player.userId !== undefined)
    .map(([pid, player]) => ({ pid, userId: String(player.userId), nickname: player.nickname }));
  const rows = seats.length === 0 ? [] : await blockRepository.blockedSeats(viewers.map((v) => v.userId), seats.map((s) => s.userId));
  const blocked = new Set(rows.map((r) => `${r.viewerId}:${r.seatUserId}`));
  for (const viewer of viewers) {
    if (viewer.socket.data.roomCode !== room.code) continue; // ออกจากห้องไปแล้วระหว่างอ่านฐาน
    const hidden = seats.filter((s) => s.pid !== viewer.pid && blocked.has(`${viewer.userId}:${s.userId}`));
    viewer.socket.emit(SERVER_EVENTS.BLOCKED_PLAYERS, { pids: hidden.map((s) => s.pid), nicknames: hidden.map((s) => s.nickname) });
  }
}

/**
 * เรียกหลังส่ง event หลักของห้องแล้ว (เข้าห้อง · มีคนเข้า · กลับเข้า · บล็อก/เลิกบล็อก) — ไม่โยน error: พลาดแล้วเกมต้องเดินต่อ
 * @param {any} ctx
 * @param {string} code
 * @param {{ only?: string }} [options] only = socket.id เดียวที่จะส่งให้
 */
function syncRoom(ctx, code, { only } = {}) {
  const room = ctx.rooms.getRoom(code);
  if (!room) return Promise.resolve();
  const next = (chains.get(room) || Promise.resolve())
    .then(() => send(ctx, room, only))
    .catch((err) => logger.error('ส่งรายการผู้เล่นที่บล็อกไม่สำเร็จ:', err.message));
  chains.set(room, next);
  return next;
}

module.exports = { syncRoom };

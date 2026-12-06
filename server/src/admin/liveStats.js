const { ROOM_STATUS } = require('../game/constants');

// ภาพ "ตอนนี้" ของ server สำหรับหน้า dashboard แอดมิน — อ่านจากหน่วยความจำของโพรเซส (socket.io + RoomManager) ไม่แตะฐานข้อมูล
// realtime/index.js เรียก attach(ctx, httpServer) ตอนประกอบ server (แบบเดียวกับ sessionRevocation.attachIo) · Set เพื่อให้เทสต์ที่ยก
// server หลายตัวในโพรเซสเดียวไม่ทับกัน · ถอดออกเองเมื่อ http server ปิด · process เดียว (C-5 · R-14) จึงไม่ต้องรวมข้าม instance
const attached = new Set();

function attach(ctx, httpServer) {
  attached.add(ctx);
  if (httpServer && typeof httpServer.once === 'function') httpServer.once('close', () => attached.delete(ctx));
}

function snapshotOf({ io, rooms }) {
  const sockets = io.of('/').sockets;
  const userIds = new Set();
  for (const socket of sockets.values()) {
    const id = socket.data?.user?.id;
    if (id !== undefined && id !== null) userIds.add(String(id));
  }

  const byMode = {};
  let lobby = 0;
  let inGame = 0;
  let connectedPlayers = 0;
  for (const room of rooms.rooms.values()) {
    byMode[room.mode] = (byMode[room.mode] || 0) + 1;
    if (room.status === ROOM_STATUS.LOBBY) lobby += 1;
    else inGame += 1;
    connectedPlayers += room.connections.size;
  }
  return {
    onlineSockets: sockets.size,
    onlineAccounts: userIds.size,
    rooms: { total: rooms.rooms.size, lobby, inGame, byMode },
    playersInRooms: connectedPlayers,
  };
}

// รวมทุก server ที่ลงทะเบียน (ปกติมีตัวเดียว) · ยังไม่มี realtime = null (ไม่ใช่ 0 — แยก "ไม่รู้" ออกจาก "ไม่มีใคร")
function snapshot() {
  let total = null;
  for (const ctx of attached) {
    const s = snapshotOf(ctx);
    if (total === null) {
      total = s;
      continue;
    }
    total.onlineSockets += s.onlineSockets;
    total.onlineAccounts += s.onlineAccounts;
    total.playersInRooms += s.playersInRooms;
    total.rooms.total += s.rooms.total;
    total.rooms.lobby += s.rooms.lobby;
    total.rooms.inGame += s.rooms.inGame;
    for (const [mode, n] of Object.entries(s.rooms.byMode)) total.rooms.byMode[mode] = (total.rooms.byMode[mode] || 0) + n;
  }
  return total;
}

module.exports = { attach, snapshot };

const { SERVER_EVENTS } = require('../events');
const { whoamiView } = require('../payloads');

// เชื่อมโหมดใครคือใคร (game/modes/whoamiMode.js) เข้ากับ socket
// ทุกคนได้ข้อมูลไม่เหมือนกัน (ห้ามให้เจ้าตัวเห็นชื่อของตัวเองก่อนกดดู) จึงส่งแยกทีละ socket เสมอ ห้าม broadcast ทั้งห้อง
function sendViews(ctx, room, event) {
  for (const pid of room.assignments.keys()) {
    const socketId = room.socketIdOf(pid);
    if (socketId) ctx.io.to(socketId).emit(event, whoamiView(room, pid)); // หลุดอยู่ = ได้ข้อมูลตอน rejoin แทน
  }
}

const broadcastRoundStart = (ctx, room) => sendViews(ctx, room, SERVER_EVENTS.WHOAMI_ROUND_STARTED);
const broadcastUpdate = (ctx, room) => sendViews(ctx, room, SERVER_EVENTS.WHOAMI_UPDATE);

module.exports = { broadcastRoundStart, broadcastUpdate };

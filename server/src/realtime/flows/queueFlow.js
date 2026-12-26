const { SERVER_EVENTS } = require('../events');
const matchmaking = require('../../game/matchmaking');

// การแจ้ง/ถอนคิวที่ใช้ทั้ง handler ของคิวและของห้อง

function broadcastQueueStatus(ctx) {
  for (const q of matchmaking.snapshot()) {
    ctx.io.to(q.socketId).emit(SERVER_EVENTS.QUEUE_UPDATE, matchmaking.statusFor(q.userId));
  }
}

// เข้าห้องได้แล้ว (สร้าง/เข้า/กลับเข้า) → ถอนคิวของบัญชีนี้ทันที ไม่ให้ถูกจับคู่ซ้อนอีกเกม (review.md #129)
function withdrawFromQueue(ctx, userId) {
  if (userId === undefined || userId === null) return;
  const row = matchmaking.dequeueByUser(userId);
  if (!row) return;
  ctx.io.to(row.socketId).emit(SERVER_EVENTS.QUEUE_LEFT, {});
  broadcastQueueStatus(ctx);
}

module.exports = { broadcastQueueStatus, withdrawFromQueue };

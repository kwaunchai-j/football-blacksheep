const blockRepository = require('../db/repositories/blockRepository');
const matchmaking = require('../game/matchmaking');
const blockFlow = require('./flows/blockFlow');
const matchFlow = require('./flows/matchFlow');
const logger = require('../shared/logger');

// หลังบล็อก/เลิกบล็อก (design.md BL-1 · BL-3 · BL-4) — ใช้ร่วมกันทั้ง socket blockPlayer และ DELETE /api/blocks/:userId
// แบบเดียวกับ betaFrameNotifier: realtime/index.js เรียก attach(ctx, httpServer) ตอนประกอบ server

const attached = new Set();

function attach(ctx, httpServer) {
  attached.add(ctx);
  if (httpServer && typeof httpServer.once === 'function') httpServer.once('close', () => attached.delete(ctx));
}

async function refreshQueueRow(userId) {
  if (!matchmaking.snapshot().some((q) => String(q.userId) === String(userId))) return;
  matchmaking.setExcluded(userId, await blockRepository.relatedIds(userId));
}

// เรียก **หลัง** เขียนฐานสำเร็จ · ไม่โยน error (แถวบล็อกบันทึกแล้ว การแจ้งพลาดต้องไม่กลายเป็นความล้มเหลว)
// changed = false (บล็อกซ้ำ · เลิกบล็อกที่ไม่มีแถว) → ส่งรายการให้ผู้บล็อกอย่างเดียว ไม่แตะคิว (security.md #72)
async function afterBlockChange(blockerId, blockedId, { changed = true } = {}) {
  if (changed) matchmaking.bumpBlockEpoch(blockerId, blockedId); // ต้องก่อน await ใด ๆ — สองคนนี้ถ้ากำลังอ่านรายการก่อนเข้าคิวจะอ่านใหม่
  try {
    if (changed) {
      await refreshQueueRow(blockerId);
      await refreshQueueRow(blockedId);
    }
    for (const ctx of attached) {
      // เฉพาะ socket ของผู้บล็อกเอง — ผู้ถูกบล็อกไม่ได้รับอะไร
      for (const socket of ctx.io.sockets.sockets.values()) {
        if (String(socket.data?.user?.id) !== String(blockerId) || !socket.data.roomCode) continue;
        await blockFlow.syncRoom(ctx, socket.data.roomCode, { only: socket.id });
      }
      if (changed) await matchFlow.runMatches(ctx); // เลิกบล็อกอาจทำให้คนที่รออยู่จับคู่กันได้
    }
  } catch (err) {
    logger.error('อัปเดตหลังเปลี่ยนการบล็อกไม่สำเร็จ:', err.message);
  }
}

module.exports = { attach, afterBlockChange };

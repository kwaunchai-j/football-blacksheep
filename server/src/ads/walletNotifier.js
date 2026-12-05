const sessionRevocation = require('../auth/sessionRevocation');
const logger = require('../shared/logger');

// แจ้ง client ว่ายอดเหรียญเปลี่ยน (event `walletUpdated` · design.md AD-3) — ส่งเข้า room `user:<id>` ของเจ้าของบัญชีคนเดียว
// เรียกจากโค้ดที่ให้เหรียญ (T-1603 หลัง COMMIT) ไม่ใช่จาก client · client ที่ไม่ได้ต่อ socket ใช้ GET /api/ads/rewarded/ticket/:ticket แทน
//
// ต้องการ socket.io server ของโพรเซส: realtime/index.js เรียก attachIo(io, httpServer) ตอนประกอบ server (เหมือน sessionRevocation)
// ถ้ายังไม่มี io emitWalletUpdated คืน false (ไม่โยน) เพื่อไม่ให้การให้เหรียญล้มเพราะแค่แจ้งไม่ได้
const { SERVER_EVENTS } = require('../realtime/events');
const WALLET_UPDATED = SERVER_EVENTS.WALLET_UPDATED;

const attachedIo = new Set();

function attachIo(io, httpServer) {
  attachedIo.add(io);
  if (httpServer && typeof httpServer.once === 'function') httpServer.once('close', () => attachedIo.delete(io));
}

/**
 * @param {number|string} userId เจ้าของบัญชีเท่านั้น
 * @param {{ balance: number, coins?: number }} payload มีแค่ตัวเลขที่ client ต้องใช้ ห้ามใส่ ticket/reference
 * @returns {boolean} true เมื่อมี io อย่างน้อยหนึ่งตัวรับไปส่ง
 */
function emitWalletUpdated(userId, payload) {
  let delivered = false;
  for (const io of attachedIo) {
    try {
      io.to(sessionRevocation.userRoom(userId)).emit(WALLET_UPDATED, { balance: payload.balance, coins: payload.coins });
      delivered = true;
    } catch (err) {
      logger.error(`ส่ง walletUpdated ให้ user ${userId} ไม่สำเร็จ:`, err.message);
    }
  }
  return delivered;
}

module.exports = { WALLET_UPDATED, attachIo, emitWalletUpdated };

const sessionRevocation = require('../auth/sessionRevocation');
const logger = require('../shared/logger');
const { SERVER_EVENTS } = require('./events');

// แจ้งผู้เล่นว่า "เพิ่งได้กรอบ beta ครั้งแรก" (event `betaFrameGranted` · design.md RM-17 · plan.md T-2722)
// — ส่งเข้า room `user:<id>` ของเจ้าของบัญชีคนเดียว (MA-16) ไม่ใช่ห้องเกม และไม่อยู่ใน payload ผลเกมที่ส่งทั้งห้อง
// เรียกหลัง COMMIT ของการแจกเท่านั้น (จาก game/eventFrames) · ไม่มี io = คืน false ไม่โยน (การแจ้งพลาดต้องไม่ล้มการจบเกม)
// แบบเดียวกับ ads/walletNotifier: realtime/index.js เรียก attachIo(io, httpServer) ตอนประกอบ server
const BETA_FRAME_GRANTED = SERVER_EVENTS.BETA_FRAME_GRANTED;

const attachedIo = new Set();

function attachIo(io, httpServer) {
  attachedIo.add(io);
  if (httpServer && typeof httpServer.once === 'function') httpServer.once('close', () => attachedIo.delete(io));
}

/**
 * @param {number|string} userId เจ้าของบัญชีที่เพิ่งได้กรอบ
 * @param {string} frameCode รหัสกรอบ (payload มีแค่ฟิลด์นี้)
 * @returns {boolean} true เมื่อมี io อย่างน้อยหนึ่งตัวรับไปส่ง
 */
function emitBetaFrameGranted(userId, frameCode) {
  let delivered = false;
  for (const io of attachedIo) {
    try {
      io.to(sessionRevocation.userRoom(userId)).emit(BETA_FRAME_GRANTED, { frameCode });
      delivered = true;
    } catch (err) {
      logger.error(`ส่ง betaFrameGranted ให้ user ${userId} ไม่สำเร็จ:`, err.message);
    }
  }
  return delivered;
}

module.exports = { BETA_FRAME_GRANTED, attachIo, emitBetaFrameGranted };

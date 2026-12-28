const { withTransaction } = require('../db/pool');
const logger = require('../shared/logger');

// ฟังก์ชันเดียวที่ "ยกเลิก token ของบัญชี" แล้ว "ตัด socket ที่เชื่อมอยู่" (design.md MA-16 · MD-7 · plan.md T-1407 · security.md #32)
//
// กติกา: **ทุกจุดที่เพิ่ม users.token_version หรือตั้ง users.is_active = false ต้องผ่านไฟล์นี้เท่านั้น**
// (logout · ปิดบัญชีโดยแอดมิน · รวม guest เข้าสมาชิกที่มีอยู่ T-1404 · guest → สมาชิกใหม่ T-1403) — ห้ามเขียน
// `UPDATE users SET token_version` / `is_active` ในที่อื่น ไม่งั้นก็ย้อนกลับไปเป็นช่องเดิม (socket เก่าเล่นต่อได้หลัง token ตาย)
// ตัด socket ด้วย io.in('user:<id>').disconnectSockets(true) **หลัง COMMIT เท่านั้น** — ทรานแซกชัน ROLLBACK = ไม่ตัดใคร
// process เดียว (C-5 · R-14) จึงไม่ต้องมี adapter ข้าม instance — ถ้าวันหนึ่งรันหลาย instance ต้องกลับไปที่ system-analyst

const userRoom = (userId) => `user:${userId}`;

// socket.io server ที่ลงทะเบียนไว้ (realtime/index.js เรียก attachIo ตอนประกอบ server) · Set เพื่อให้เทสต์ที่ยก server หลายตัว
// ในโพรเซสเดียวไม่ทับกัน · ถอดออกเองเมื่อ http server ปิด
const attachedIo = new Set();

function attachIo(io, httpServer) {
  attachedIo.add(io);
  if (httpServer && typeof httpServer.once === 'function') httpServer.once('close', () => attachedIo.delete(io));
}

// ตัด socket ทุกตัวของบัญชีนี้ — เรียกหลัง COMMIT เท่านั้น (ใช้ผ่าน withRevocation / revokeUserSessions / setAccountActive)
function disconnectUserSockets(userId) {
  for (const io of attachedIo) {
    try {
      io.in(userRoom(userId)).disconnectSockets(true);
    } catch (err) {
      logger.error(`ตัด socket ของ user ${userId} ไม่สำเร็จ:`, err.message);
    }
  }
}

// รัน fn ในทรานแซกชันเดียว · tx.revoke(userId, { deactivate }) เพิ่ม token_version (และตั้ง is_active=false ถ้า deactivate)
// ภายในทรานแซกชันนั้น แล้วจดว่าต้องตัด socket ของ userId · หลัง COMMIT สำเร็จจึงตัดจริง · ถ้า fn throw → ROLLBACK ไม่ตัดใคร
// **จุดเกาะของงานที่ยังไม่มี**: การรวม guest เข้าสมาชิก (T-1404 · ทั้งแถว guest) และ guest → สมาชิกใหม่ (T-1403)
// ต้องเรียก tx.revoke ตัวนี้ภายในทรานแซกชันของตัวเอง — ห้ามเขียนตัด socket เอง
/**
 * @template T
 * @param {(tx: { client: any, revoke: (userId: number|string, opts?: { deactivate?: boolean }) => Promise<{ id: string, public_name: string, is_active: boolean, token_version: number } | null> }) => Promise<T>} fn
 * @returns {Promise<T>}
 */
async function withRevocation(fn) {
  const revoked = new Set();
  const result = await withTransaction(async (client) => {
    const tx = {
      client,
      async revoke(userId, { deactivate = false } = {}) {
        const { rows } = await client.query(
          `UPDATE users SET token_version = token_version + 1${deactivate ? ', is_active = false' : ''}, updated_at = now()
            WHERE id = $1
            RETURNING id, public_name, is_active, token_version`,
          [userId]
        );
        if (!rows[0]) return null;
        revoked.add(String(userId));
        return rows[0];
      },
    };
    return fn(tx);
  });
  for (const id of revoked) disconnectUserSockets(id);
  return result;
}

// token ทุกใบของบัญชีนี้ใช้ไม่ได้ทันที + socket หลุด (logout / "ออกจากระบบทุกเครื่อง" · MA-4) — คืน token_version ใหม่ หรือ null ถ้าไม่มีบัญชี
async function revokeUserSessions(userId) {
  const row = await withRevocation((tx) => tx.revoke(userId));
  return row ? row.token_version : null;
}

// ปิด/เปิดบัญชีด้วยมือ (MD-7) — ปิด = is_active=false + เพิ่ม token_version + ตัด socket · เปิด = is_active=true เฉย ๆ
// (token ที่ถูกเพิ่มเวอร์ชันตอนปิดตายถาวรอยู่แล้ว · ไม่มี socket ให้ตัด) · คืนแถว { id, public_name, is_active } หรือ null
async function setAccountActive(userId, active) {
  if (active) {
    return withTransaction(async (client) => {
      const { rows } = await client.query(
        'UPDATE users SET is_active = true, updated_at = now() WHERE id = $1 RETURNING id, public_name, is_active',
        [userId]
      );
      return rows[0] || null;
    });
  }
  return withRevocation((tx) => tx.revoke(userId, { deactivate: true }));
}

module.exports = { userRoom, attachIo, disconnectUserSockets, withRevocation, revokeUserSessions, setAccountActive };

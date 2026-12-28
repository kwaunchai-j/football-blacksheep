const { env } = require('../config/env');
const logger = require('../shared/logger');
const { requestKey } = require('./rateLimit');

// เพดานการเชื่อมต่อ socket ที่เปิดพร้อมกันต่อ IP (security.md #67) — นับที่ชั้น engine.io เพราะการเชื่อมต่อที่ไม่เคยผ่านด่าน token
// ก็กินหน่วยความจำเหมือนกัน · IP คิดแบบเดียวกับตัวจำกัดความถี่ (TRUST_PROXY ผิด = ทุกคนใช้ถังเดียว เพดานจะกลายเป็นของทั้งระบบ)

const WARN_EVERY_MS = 60 * 1000;

function limitConnections() {
  const open = new Map(); // key ของ IP -> จำนวนการเชื่อมต่อที่เปิดอยู่
  let warnedAt = 0;
  const max = () => env.socket.maxConnectionsPerIp;

  // ห้ามเขียน IP ลง log (design.md DL-12)
  function warn() {
    if (Date.now() - warnedAt < WARN_EVERY_MS) return;
    warnedAt = Date.now();
    logger.warn(`ปฏิเสธการเชื่อมต่อ: IP หนึ่งเปิดครบ ${max()} การเชื่อมต่อ (SOCKET_MAX_CONNECTIONS_PER_IP) · ถ้าผู้เล่นทั่วไปโดน ให้ตรวจ TRUST_PROXY`);
  }

  return {
    // ด่านก่อนสร้างการเชื่อมต่อใหม่ (การ upgrade ของการเชื่อมต่อเดิมไม่ผ่านตรงนี้)
    allowRequest(req, done) {
      const allowed = (open.get(requestKey(req)) || 0) < max();
      if (!allowed) warn();
      done(null, allowed);
    },
    // นับจริงตอนการเชื่อมต่อเกิด/ปิด · คำขอที่เข้ามาพร้อมกันอาจผ่านด่านบนเกินเพดาน จึงตัดซ้ำตรงนี้
    watch(engine) {
      engine.on('connection', (connection) => {
        const key = requestKey(connection.request);
        const count = (open.get(key) || 0) + 1;
        open.set(key, count);
        connection.once('close', () => {
          const left = open.get(key) - 1;
          if (left > 0) open.set(key, left);
          else open.delete(key);
        });
        if (count > max()) {
          warn();
          connection.close(true);
        }
      });
    },
  };
}

module.exports = { limitConnections };

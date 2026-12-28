// ด่านข้อมูลขาเข้าต่อการเชื่อมต่อ (security.md #78 · #80) — ดักที่ชั้น engine.io ก่อนถึง socket.io: ผ่านเฉพาะรูปแบบที่ client
// ของเราส่งจริง แล้วจำกัดปริมาณ · server รับ websocket อย่างเดียว (index.js) · ค่าทั้งหมดกันการยิงถล่ม ไม่ใช่กติกาเกม
const logger = require('../shared/logger');

// ข้อความใหญ่สุดที่ client จริงส่งคือ token/pid/คำใบ้ (60 ตัวอักษร)/คำถาม (120) — ไม่ถึง 1 KB · เผื่อไว้ 16 เท่า
const MAX_MESSAGE_BYTES = 16 * 1024;
// ก่อนผ่านด่าน client จริงส่ง CONNECT ใบเดียว (token ราว 300 ไบต์) กับ pong
const MAX_PREAUTH_PACKETS = 30;
const MAX_PREAUTH_BYTES = 8 * 1024;
// หลังผ่านด่าน: เกมยอม 120 event/นาที (rateLimit.js) — เกินระดับนี้มีแต่สคริปต์
const WINDOW_MS = 10 * 1000;
const MAX_PACKETS_PER_WINDOW = 500;
const MAX_BYTES_PER_WINDOW = 256 * 1024;
// ผู้ส่งที่ไม่ยอมอ่านคำตอบ: คำตอบค้างรอส่งเกินนี้ = ตัด
const MAX_UNSENT_PACKETS = 500;
const MAX_UNSENT_BYTES = 512 * 1024;
// ws ตอบ ping ให้เองโดยไม่ผ่าน engine.io · client จริงห่างกันเป็นสิบวินาที
const MAX_PINGS_PER_WINDOW = 100;
// client จริงไม่หั่นข้อความเล็กขนาดนี้ · ค่าตั้งต้นของ ws (16,384 ชิ้น) กินหน่วยความจำเกินตัวข้อความหลายเท่า
const MAX_FRAGMENTS = 64;
// ชิ้น TCP ที่รอประกอบเป็นข้อความ: ข้อความ 16 KB ปกติใช้หลักสิบชิ้น · ค่าตั้งต้นของ ws คือ 262,144
const MAX_BUFFERED_CHUNKS = 256;
const WARN_EVERY_MS = 60 * 1000;

// ทุกอย่างที่ client ของเรา (แอป · เว็บ · บอต) ส่งมี 4 แบบ: pong · CONNECT เข้า namespace หลัก ('0' + auth) ·
// DISCONNECT ('1') · EVENT ไม่มี ack ('2[') — ไม่มี binary · อย่างอื่นตัดทันที เพราะ socket.io-parser อ่านหลวมกว่านี้
// (เช่นช่องว่างนับเป็นชนิด 0) การไล่ปิดทีละรูปแบบจึงไม่ครบ
function isClientPacket({ type, data }) {
  if (type === 'pong') return !data;
  if (type !== 'message' || typeof data !== 'string') return false;
  return data === '0' || data.startsWith('0{') || data === '1' || data.startsWith('2[');
}

function unsentBytes(conn) {
  let total = 0;
  for (const packet of conn.writeBuffer) total += packet.data?.length || 0;
  return total;
}

function limitInbound() {
  const state = new WeakMap(); // engine.io socket -> ยอดที่รับมา
  let warnedAt = 0;

  const fresh = (authed) => ({ authed, packets: 0, bytes: 0, since: Date.now() });

  // ตัดทันที: ทิ้งคำตอบที่ค้าง และไม่รอ close handshake ของฝั่งที่ยิง
  function drop(conn) {
    if (conn.readyState !== 'open') return;
    // ห้ามเขียน IP ลง log (design.md DL-12)
    if (Date.now() - warnedAt >= WARN_EVERY_MS) {
      warnedAt = Date.now();
      logger.warn('ตัดการเชื่อมต่อ: ส่งข้อมูลเกินเพดานขาเข้า (realtime/floodGuard.js)');
    }
    const ws = conn.transport?.socket;
    conn.close(true);
    ws?.terminate();
  }

  function count(conn, bytes) {
    const used = state.get(conn);
    if (!used || conn.readyState !== 'open') return;
    // ก่อนผ่านด่านไม่มีรอบใหม่ — การเชื่อมต่อแบบนั้นอยู่ได้ไม่เกิน connectTimeout ของ socket.io
    if (used.authed && Date.now() - used.since >= WINDOW_MS) Object.assign(used, fresh(true));
    used.packets += 1;
    used.bytes += bytes;
    const over = used.authed
      ? used.packets > MAX_PACKETS_PER_WINDOW || used.bytes > MAX_BYTES_PER_WINDOW
      : used.packets > MAX_PREAUTH_PACKETS || used.bytes > MAX_PREAUTH_BYTES;
    if (over || conn.writeBuffer.length > MAX_UNSENT_PACKETS || unsentBytes(conn) > MAX_UNSENT_BYTES) drop(conn);
  }

  function limitPings(ws) {
    let pings = 0;
    let since = Date.now();
    ws.on('ping', () => {
      if (Date.now() - since >= WINDOW_MS) {
        pings = 0;
        since = Date.now();
      }
      pings += 1;
      if (pings > MAX_PINGS_PER_WINDOW) ws.terminate();
    });
  }

  // ครอบ ws ทุกตัวตั้งแต่ชั้น upgrade
  const hardened = new WeakSet();
  function hardenWs(engine) {
    const wsServer = engine.ws;
    if (hardened.has(wsServer)) return;
    hardened.add(wsServer);
    wsServer.options.maxFragments = MAX_FRAGMENTS;
    wsServer.options.maxBufferedChunks = MAX_BUFFERED_CHUNKS;
    const handleUpgrade = wsServer.handleUpgrade.bind(wsServer);
    wsServer.handleUpgrade = (req, socket, head, done) => {
      // ?sid= คือการอัปเกรดจาก polling ซึ่งปิดแล้ว — engine.io ยังรับไว้รอได้ 10 วินาทีต่อสาย และไม่นับในเพดานต่อ IP
      if (req._query?.sid) return socket.destroy();
      return handleUpgrade(req, socket, head, (ws, request) => {
        limitPings(ws);
        done(ws, request);
      });
    };
  }

  return {
    drop,
    // ผ่านด่าน token แล้ว — เปลี่ยนจากเพดานก่อนผ่านด่านเป็นเพดานต่อรอบเวลา
    authenticated(conn) {
      const used = state.get(conn);
      if (used && !used.authed) Object.assign(used, fresh(true));
    },
    watch(engine, httpServer) {
      // engine.io สร้าง ws server ตัวใหม่ทุกครั้งที่ httpServer เริ่ม listen (ลงทะเบียนไว้ก่อนเรา) — ต้องตั้งซ้ำหลังจากนั้น
      hardenWs(engine);
      httpServer.on('listening', () => hardenWs(engine));

      engine.on('connection', (conn) => {
        state.set(conn, fresh(false));
        conn.on('packet', (packet) => {
          if (!isClientPacket(packet)) return drop(conn);
          return count(conn, packet.data ? packet.data.length : 0);
        });
      });
    },
  };
}

module.exports = { limitInbound, MAX_MESSAGE_BYTES };

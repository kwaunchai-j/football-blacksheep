// เพดานระดับ HTTP กันคำขอที่ส่งไม่จบ/หั่นเป็นชิ้นจิ๋ว (security.md #79) — ค่ากันการยิงถล่ม ไม่ใช่กติกาเกม
const http = require('http');

// body ทุกชิ้นถูกเก็บแยกก้อนจนกว่าจะอ่านจบ — ชิ้นจิ๋วจำนวนมากกินหน่วยความจำเกินขนาดจริงหลายสิบเท่า โดยยังไม่ถึงเพดานขนาดใด
const FREE_CHUNKS = 512;
// เกิน FREE_CHUNKS แล้วต้องเฉลี่ยชิ้นละเท่านี้ขึ้นไป · แพ็กเก็ตเน็ตปกติราว 1,400 ไบต์ จึงอัปโหลดใหญ่บนเน็ตช้าไม่โดน
const MIN_AVG_CHUNK_BYTES = 256;

// ค่าตั้งต้นของ Node ให้รับคำขอได้ 5 นาที · คำขอของเกมเล็กมาก
const HTTP_TIMEOUTS = Object.freeze({
  headersTimeout: 15 * 1000,
  requestTimeout: 30 * 1000,
  connectionsCheckingInterval: 5 * 1000, // รอบที่ Node ตรวจสองค่าข้างบน
});

// คำขอที่ส่งรัวบนสายเดียวโดยไม่อ่านคำตอบ (pipelining) กองในหน่วยความจำได้ (security.md #81)
// ครบแล้ว Node ตอบ Connection: close ให้ client ต่อสายใหม่เอง
const MAX_REQUESTS_PER_SOCKET = 100;

// ต้องเรียกตอน 'request' ก่อนตัวอ่านทุกตัว (middleware ตัวแรกของ app) — Node ส่ง body เข้า req หลังจากนั้น จึงนับได้ตั้งแต่ชิ้นแรก
// นับที่ push แทนการฟัง 'data' เพราะฟัง 'data' จะดูดข้อมูลไปก่อนตัวอ่าน body
function limitBodyChunks(req, res, next) {
  const { push } = req;
  let chunks = 0;
  let bytes = 0;
  req.push = function countedPush(chunk, encoding) {
    if (chunk !== null) {
      chunks += 1;
      bytes += chunk.length;
      if (chunks > FREE_CHUNKS && bytes < chunks * MIN_AVG_CHUNK_BYTES) {
        if (!this.destroyed) this.destroy(); // ปิดสายเลย — ส่วนที่เหลือไม่ถูกเก็บ
        return false;
      }
    }
    return push.call(this, chunk, encoding);
  };
  // ถ้าตอบไปก่อนอ่าน body Node จะทิ้งส่วนที่เหลือโดยไม่ผ่าน push — นับไม่ได้และยังเสีย CPU แกะชิ้นจิ๋วได้ไม่จำกัด
  // read(0) = บอกว่ามีคนอ่านแล้ว · พอตอบเสร็จค่อยระบายทิ้งเอง ให้ยังผ่านตัวนับ
  req.read(0);
  res.once('finish', () => req.resume());
  next();
}

function createHttpServer(app, timeouts = HTTP_TIMEOUTS) {
  const server = http.createServer({ ...timeouts }, app);
  server.maxRequestsPerSocket = MAX_REQUESTS_PER_SOCKET;
  return server;
}

module.exports = { limitBodyChunks, createHttpServer, HTTP_TIMEOUTS };

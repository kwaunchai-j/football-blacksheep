// เซิร์ฟเวอร์ตัวจริงใน process ลูก สำหรับ tests/socket-fuzz.test.js — ต้องเป็น process แยกเพื่อให้ "process ดับ" (exit) เห็นได้จริง
// รับ DATABASE_URL / RELEASE_MODE / JWT_SECRET จาก env ที่ตัวแม่ตั้ง · พิมพ์ `READY <port>` เมื่อพร้อม · ไม่มีด่านดักข้อผิดพลาดของ process เพิ่มเอง (ต้องเป็นโค้ดจริงที่รอดเอง)
const http = require('http');
const createApp = require('../../server/src/app');
const createRealtimeServer = require('../../server/src/realtime');

const server = http.createServer(createApp());
createRealtimeServer(server);
server.listen(0, '127.0.0.1', () => console.log(`READY ${server.address().port}`));

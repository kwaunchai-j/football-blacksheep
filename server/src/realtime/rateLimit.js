const { ipKeyGenerator } = require('express-rate-limit');
const { CLIENT_EVENTS, SERVER_EVENTS } = require('./events');
const { env } = require('../config/env');

// ด่านความถี่ของช่องทาง socket — คู่ขนานกับ api/middlewares/rateLimiters.js ที่คุมฝั่ง HTTP
//
// ทำไมต้องมีของตัวเอง: express-rate-limit ทำงานกับ (req, res) เท่านั้น ครอบ socket ไม่ได้เลย
// การสร้างห้องซึ่งเป็น action ที่แพงที่สุด (เสียเหรียญ/บัตรผ่านจริง) วิ่งบน socket ล้วน จึงเคยไม่มีเพดานใดๆ
//
// เก็บตัวนับไว้ในหน่วยความจำของ process เหมือน MemoryStore ของ express-rate-limit
// ข้อจำกัดเดียวกับที่ห้องเกมและบัตรผ่าน guest มีอยู่แล้ว: รันหลาย instance เมื่อไรต้องย้ายไป Redis พร้อมกันทั้งชุด

const WINDOW_MS = 60 * 1000;

// เพดานของ event ที่ "แพง" — นับตาม IP เพื่อไม่ให้เปิด socket ใหม่รัวๆ แล้วหนีเพดานได้
// (ตัวเลขยกมาจาก roomCreateLimiter เดิมที่เขียนไว้ฝั่ง HTTP แต่ไม่เคยได้ทำงาน)
// เผื่อไว้สำหรับกลุ่มที่เล่นด้วยกันหลังเราเตอร์ตัวเดียว (NAT) ซึ่งเห็นเป็น IP เดียวกันทั้งวง
const PER_IP_RULES = {
  [CLIENT_EVENTS.CREATE_ROOM]: { limit: 10, message: 'สร้างห้องถี่เกินไป กรุณารอสักครู่' },
  [CLIENT_EVENTS.JOIN_ROOM]: { limit: 60, message: 'เข้าห้องถี่เกินไป กรุณารอสักครู่' },
  [CLIENT_EVENTS.REJOIN_ROOM]: { limit: 60, message: 'เชื่อมต่อใหม่ถี่เกินไป กรุณารอสักครู่' },
};

// event ที่ "การถูกทิ้งทำให้ผู้ใช้เสียของ" ต้องมีถังของตัวเอง ห้ามอยู่ในถังรวม
// leaveRoom: ถ้าถูกทิ้งเพราะถังรวมเต็ม server จะไม่เคยเห็นการออกห้อง -> คนอื่นในห้องเห็นผู้เล่นค้างจนหมด grace period
// (roomHandlers.js) = guest เสียบัตรผ่านที่แลกมาด้วยการดูโฆษณาไปฟรีๆ นับต่อการเชื่อมต่อ เพราะคนออกจากห้อง
// จริงๆ ทำได้ไม่กี่ครั้งต่อนาที แต่ต้องไม่ถูกการยิง event อื่นรัวๆ เบียดจนไม่เหลือโควตา
const PER_SOCKET_EVENT_RULES = {
  [CLIENT_EVENTS.LEAVE_ROOM]: { limit: 60, message: 'ออกจากห้องถี่เกินไป กรุณารอสักครู่' },
  // รายงานผู้เล่น: ถังของตัวเอง ชั้นแรกกันยิงถล่ม · เพดานต่อผู้รายงานต่อห้อง (MD-9) อยู่ที่ handler อีกชั้น
  [CLIENT_EVENTS.REPORT_PLAYER]: { limit: 10, message: 'รายงานถี่เกินไป กรุณารอสักครู่' },
  // บล็อกผู้เล่น (BL-1): เขียนฐานทุกครั้ง มีถังของตัวเอง
  [CLIENT_EVENTS.BLOCK_PLAYER]: { limit: 20, message: 'บล็อกถี่เกินไป กรุณารอสักครู่' },
  // เข้า/ออกคิว: ถังของตัวเอง ไม่ใช้ร่วมกับ createRoom (MM-10) — กดเข้า-ออกรัว ๆ ต้องไม่กินโควตาสร้างห้อง
  [CLIENT_EVENTS.JOIN_QUEUE]: { limit: 20, message: 'เข้าคิวถี่เกินไป กรุณารอสักครู่' },
  [CLIENT_EVENTS.LEAVE_QUEUE]: { limit: 20, message: 'ออกจากคิวถี่เกินไป กรุณารอสักครู่' },
};

// เพดานรวมของทุก event ที่เหลือ (ใบ้/โหวต/ตอบ/กดพร้อม) — นับต่อ "หนึ่งการเชื่อมต่อ" ไม่ใช่ต่อ IP
// เพราะผู้เล่นทั้งวงที่อยู่ WiFi เดียวกันต้องยิง event ของตัวเองได้เต็มที่โดยไม่กินโควตาของเพื่อน
// เกมจริงยิงไม่เกินหลักสิบครั้งต่อนาทีต่อคน ค่านี้จึงกันแต่สคริปต์ ไม่แตะคนเล่นปกติ
const PER_SOCKET_LIMIT = 120;
const PER_SOCKET_MESSAGE = 'ส่งคำสั่งถี่เกินไป กรุณารอสักครู่';

/** @type {Map<string, { count: number, resetAt: number }>} */
const buckets = new Map();

// กวาดของหมดอายุแบบขี้เกียจ (ตอนที่ Map ใหญ่พอจะคุ้ม) แทนการตั้ง setInterval ค้างไว้ตลอดอายุ process
// ไม่งั้น key ของ IP ที่เข้ามาครั้งเดียวแล้วหายไปจะค้างสะสมไปเรื่อยๆ
const SWEEP_THRESHOLD = 1000;
function sweep(now) {
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
}

// true = ยังอยู่ในโควตา, false = เกินแล้ว
function consume(key, limit) {
  const now = Date.now();
  if (buckets.size > SWEEP_THRESHOLD) sweep(now);

  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + WINDOW_MS });
    return true;
  }
  bucket.count += 1;
  return bucket.count <= limit;
}

// เลียนวิธีที่ express คำนวณ req.ip ตามค่า trust proxy: ไล่จาก address ที่ใกล้ server ที่สุดเข้าไป
// ตามจำนวนชั้นที่เชื่อถือ — socket.io ไม่มี req.ip ให้ใช้ ต้องอ่านจาก handshake เอง
// ตั้ง TRUST_PROXY ผิดตอน deploy = ผู้ใช้ทุกคนใช้โควตาถังเดียวกัน (ตั้งต่ำไป) หรือปลอม IP หนีเพดานได้ (ตั้งสูงไป)
function rawClientIp(socket) {
  const remote = socket.handshake.address || 'unknown';
  const hops = Number(env.trustProxy) || 0;
  if (hops <= 0) return remote;

  const forwarded = String(socket.handshake.headers['x-forwarded-for'] || '')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .reverse();
  const chain = [remote, ...forwarded];
  return chain[Math.min(hops, chain.length - 1)];
}

// ทิ้ง packet ที่เกินโควตาไปเลย (ไม่เรียก next) แล้วตอบ gameError กลับไปให้คนยิงคนเดียว
// จงใจไม่ใช้ next(err) เพราะ socket.io จะแปลงเป็น reserved event 'error' ซึ่งถ้าไม่มีคนรับจะทำให้ process ล้ม
// ห้ามใช้ที่อยู่ IPv6 ดิบเป็น key: ผู้ใช้ IPv6 ทั่วไปได้มาทั้ง prefix (/56 หรือ /64) จึงสลับที่อยู่ได้
// ไม่จำกัด = เพดานต่อ IP ทุกตัวไร้ผลทันที ใช้ ipKeyGenerator ของ express-rate-limit ซึ่งย่อ IPv6 เป็น /56
// และคืน IPv4 (รวมแบบ ::ffff:x.x.x.x) ตามเดิม — ฟังก์ชันเดียวกับที่ limiter ฝั่ง HTTP ใช้อยู่
function clientKey(socket) {
  return ipKeyGenerator(rawClientIp(socket));
}

// key เดียวกันจากคำขอ HTTP ดิบของ engine.io (เพดานจำนวนการเชื่อมต่อ — connectionLimit.js)
function requestKey(req) {
  return clientKey({ handshake: { address: req.socket?.remoteAddress, headers: req.headers } });
}

function registerRateLimit(socket) {
  const ip = clientKey(socket);

  // หมายเหตุสำหรับโค้ดในอนาคต: การทิ้ง packet ที่นี่ทำให้ ack/callback ของ event นั้นไม่ถูกเรียกเลย
  // ตอนนี้ยังไม่กระทบเพราะฝั่ง client ไม่ใช้ ack สักจุด (สื่อสารกลับด้วย event ล้วน)
  // ถ้าวันหนึ่งมี event ที่ใช้ ack ต้องเรียก callback ตัวสุดท้ายของ args ด้วย error ตรงนี้ ไม่งั้นฝั่ง client จะค้าง
  // และต้องเพิ่มรูปแบบ EVENT ที่มี ack id ใน isClientPacket (floodGuard.js) ซึ่งตอนนี้ตัดการเชื่อมต่อ
  socket.use(([event] = [], next) => {
    const ipRule = PER_IP_RULES[event];
    const socketRule = PER_SOCKET_EVENT_RULES[event];

    let allowed;
    if (ipRule) allowed = consume(`ip:${ip}:${event}`, ipRule.limit);
    else if (socketRule) allowed = consume(`socket:${socket.id}:${event}`, socketRule.limit);
    else allowed = consume(`socket:${socket.id}`, PER_SOCKET_LIMIT);

    if (allowed) {
      next();
      return;
    }
    const rule = ipRule || socketRule;
    socket.emit(SERVER_EVENTS.GAME_ERROR, { message: rule ? rule.message : PER_SOCKET_MESSAGE });
  });
}

module.exports = {
  registerRateLimit,
  requestKey,
  __test: { consume, rawClientIp, clientKey, buckets, PER_IP_RULES, PER_SOCKET_EVENT_RULES, PER_SOCKET_LIMIT },
};

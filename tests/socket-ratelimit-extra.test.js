// QA 2026-09-09 — เคสที่สคริปต์เดิม (socket-ratelimit.test.js) ไม่ได้ครอบ
// server จริง + socket.io-client จริง ไม่ต้องมี Postgres
process.env.RELEASE_MODE = process.env.RELEASE_MODE || 'full'; // ชุดนี้ทดสอบเส้นทางเต็ม (design.md RM-12) — ต้องตั้งก่อน require โค้ด server
const { tokenFor } = require('./lib/auth-stub'); // ต้องมาก่อน server/src/** — ทุก socket ต้องมี token (T-1304) และชุดนี้ไม่ใช้ DB
const http = require('http');
const { io: ioClient } = require('socket.io-client');
const createApp = require('../server/src/app');
const createRealtimeServer = require('../server/src/realtime');
const { __test } = require('../server/src/realtime/rateLimit');

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => {
  if (ok) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' :: ' + extra : '')); }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function connect(port) {
  return new Promise((resolve, reject) => {
    const s = ioClient(`http://127.0.0.1:${port}`, { transports: ['websocket'], reconnection: false, auth: { token: tokenFor(1) } });
    s.on('connect', () => resolve(s));
    s.on('connect_error', reject);
  });
}

function burst(sock, event, n, waitMs = 800) {
  return new Promise((resolve) => {
    const errors = [];
    const onError = (e) => errors.push(e.message);
    sock.on('gameError', onError);
    for (let i = 0; i < n; i++) sock.emit(event, {});
    setTimeout(() => { sock.off('gameError', onError); resolve(errors); }, waitMs);
  });
}

// ฝั่ง server: ตัวสอดแนมที่ลงทะเบียน "หลัง" connection handler ของแอป
// จึงอยู่หลัง socket.use ของด่านความถี่ — ถ้า packet ถูกด่านทิ้ง ตัวนี้จะไม่ถูกเรียก
const spy = { disconnect: 0, leaveRoom: 0, probeAck: 0, unknown: 0 };

(async () => {
  const server = http.createServer(createApp());
  const { io } = createRealtimeServer(server);

  io.on('connection', (socket) => {
    socket.on('disconnect', () => { spy.disconnect += 1; });
    socket.on('leaveRoom', () => { spy.leaveRoom += 1; });
    socket.on('qaProbeAck', (_payload, cb) => { spy.probeAck += 1; if (typeof cb === 'function') cb('ok'); });
    socket.on('qaUnknownEvent', () => { spy.unknown += 1; });
  });

  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  console.log('server ที่ port', port);

  // ── A) หน้าต่างเวลารีเซ็ตแล้วยิงใหม่ได้จริงไหม ────────────────────────────
  console.log('\n[A] หน้าต่างเวลารีเซ็ต');
  __test.buckets.clear();
  const a = await connect(port);
  const errsA1 = await burst(a, 'createRoom', 12);
  const blockedA1 = errsA1.filter((m) => m.includes('สร้างห้องถี่เกินไป')).length;
  check('ยิง 12 ครั้ง → 2 ครั้งท้ายถูกปัด (ยืนยันว่าเต็มโควตาแล้ว)', blockedA1 === 2, `ได้ ${blockedA1}`);

  // เร่งเวลาแทนการรอ 60 วินาที: ดัน resetAt ของทุกถังให้เป็นอดีต
  for (const bucket of __test.buckets.values()) bucket.resetAt = Date.now() - 1;
  const errsA2 = await burst(a, 'createRoom', 3);
  const passedA2 = errsA2.filter((m) => m.includes('เซสชันไม่ถูกต้อง')).length;
  const blockedA2 = errsA2.filter((m) => m.includes('สร้างห้องถี่เกินไป')).length;
  check('หลังหน้าต่างหมดอายุ ยิงใหม่ถึง handler ได้จริง', passedA2 === 3 && blockedA2 === 0, `ผ่าน ${passedA2} / ถูกปัด ${blockedA2}`);

  // ยืนยันระดับหน่วยว่าตัวนับเริ่มนับหนึ่งใหม่ ไม่ได้สะสมต่อ
  __test.buckets.clear();
  for (let i = 0; i < 15; i++) __test.consume('unit:k', 10);
  const overflowed = __test.consume('unit:k', 10);
  for (const bucket of __test.buckets.values()) bucket.resetAt = Date.now() - 1;
  const afterReset = __test.consume('unit:k', 10);
  check('consume(): เกินแล้ว false, หมดหน้าต่างแล้วกลับมา true และนับหนึ่งใหม่', overflowed === false && afterReset === true, `${overflowed}/${afterReset}`);

  // ── B) disconnect ถูก middleware กินไปด้วยหรือเปล่า ─────────────────────────
  console.log('\n[B] disconnect ตอนโควตาเต็ม');
  __test.buckets.clear();
  const b = await connect(port);
  const before = spy.disconnect;
  await burst(b, 'startRound', 130, 1600); // ดันให้เกินเพดานต่อการเชื่อมต่อ (120)
  const blockedB = (await burst(b, 'startRound', 2)).filter((m) => m.includes('ส่งคำสั่งถี่เกินไป')).length;
  check('ยืนยันว่าโควตาต่อการเชื่อมต่อเต็มจริงก่อนทดสอบ disconnect', blockedB === 2, `ถูกปัด ${blockedB}`);
  b.close();
  await sleep(600);
  check('disconnect ยังถึง handler ฝั่ง server (ผู้เล่นออกจากห้องได้)', spy.disconnect === before + 1, `spy.disconnect ${before} -> ${spy.disconnect}`);

  // ── C) leaveRoom โดนด่านกินตอนโควตาเต็ม (ผลข้างเคียงที่ต้องรู้) ─────────────
  console.log('\n[C] leaveRoom ตอนโควตาเต็ม');
  __test.buckets.clear();
  const c = await connect(port);
  const leaveBefore = spy.leaveRoom;
  c.emit('leaveRoom');
  await sleep(300);
  check('โควตาว่าง: leaveRoom ถึง server', spy.leaveRoom === leaveBefore + 1, `${leaveBefore} -> ${spy.leaveRoom}`);
  await burst(c, 'startRound', 130, 1600);
  const leaveBefore2 = spy.leaveRoom;
  c.emit('leaveRoom');
  await sleep(400);
  check('ถังรวมเต็มแล้ว leaveRoom ยังถึง server (มีถังของตัวเอง guest จึงไม่เสียบัตรผ่าน)', spy.leaveRoom === leaveBefore2 + 1, `${leaveBefore2} -> ${spy.leaveRoom}`);
  c.close();

  // ── D) event ที่ไม่มี handler รองรับ ────────────────────────────────────────
  console.log('\n[D] event ที่ไม่มี handler ของแอปรองรับ');
  __test.buckets.clear();
  const d = await connect(port);
  const unknownBefore = spy.unknown;
  const errsD = await burst(d, 'qaUnknownEvent', 130, 1600);
  const throttledD = errsD.filter((m) => m.includes('ส่งคำสั่งถี่เกินไป')).length;
  check('event ที่ไม่มี handler ก็ถูกนับโควตาและถูกปัดเมื่อเกิน (ไม่ล้ม process)', throttledD === 10, `ถูกปัด ${throttledD}`);
  check('120 ครั้งแรกยังถึงตัวรับจริง', spy.unknown === unknownBefore + 120, `${unknownBefore} -> ${spy.unknown}`);
  d.close();

  // ── E) socket.use ทิ้ง packet เงียบๆ → ack/callback ค้างหรือไม่ ──────────────
  console.log('\n[E] ack/callback เมื่อ packet ถูกทิ้ง');
  __test.buckets.clear();
  const e = await connect(port);
  const ackOk = await new Promise((resolve) => {
    const t = setTimeout(() => resolve('timeout'), 800);
    e.emit('qaProbeAck', {}, (v) => { clearTimeout(t); resolve(v); });
  });
  check('โควตาว่าง: ack ตอบกลับปกติ', ackOk === 'ok', String(ackOk));
  await burst(e, 'startRound', 130, 1600);
  const ackAfter = await new Promise((resolve) => {
    const t = setTimeout(() => resolve('timeout'), 1200);
    e.emit('qaProbeAck', {}, (v) => { clearTimeout(t); resolve(v); });
  });
  check('โควตาเต็ม: ack ไม่ถูกเรียกเลย (callback ค้างจนกว่าจะ timeout เอง)', ackAfter === 'timeout', String(ackAfter));
  e.close();

  // ── F) เพดานต่อ event แยกถังกันจริงไหม ─────────────────────────────────────
  console.log('\n[F] ถังของแต่ละ event แยกกัน');
  __test.buckets.clear();
  const f = await connect(port);
  await burst(f, 'createRoom', 12);
  const errsF = await burst(f, 'joinRoom', 3);
  const joinReached = errsF.filter((m) => m.includes('เซสชันไม่ถูกต้อง')).length;
  check('createRoom เต็มแล้ว joinRoom ยังยิงได้ (คนละถัง)', joinReached === 3, `ได้ ${joinReached}`);
  f.close();

  // ── G) การนับตาม IP กับ IPv6 (ยูนิตของ clientIp) ───────────────────────────
  console.log('\n[G] IPv6 — ที่อยู่คนละตัวใน /64 เดียวกัน');
  const mk = (addr) => ({ handshake: { address: addr, headers: {} } });
  const ip1 = __test.clientKey(mk('2001:db8:abcd:1234::1'));
  const ip2 = __test.clientKey(mk('2001:db8:abcd:1234::2'));
  check('IPv6 คนละที่อยู่ในพรีฟิกซ์เดียวกัน -> key เดียวกัน (หนีเพดานไม่ได้)', ip1 === ip2, `${ip1} vs ${ip2}`);
  const ipFar = __test.clientKey(mk('2001:db8:ffff:ffff::1'));
  check('IPv6 คนละพรีฟิกซ์ -> คนละ key', ip1 !== ipFar, `${ip1} vs ${ipFar}`);
  check('IPv4 ไม่ถูกย่อ', __test.clientKey(mk('203.0.113.5')) === '203.0.113.5');
  check('IPv4 ที่ห่อมาในรูป IPv6 ถูกคลี่กลับเป็น IPv4', __test.clientKey(mk('::ffff:203.0.113.5')) === '203.0.113.5');

  // ── H) clientIp เทียบพฤติกรรม trust proxy ของ express ──────────────────────
  console.log('\n[H] clientIp ตาม TRUST_PROXY');
  const { env } = require('../server/src/config/env');
  const original = env.trustProxy;
  const sockH = { handshake: { address: '10.0.0.9', headers: { 'x-forwarded-for': '1.1.1.1, 2.2.2.2' } } };
  env.trustProxy = 0;
  const h0 = __test.rawClientIp(sockH);
  env.trustProxy = 1;
  const h1 = __test.rawClientIp(sockH);
  env.trustProxy = 2;
  const h2 = __test.rawClientIp(sockH);
  env.trustProxy = 9;
  const h9 = __test.rawClientIp(sockH);
  env.trustProxy = original;
  check('hops=0 → ใช้ remote address', h0 === '10.0.0.9', h0);
  check('hops=1 → ตัวขวาสุดของ XFF (เหมือน req.ip ของ express)', h1 === '2.2.2.2', h1);
  check('hops=2 → ถัดเข้าไปอีกชั้น', h2 === '1.1.1.1', h2);
  check('hops เกินความยาวจริง → หยุดที่ตัวซ้ายสุด (ปลอม IP หนีเพดานได้ถ้าตั้งเกิน)', h9 === '1.1.1.1', h9);

  for (const s of [a]) s.close();
  server.close();
  io.close();
  console.log(`\nรวม: ${pass} ผ่าน / ${fail} ไม่ผ่าน`);
  process.exit(fail === 0 ? 0 : 1);
})().catch((e) => { console.error('ล้มระหว่างเทสต์:', e); process.exit(1); });

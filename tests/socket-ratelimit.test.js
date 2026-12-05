// ทดสอบด่านความถี่บน socket ของจริง: เปิด server จริง + socket.io-client จริง
// ทุก event ที่ยิงในเทสต์นี้ตกที่ validation ก่อนถึง DB จึงไม่ต้องมี Postgres
// (ยิง payload ว่าง → ด่าน pid ปฏิเสธด้วย 'เซสชันไม่ถูกต้อง' ก่อนที่ handler จะไปขอชื่อ guest จากฐานข้อมูล)
process.env.RELEASE_MODE = process.env.RELEASE_MODE || 'full'; // ชุดนี้ทดสอบเส้นทางเต็ม (design.md RM-12) — ต้องตั้งก่อน require โค้ด server
const { tokenFor } = require('./lib/auth-stub'); // ต้องมาก่อน server/src/** — ทุก socket ต้องมี token (T-1304) และชุดนี้ไม่ใช้ DB
const http = require('http');
const { io: ioClient } = require('socket.io-client');
const createApp = require('../server/src/app');
const createRealtimeServer = require('../server/src/realtime');

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => {
  if (ok) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' :: ' + extra : '')); }
};

function connect(port) {
  return new Promise((resolve, reject) => {
    const s = ioClient(`http://127.0.0.1:${port}`, { transports: ['websocket'], reconnection: false, auth: { token: tokenFor(1) } });
    s.on('connect', () => resolve(s));
    s.on('connect_error', reject);
  });
}

// ยิง event ติดกัน n ครั้ง แล้วรวบ gameError ที่ตอบกลับมาทั้งหมด
function burst(sock, event, n, waitMs = 700) {
  return new Promise((resolve) => {
    const errors = [];
    const onError = (e) => errors.push(e.message);
    sock.on('gameError', onError);
    for (let i = 0; i < n; i++) sock.emit(event, {});
    setTimeout(() => { sock.off('gameError', onError); resolve(errors); }, waitMs);
  });
}

(async () => {
  const server = http.createServer(createApp());
  createRealtimeServer(server);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  console.log('server ที่ port', port);

  // 1) createRoom: เพดาน 10 ครั้ง/นาที ต่อ IP
  console.log('\n[1] createRoom — เพดาน 10/นาที ต่อ IP');
  const a = await connect(port);
  const errs = await burst(a, 'createRoom', 14);
  const limited = errs.filter((m) => m.includes('สร้างห้องถี่เกินไป'));
  const rejectedByValidation = errs.filter((m) => m.includes('เซสชันไม่ถูกต้อง'));
  check('10 ครั้งแรกถึง handler จริง (ตกที่ validation ไม่ใช่ที่ด่านความถี่)', rejectedByValidation.length === 10, `ได้ ${rejectedByValidation.length}`);
  check('ครั้งที่ 11-14 ถูกด่านความถี่ปัด', limited.length === 4, `ได้ ${limited.length}`);

  // 2) เปิด socket ใหม่จาก IP เดิม = ยังโดนเพดานเดิม (หนีด้วยการ reconnect ไม่ได้)
  console.log('\n[2] เปิดการเชื่อมต่อใหม่จาก IP เดิม');
  const b = await connect(port);
  const errs2 = await burst(b, 'createRoom', 2);
  check('socket ใหม่ยังชนเพดานของ IP เดิม', errs2.length === 2 && errs2.every((m) => m.includes('สร้างห้องถี่เกินไป')), JSON.stringify(errs2));

  // 3) event อื่นยังผ่านได้ตามปกติ — เพดานแยกกันต่อ event ไม่ใช่ถังรวม
  console.log('\n[3] event อื่นไม่ถูกเหมารวมกับโควตาของ createRoom');
  const errs3 = await burst(b, 'startRound', 3);
  check('startRound ยังถึง handler (ได้ error ของ handler ไม่ใช่ของด่าน)', errs3.length === 3 && errs3.every((m) => m.includes('คุณยังไม่ได้อยู่ในห้อง')), JSON.stringify(errs3));

  // 4) เพดานรวมต่อหนึ่งการเชื่อมต่อ 120 ครั้ง/นาที
  console.log('\n[4] เพดานรวมต่อการเชื่อมต่อ 120/นาที');
  const c = await connect(port);
  const errs4 = await burst(c, 'startRound', 130, 1500);
  const handled = errs4.filter((m) => m.includes('คุณยังไม่ได้อยู่ในห้อง')).length;
  const throttled = errs4.filter((m) => m.includes('ส่งคำสั่งถี่เกินไป')).length;
  check('120 ครั้งแรกผ่าน', handled === 120, `ได้ ${handled}`);
  check('ที่เหลือถูกปัด', throttled === 10, `ได้ ${throttled}`);

  // 5) อีกการเชื่อมต่อหนึ่งมีโควตาของตัวเอง (คนละคนใน WiFi เดียวกันไม่กินโควตากัน)
  console.log('\n[5] อีกการเชื่อมต่อมีโควตาของตัวเอง');
  const d = await connect(port);
  const errs5 = await burst(d, 'startRound', 3);
  check('การเชื่อมต่อใหม่ยังยิงได้ แม้การเชื่อมต่อก่อนหน้าเต็มโควตา', errs5.length === 3 && errs5.every((m) => m.includes('คุณยังไม่ได้อยู่ในห้อง')), JSON.stringify(errs5));

  for (const s of [a, b, c, d]) s.close();
  server.close();
  console.log(`\nรวม: ${pass} ผ่าน / ${fail} ไม่ผ่าน`);
  process.exit(fail === 0 ? 0 : 1);
})().catch((e) => { console.error('ล้มระหว่างเทสต์:', e); process.exit(1); });

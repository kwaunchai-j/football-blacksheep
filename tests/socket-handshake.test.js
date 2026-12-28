// CONNECT ซ้อน/เรียงกันบนการเชื่อมต่อเดียวต้องไม่สะสม socket (security.md #76) — ไม่ต้องมีฐานข้อมูล: การอ่านบัญชีถูกแทนด้วยตัวปลอม
//   node tests/socket-handshake.test.js
const http = require('http');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..');
process.env.DATABASE_URL = 'postgresql://changeme@127.0.0.1:1/none'; // ห้ามแตะฐานจริง
const { env } = require(ROOT + '/server/src/config/env');
env.jwtSecret = crypto.randomBytes(36).toString('base64url');
const { Socket: EngineClient } = require('engine.io-client');
const ioClient = require('socket.io-client');

let passed = 0;
let failed = 0;
const check = (name, ok, extra = '') => {
  if (ok) passed += 1;
  else failed += 1;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${ok || !extra ? '' : ` :: ${extra}`}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (ok, ms = 4000) => {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(10)) if (ok()) return true;
  return ok();
};

async function main() {
  const logger = require(ROOT + '/server/src/shared/logger');
  logger.warn = () => {};
  logger.error = () => {};
  const authService = require(ROOT + '/server/src/auth/authService');
  const { signAuthToken } = require(ROOT + '/server/src/auth/tokens');
  const user = { id: 7, token_version: 0, public_name: 'ผู้ทดสอบ' };
  const db = { delay: 0, fail: 0, reads: 0 };
  authService.resolveUserFromClaims = async () => {
    db.reads += 1;
    await sleep(db.delay);
    if (db.fail > 0) {
      db.fail -= 1;
      throw new Error('ฐานล้ม (จำลอง)');
    }
    return user;
  };
  const token = signAuthToken(user);
  const CONNECT = `0${JSON.stringify({ token })}`;
  const BAD = `0${JSON.stringify({ token: 'changeme' })}`;

  const createRealtimeServer = require(ROOT + '/server/src/realtime');
  const server = http.createServer();
  const { io, timers } = createRealtimeServer(server).ctx;
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}`;
  const nsp = io.of('/');
  // socket ที่ server ถืออยู่: ต่อแล้ว + ยังรอด่าน
  const held = () => nsp.sockets.size + nsp._preConnectSockets.size;
  const state = () => JSON.stringify({ sockets: nsp.sockets.size, waiting: nsp._preConnectSockets.size, conns: io.engine.clientsCount, reads: db.reads });

  // client ดิบระดับ engine.io — ส่ง packet ของ socket.io เองได้ตามใจ
  const raws = [];
  const raw = (transport = 'websocket') => new Promise((resolve, reject) => {
    const socket = new EngineClient(url, { path: '/socket.io', transports: [transport], upgrade: false });
    const conn = { socket, got: [], closed: false, send: (packet) => socket.send(packet) };
    raws.push(conn);
    socket.on('message', (m) => conn.got.push(String(m)));
    socket.on('close', () => { conn.closed = true; });
    socket.on('open', () => resolve(conn));
    socket.on('error', reject);
  });
  const acks = (conn) => conn.got.filter((m) => m.startsWith('0')).length;
  const errors = (conn) => conn.got.filter((m) => m.startsWith('4'));
  const reset = async () => {
    for (const c of raws.splice(0)) c.socket.close();
    await until(() => io.engine.clientsCount === 0 && held() === 0);
    Object.assign(db, { delay: 0, fail: 0, reads: 0 });
  };

  try {
    db.delay = 150;
    const stacked = await raw();
    for (let i = 0; i < 500; i += 1) stacked.send(CONNECT);
    await until(() => stacked.closed);
    await sleep(300);
    check('CONNECT ซ้อน 500 → ตัดการเชื่อมต่อ ไม่เหลือ socket ค้าง อ่านฐานครั้งเดียว', stacked.closed && held() === 0 && io.engine.clientsCount === 0 && db.reads === 1 && acks(stacked) === 0, state());
    await reset();
    await raw('polling').then(() => check('polling ถูกปิด', false), () => check('polling ถูกปิด', io.engine.clientsCount === 0));
    await reset();

    db.delay = 150;
    const many = await Promise.all(Array.from({ length: 10 }, () => raw()));
    for (const c of many) for (let i = 0; i < 50; i += 1) c.send(CONNECT);
    await until(() => many.every((c) => c.closed));
    await sleep(300);
    check('10 การเชื่อมต่อ × 50 → ไม่เหลือ socket ค้าง · อ่านฐานหนึ่งครั้งต่อการเชื่อมต่อ', many.every((c) => c.closed) && held() === 0 && db.reads === 10, state());
    await reset();

    // ซ้อนแบบเว้นจังหวะ (คนละรอบ event loop) ระหว่างฐานยังไม่ตอบ
    db.delay = 400;
    const slow = await raw();
    slow.send(CONNECT);
    await sleep(100);
    slow.send(CONNECT);
    await until(() => slow.closed);
    await sleep(500);
    check('CONNECT ที่สองตามมาตอนฐานช้า → ตัด ไม่เหลือ socket', slow.closed && held() === 0, state());
    await reset();

    const again = await raw();
    again.send(CONNECT);
    await until(() => acks(again) === 1);
    check('CONNECT ครั้งเดียว → ได้ socket หนึ่งตัว', held() === 1 && !again.closed, state());
    again.send(CONNECT);
    await until(() => again.closed);
    await sleep(100);
    check('ผ่านแล้วส่ง CONNECT อีก → การเชื่อมต่อถูกตัด ไม่สะสม', again.closed && held() === 0, state());
    await reset();

    const bad = await raw();
    for (let i = 0; i < 20; i += 1) {
      bad.send(BAD);
      await until(() => errors(bad).length === i + 1);
    }
    check('token ผิดเรียงกัน 20 ครั้ง → ตอบ UNAUTHORIZED ทุกครั้ง ไม่สะสม', errors(bad).length === 20 && errors(bad).every((e) => e.includes('UNAUTHORIZED')) && held() === 0 && !bad.closed, state());
    bad.send(CONNECT);
    await until(() => acks(bad) === 1);
    check('หลังถูกปฏิเสธ การเชื่อมต่อเดิมใช้ token ถูกต่อได้ (ธงถูกล้าง)', acks(bad) === 1 && held() === 1, state());
    await reset();

    db.fail = 1;
    const down = await raw();
    down.send(CONNECT);
    await until(() => errors(down).length === 1);
    check('ฐานล้มระหว่างด่าน → SERVICE_UNAVAILABLE ไม่เหลือ socket', errors(down)[0]?.includes('SERVICE_UNAVAILABLE') && held() === 0 && !down.closed, state());
    down.send(CONNECT);
    await until(() => acks(down) === 1);
    check('ฐานกลับมา → ส่งใหม่บนการเชื่อมต่อเดิมต่อได้ (ธงถูกล้าง)', acks(down) === 1 && held() === 1, state());
    await reset();

    db.delay = 200;
    const gone = await raw();
    gone.send(CONNECT);
    await sleep(50);
    gone.socket.close();
    await sleep(500);
    check('หลุดระหว่างรอด่าน → ไม่เหลือ socket ค้าง', held() === 0 && io.engine.clientsCount === 0, state());
    await reset();

    const loop = await raw();
    let most = 0;
    for (let i = 0; i < 10; i += 1) {
      loop.send(CONNECT);
      await until(() => acks(loop) === i + 1);
      most = Math.max(most, held());
      loop.send('1'); // DISCONNECT
      await until(() => held() === 0);
    }
    check('ต่อ/ออกจาก namespace สลับกัน 10 รอบบนการเชื่อมต่อเดียว → มีครั้งละตัว', acks(loop) === 10 && most === 1 && held() === 0 && !loop.closed, state());
    await reset();

    const other = await raw();
    for (let i = 0; i < 100; i += 1) other.send(`0/admin,${JSON.stringify({ token })}`);
    await until(() => other.closed);
    check('namespace อื่น → ตัดการเชื่อมต่อตั้งแต่ใบแรก ไม่เกิด socket ไม่อ่านฐาน', other.closed && errors(other).length === 0 && held() === 0 && io._nsps.size === 1 && db.reads === 0, state());
    await reset();

    // client จริงแบบเดียวกับแอป/เว็บ (mobile/src/realtime/socket.ts)
    const client = ioClient(url, { auth: { token }, transports: ['websocket'], reconnectionDelay: 50, reconnectionDelayMax: 100, randomizationFactor: 0 });
    try {
      const connected = () => client.connected && nsp.sockets.size === 1 && held() === 1;
      check('client จริง: ต่อได้', await until(connected), state());
      client.disconnect();
      await until(() => held() === 0);
      client.connect();
      check('client จริง: ตัดเองแล้วต่อใหม่ได้', await until(connected), state());
      const first = client.id;
      client.io.engine.close();
      check('client จริง: สายหลุด → ต่อใหม่เอง', await until(() => connected() && client.id !== first), state());
      nsp.disconnectSockets(); // 'io server disconnect' — แอปเรียก connect() เอง
      await until(() => !client.connected && held() === 0);
      client.connect();
      check('client จริง: server ตัด socket แล้วต่อใหม่ได้', await until(connected), state());

      client.disconnect();
      await until(() => io.engine.clientsCount === 0);
      let failure = null;
      client.once('connect_error', (e) => { failure = e; });
      db.fail = 1;
      client.connect();
      await until(() => failure);
      client.connect();
      check('client จริง: ฐานล้ม → SERVICE_UNAVAILABLE แล้วลองใหม่ต่อได้', failure?.data?.code === 'SERVICE_UNAVAILABLE' && (await until(connected)), state());

      // แอปเรียก connect() ซ้ำตอนด่านยังไม่ตอบ → client ส่ง CONNECT ซ้อน: ถูกตัดแล้วต้องต่อกลับมาเองเหลือตัวเดียว
      client.disconnect();
      await until(() => io.engine.clientsCount === 0);
      db.delay = 300;
      let drops = 0;
      client.on('disconnect', (reason) => { if (reason === 'transport close') drops += 1; });
      client.connect();
      await until(() => nsp._preConnectSockets.size === 1);
      client.connect();
      const back = await until(connected);
      await sleep(400);
      check('client จริง: connect() ซ้ำระหว่างรอด่าน → ต่อกลับเองเหลือ socket เดียว', back && connected() && drops === 1, `${state()} drops=${drops}`);
    } finally {
      client.close();
    }
  } finally {
    await reset();
    timers.clearAll?.();
    io.close();
    server.close();
  }

  console.log(`\nผ่าน ${passed} · ไม่ผ่าน ${failed}`);
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.log(`  FAIL error ที่ไม่คาด :: ${err.stack || err}`);
  process.exit(1);
});

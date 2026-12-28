// เพดานการเชื่อมต่อ socket ต่อ IP (security.md #67) — ไม่ต้องมีฐานข้อมูล: การเชื่อมต่อที่ไม่มี token ก็นับ
//   node tests/socket-limit.test.js
const http = require('http');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
process.env.SOCKET_MAX_CONNECTIONS_PER_IP = '';
const { env } = require(ROOT + '/server/src/config/env');
// ใช้ชั้นการเชื่อมต่อ (engine.io) ตรง ๆ — client ของ socket.io ปิดตัวเองทันทีเมื่อด่าน token ปฏิเสธ จึงค้างการเชื่อมต่อไว้ไม่ได้
const { Socket: EngineClient } = require('engine.io-client');

let passed = 0;
let failed = 0;
const check = (name, ok, extra = '') => {
  if (ok) passed += 1;
  else failed += 1;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${ok || !extra ? '' : ` :: ${extra}`}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SETTLE = 250;

async function main() {
  const logs = [];
  const logger = require(ROOT + '/server/src/shared/logger');
  logger.warn = (...args) => logs.push(args.join(' '));

  check('ค่าตั้งต้น 150 ต่อ IP (ว่าง = ค่าตั้งต้น)', env.socket.maxConnectionsPerIp === 150, String(env.socket.maxConnectionsPerIp));
  // ค่าตั้งอ่านจาก env ครั้งเดียวตอนบูต — ตรวจค่าผิดรูป/ค่าที่ตั้งเองในโพรเซสลูก
  const { execFileSync } = require('child_process');
  const readWith = (value) => execFileSync(process.execPath, ['-e', `console.log(require(${JSON.stringify(ROOT + '/server/src/config/env')}).env.socket.maxConnectionsPerIp)`], { env: { ...process.env, SOCKET_MAX_CONNECTIONS_PER_IP: value }, encoding: 'utf8' }).trim();
  check('ตั้ง 200 → 200 · ค่าผิดรูป/0 → 150', readWith('200') === '200' && readWith('abc') === '150' && readWith('0') === '150');

  const createRealtimeServer = require(ROOT + '/server/src/realtime');
  const server = http.createServer();
  const { io, timers } = createRealtimeServer(server).ctx;
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}`;

  const clients = [];
  // 'open' = ชั้นการเชื่อมต่อผ่าน (ด่าน token ของ socket.io เป็นคนละชั้น) · 'refused' = ถูกปฏิเสธตั้งแต่ชั้นการเชื่อมต่อ
  // ผู้โจมตีแบบนี้คือคนที่เปิดการเชื่อมต่อค้างไว้โดยไม่เคยส่ง token
  const open = (ip, transport = 'websocket') => new Promise((resolve) => {
    const socket = new EngineClient(url, { path: '/socket.io', transports: [transport], upgrade: false, extraHeaders: ip ? { 'x-forwarded-for': ip } : {} });
    clients.push(socket);
    socket.on('open', () => resolve({ socket, state: 'open' }));
    socket.on('error', () => resolve({ socket, state: 'refused' }));
  });
  const closeAll = async () => {
    for (const c of clients.splice(0)) c.close();
    await sleep(SETTLE);
  };

  try {
    env.socket.maxConnectionsPerIp = 3;
    env.trustProxy = 0;
    const first = [await open(), await open(), await open()];
    await sleep(SETTLE);
    check('ถึงเพดานได้ครบ', first.every((c) => c.state === 'open') && io.engine.clientsCount === 3, JSON.stringify([first.map((c) => c.state), io.engine.clientsCount]));
    const over = [await open(), await open()];
    await sleep(SETTLE);
    check('เกินเพดาน → ถูกปฏิเสธ', over.every((c) => c.state === 'refused') && io.engine.clientsCount === 3, JSON.stringify([over.map((c) => c.state), io.engine.clientsCount]));
    check('TRUST_PROXY=0: ปลอม x-forwarded-for หนีเพดานไม่ได้', (await open('203.0.113.9')).state === 'refused');
    check('มี warn ครั้งเดียว ไม่มี IP ใน log', logs.filter((l) => l.includes('SOCKET_MAX_CONNECTIONS_PER_IP')).length === 1 && !logs.some((l) => l.includes('127.0.0.1') || l.includes('203.0.113.9')), logs.join(' | '));
    first[0].socket.close();
    await sleep(SETTLE);
    const after = await open();
    await sleep(SETTLE);
    check('ปิดไปหนึ่ง → เปิดใหม่ได้หนึ่ง', after.state === 'open' && io.engine.clientsCount === 3 && (await open()).state === 'refused', JSON.stringify([after.state, io.engine.clientsCount]));
    await closeAll();
    check('ปิดหมด → ไม่เหลือการเชื่อมต่อค้าง', io.engine.clientsCount === 0, String(io.engine.clientsCount));
    // ตัวนับต่อ IP ต้องกลับเป็นศูนย์จริง ไม่ใช่แค่การเชื่อมต่อปิดหมด — รั่วแม้แต่ 1 จะเปิดได้ไม่ครบเพดาน
    const fullAgain = async () => {
      const list = [await open(), await open(), await open()];
      await sleep(SETTLE);
      const ok = list.every((c) => c.state === 'open') && io.engine.clientsCount === 3 && (await open()).state === 'refused';
      const states = list.map((c) => c.state);
      await closeAll();
      return [ok, JSON.stringify([states, io.engine.clientsCount])];
    };
    for (let round = 1; round <= 2; round += 1) check(`ปิดหมดแล้วเปิดใหม่ได้ครบเพดานเท่าเดิม (รอบ ${round})`, ...(await fullAgain()));

    env.trustProxy = 1;
    const a = [await open('198.51.100.1'), await open('198.51.100.1'), await open('198.51.100.1'), await open('198.51.100.1')];
    const b = await open('198.51.100.2');
    check('หลัง proxy: นับแยกตาม IP จริงของผู้ใช้', a.filter((c) => c.state === 'open').length === 3 && a[3].state === 'refused' && b.state === 'open', JSON.stringify([a.map((c) => c.state), b.state]));
    await closeAll();
    env.trustProxy = 0;

    // หน่วงการออกรหัสการเชื่อมต่อ ให้ทุกคำขอผ่านด่านแรกก่อนที่จะมีใครถูกนับ — พิสูจน์การตัดซ้ำตอนเชื่อมต่อจริง
    const realId = io.engine.generateId;
    io.engine.generateId = async (req) => { await sleep(150); return realId.call(io.engine, req); };
    await Promise.all(Array.from({ length: 12 }, () => open()));
    await sleep(SETTLE * 2);
    io.engine.generateId = realId;
    check('ยิงพร้อมกัน 12 → ค้างอยู่ไม่เกินเพดาน', io.engine.clientsCount <= 3 && io.engine.clientsCount >= 1, String(io.engine.clientsCount));
    await closeAll();
    check('หลังถูกตัดเพราะเกินเพดาน ตัวนับไม่รั่ว — เปิดได้ครบอีกครั้ง', ...(await fullAgain()));

    // กลุ่มเพื่อน 30 คนบน Wi-Fi เดียว ทุกคนมีการเชื่อมต่อเก่าที่ยังค้าง และบางคนเปิดสองแท็บ — ค่าตั้งต้นต้องไม่กัน
    env.socket.maxConnectionsPerIp = 150;
    const crowd = [];
    for (let i = 0; i < 90; i += 1) crowd.push(await open());
    await sleep(SETTLE);
    check('ค่าตั้งต้น: 30 คน × 3 การเชื่อมต่อจาก IP เดียว ผ่านหมด', crowd.every((c) => c.state === 'open') && io.engine.clientsCount === 90, String(io.engine.clientsCount));
  } finally {
    await closeAll();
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

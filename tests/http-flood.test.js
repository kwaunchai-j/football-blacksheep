// คำขอ HTTP ที่หั่น body เป็นชิ้นจิ๋ว/ส่งไม่จบต้องไม่ทำ server ล่ม และ socket.io ไม่รับ polling แล้ว (security.md #79)
//   node tests/http-flood.test.js   (ไม่ต้องมีฐานข้อมูล)
// server รันในโพรเซสลูกที่จำกัด heap · ประกอบแบบเดียวกับ server/src/index.js (createHttpServer + createApp + realtime)
const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { fork } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const HEAP_MB = 128;
const SHORT = { headersTimeout: 1000, requestTimeout: 2000, connectionsCheckingInterval: 200 };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const isolate = () => {
  process.env.DATABASE_URL = 'postgresql://changeme@127.0.0.1:1/none'; // ห้ามแตะฐานจริง
  const { env } = require(ROOT + '/server/src/config/env');
  env.jwtSecret = crypto.randomBytes(36).toString('base64url');
  const logger = require(ROOT + '/server/src/shared/logger');
  logger.warn = () => {};
  logger.error = () => {};
};

async function serve(short) {
  isolate();
  const createApp = require(ROOT + '/server/src/app');
  const { createHttpServer } = require(ROOT + '/server/src/shared/httpLimits');
  const authService = require(ROOT + '/server/src/auth/authService');
  const { signAuthToken } = require(ROOT + '/server/src/auth/tokens');
  const user = { id: 7, token_version: 0, public_name: 'ผู้ทดสอบ' };
  authService.resolveUserFromClaims = async () => user; // ด่านของ socket
  authService.authenticateClaims = async () => user; // ด่านของ REST
  if (process.env.ART_DIR) require(ROOT + '/server/src/game/headsupArt').source.dir = process.env.ART_DIR;
  const app = createApp();
  const server = short ? createHttpServer(app, SHORT) : createHttpServer(app);
  require(ROOT + '/server/src/realtime')(server);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));

  let last = Date.now();
  let maxLag = 0;
  let peak = 0;
  let base = 0;
  setInterval(() => {
    const now = Date.now();
    maxLag = Math.max(maxLag, now - last - 10);
    last = now;
    peak = Math.max(peak, process.memoryUsage().rss);
  }, 10);
  process.on('message', async (m) => {
    if (m.cmd === 'reset') {
      server.closeAllConnections();
      maxLag = 0;
      base = process.memoryUsage().rss;
      peak = base;
    }
    const tcp = await new Promise((r) => server.getConnections((err, n) => r(n)));
    process.send({ id: m.id, tcp, maxLag, grewMb: Math.round((peak - base) / 1048576) });
  });
  process.send({ ready: server.address().port, token: signAuthToken(user), timeouts: [server.headersTimeout, server.requestTimeout] });
}

async function main() {
  const ioClient = require('socket.io-client');
  let passed = 0;
  let failed = 0;
  const check = (name, ok, extra = '') => {
    if (ok) passed += 1;
    else failed += 1;
    console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${extra ? ` :: ${extra}` : ''}`);
  };
  const until = async (ok, ms = 5000) => {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(20)) if (ok()) return true;
    return ok();
  };

  const children = [];
  const art = fs.mkdtempSync(path.join(os.tmpdir(), 'http-flood-art-'));
  fs.writeFileSync(path.join(art, 'aa.png'), Buffer.alloc(1024 * 1024, 7));
  const start = async (args) => {
    const child = fork(__filename, args, { execArgv: [`--max-old-space-size=${HEAP_MB}`], stdio: ['ignore', 'ignore', 'pipe', 'ipc'], env: { ...process.env, ART_DIR: art } });
    children.push(child);
    const server = { dead: false, stderr: '' };
    const waiting = new Map();
    let seq = 0;
    child.stderr.on('data', (d) => { server.stderr += d; });
    child.on('exit', () => { server.dead = true; });
    const hello = await new Promise((resolve, reject) => {
      child.on('message', (m) => (m.ready ? resolve(m) : waiting.get(m.id)?.(m)));
      child.on('exit', (code) => reject(new Error(`server ดับก่อนพร้อม ${code} ${server.stderr.slice(-300)}`)));
    });
    server.port = hello.ready;
    server.token = hello.token;
    server.timeouts = hello.timeouts;
    server.ask = (cmd = 'stats') => new Promise((resolve) => {
      if (server.dead) return resolve({ dead: true });
      const id = (seq += 1);
      const timer = setTimeout(() => resolve({ dead: true }), 20000);
      waiting.set(id, (m) => { clearTimeout(timer); resolve(m); });
      child.send({ id, cmd });
    });
    return server;
  };

  // สาย TCP ดิบ — เขียนคำขอเองทุกไบต์
  const raw = (port, first = '') => {
    const socket = net.connect(port, '127.0.0.1');
    const c = { socket, got: '', closed: false };
    socket.on('data', (d) => { if (c.got.length < 64000) c.got += d; });
    socket.on('error', () => {});
    socket.on('close', () => { c.closed = true; });
    if (first) socket.write(first);
    return c;
  };
  const head = (method, url, extra) => `${method} ${url} HTTP/1.1\r\nHost: x\r\n${extra}\r\n\r\n`;
  const chunked = (method, url, type = 'application/json') => head(method, url, `Content-Type: ${type}\r\nTransfer-Encoding: chunked`);
  const tiny = '1\r\nx\r\n'.repeat(90000); // ไม่มีชิ้นปิด
  const status = (c) => Number(c.got.split(' ')[1] || 0);

  try {
    const main_ = await start(['serve']);
    check('server จริงใช้เวลารับคำขอ 15 วินาที (header) · 30 วินาที (ทั้งคำขอ)', main_.timeouts[0] === 15000 && main_.timeouts[1] === 30000, String(main_.timeouts));

    // ค้าง: ชิ้นในบัฟเฟอร์แรกของทุกสายต้องถูกแกะก่อนตัดเสมอ (ราว 15 ms ต่อสาย) · ก่อนแก้ค้าง 12–18 วินาทีและไม่ถูกตัด
    const attack = async (name, count, request) => {
      await main_.ask('reset');
      const list = Array.from({ length: count }, () => raw(main_.port, request + tiny));
      const cut = await until(() => list.every((c) => c.closed), 15000);
      await sleep(500);
      const s = await main_.ask();
      check(name, !s.dead && cut && s.maxLag < 5000 && s.grewMb < 80,
        s.dead ? `server ตาย ${main_.stderr.slice(-120)}` : `ค้าง ${s.maxLag}ms · +${s.grewMb}MB · ปิดแล้ว ${list.filter((c) => c.closed).length}/${count}`);
      for (const c of list) c.socket.destroy();
    };

    // ── 1. polling ปิด: ปฏิเสธก่อนอ่าน body ──
    const get = raw(main_.port, head('GET', '/socket.io/?EIO=4&transport=polling', 'Connection: close'));
    await until(() => get.closed);
    check('GET handshake แบบ polling → 400', status(get) === 400 && get.got.includes('Transport unknown'), get.got.slice(0, 60));
    const post = raw(main_.port, chunked('POST', '/socket.io/?EIO=4&transport=polling', 'text/plain'));
    await until(() => post.got.length > 0, 2000);
    check('POST polling ที่ยังไม่ส่ง body เลย → ตอบ 400 ทันที', status(post) === 400, post.got.slice(0, 60));
    post.socket.destroy();

    // ── 2. ชิ้นละ 1 ไบต์ 90,000 ชิ้น ไม่จบคำขอ ──
    await attack('REST JSON 80 คำขอ → ตัดสาย', 80, chunked('POST', '/api/auth/guest'));
    await attack('REST content-type ที่ express.json ไม่อ่าน 80 คำขอ → ตัดสาย', 80, chunked('POST', '/api/auth/guest', 'text/plain'));
    await attack('เส้นที่ไม่มีจริง 80 คำขอ → ตัดสาย', 80, chunked('POST', '/nope'));
    await attack('GET ที่พ่วง body (/api/health) 80 คำขอ → ตัดสาย', 80, chunked('GET', '/api/health'));
    await attack('หน้า /admin 40 คำขอ → ตัดสาย', 40, chunked('POST', '/admin/'));
    await attack('หน้า /privacy 40 คำขอ → ตัดสาย', 40, chunked('POST', '/privacy'));
    await attack('polling 150 คำขอ → ตัดสาย', 150, chunked('POST', '/socket.io/?EIO=4&transport=polling', 'text/plain'));
    await attack('เส้นอื่นใต้ /socket.io/ 150 คำขอ → ตัดสาย', 150, chunked('GET', '/socket.io/socket.io.js'));

    // Content-Length แต่หยดทีละไบต์ (ชิ้น TCP จิ๋ว)
    await main_.ask('reset');
    const drip = raw(main_.port, head('POST', '/api/auth/guest', 'Content-Type: application/json\r\nContent-Length: 50000'));
    drip.socket.setNoDelay(true);
    let sent = 0;
    while (sent < 8000 && !drip.closed) {
      drip.socket.write('x');
      sent += 1;
      await new Promise(setImmediate);
    }
    await until(() => drip.closed);
    check('Content-Length หยดทีละไบต์ → ตัดก่อนครบ', drip.closed && sent < 8000, `ส่งไป ${sent}`);

    // ── 3. คำขอปกติ ──
    await main_.ask('reset');
    const body = JSON.stringify({ deviceSecret: 'x', pad: 'y'.repeat(90000) });
    const slow = raw(main_.port, head('POST', '/api/auth/guest', `Content-Type: application/json\r\nConnection: close\r\nContent-Length: ${body.length}`));
    for (let i = 0; i < body.length; i += 1400) {
      slow.socket.write(body.slice(i, i + 1400));
      await new Promise(setImmediate);
    }
    await until(() => slow.closed);
    check('JSON 90 KB ส่งทีละ 1,400 ไบต์ → ถึงตัวตรวจของเส้น (400)', status(slow) === 400, slow.got.slice(0, 80));

    // ด่านแตะทุกคำขอ — สายเดียวกันต้องใช้ต่อได้ แม้คำขอก่อนหน้ามี body ที่ไม่มีใครอ่าน
    const reused = raw(main_.port, head('GET', '/admin/', 'Connection: keep-alive')
      + head('POST', '/nope', 'Content-Type: text/plain\r\nContent-Length: 3') + 'abc'
      + head('POST', '/nope', 'Content-Type: text/plain\r\nTransfer-Encoding: chunked') + '3\r\nabc\r\n0\r\n\r\n'
      + head('GET', '/admin/', 'Connection: close'));
    await until(() => reused.closed);
    const answers = reused.got.match(/HTTP\/1\.1 \d{3}/g) || [];
    check('keep-alive: 4 คำขอบนสายเดียวได้คำตอบครบ', answers.length === 4, answers.join(' '));

    // ── เพดานคำขอต่อสาย (#81) ──
    await main_.ask('reset');
    const pipelined = Array.from({ length: 10 }, () => {
      const c = raw(main_.port);
      c.socket.pause(); // ไม่อ่านคำตอบ
      c.socket.write(head('GET', '/admin/', 'Connection: keep-alive').repeat(20000));
      return c;
    });
    await sleep(5000);
    const flooded = await main_.ask();
    check('pipelining 10 สาย × 20,000 คำขอ ไม่อ่านคำตอบ → server อยู่', !flooded.dead && flooded.grewMb < 100,
      flooded.dead ? `server ตาย ${main_.stderr.slice(-120)}` : `ค้าง ${flooded.maxLag}ms · +${flooded.grewMb}MB`);
    for (const c of pipelined) c.socket.destroy();

    // client ปกติที่ใช้สายซ้ำเกิน 100 คำขอ (proxy ของ host) ต้องต่อสายใหม่เองโดยไม่มีคำขอหาย
    await main_.ask('reset');
    const agent = new http.Agent({ keepAlive: true, maxSockets: 4 });
    const used = new Set();
    const one = (i) => new Promise((resolve) => {
      const post = i % 2 === 1;
      const req = http.request({ host: '127.0.0.1', port: main_.port, agent, method: post ? 'POST' : 'GET', path: '/nope' }, (res) => {
        res.resume();
        res.on('end', () => resolve(res.statusCode));
      });
      req.on('socket', (s) => used.add(s));
      req.on('error', (err) => resolve(err.code));
      req.end(post ? 'abc' : undefined);
    });
    const codes = await Promise.all(Array.from({ length: 1000 }, (_, i) => one(i)));
    const tally = codes.reduce((all, code) => ({ ...all, [code]: (all[code] || 0) + 1 }), {});
    check('keep-alive 1,000 คำขอบน 4 สาย → ได้คำตอบครบ ต่อสายใหม่เอง', tally[404] === 1000 && used.size >= 10, `${JSON.stringify(tally)} · ${used.size} สาย`);
    agent.destroy();

    // ── รูปหมวดเกม: เจ้าของวางไฟล์ในโฟลเดอร์ ไม่มีเส้นอัปโหลด — ส่งออกขนาด 1 MB ผ่านเส้นจริง ──
    const picture = await new Promise((resolve) => {
      http.get({ host: '127.0.0.1', port: main_.port, path: '/api/headsup/images/aa', headers: { authorization: `Bearer ${main_.token}` } }, (res) => {
        let bytes = 0;
        res.on('data', (d) => { bytes += d.length; });
        res.on('end', () => resolve([res.statusCode, bytes]));
      }).on('error', (err) => resolve([err.code]));
    });
    check('รูปหมวด 1 MB ผ่าน GET /api/headsup/images/:code → ครบ', picture[0] === 200 && picture[1] === 1024 * 1024, picture.join(' · '));

    // ── 4. socket.io: websocket ต่อได้ ──
    const client = ioClient(`http://127.0.0.1:${main_.port}`, { auth: { token: main_.token }, transports: ['websocket'], reconnection: false });
    check('websocket ต่อได้ตามปกติ', await until(() => client.connected));
    client.close();

    // ── 5. อัปโหลดใหญ่ผ่านด่านนับชิ้น (ตัวด่านเอง กับตัวอ่าน body 2 MB) ──
    isolate();
    const express = require('express');
    const { limitBodyChunks, createHttpServer } = require(ROOT + '/server/src/shared/httpLimits');
    const app = express();
    app.use(limitBodyChunks);
    app.post('/up', express.raw({ type: () => true, limit: '2mb' }), (req, res) => res.send(String(req.body.length)));
    const up = createHttpServer(app);
    await new Promise((r) => up.listen(0, '127.0.0.1', r));
    const size = 1024 * 1024;
    for (const [label, extra, frame] of [
      ['Content-Length', `Content-Length: ${size}`, (part) => part],
      ['chunked', 'Transfer-Encoding: chunked', (part) => `${part.length.toString(16)}\r\n${part}\r\n`],
    ]) {
      const c = raw(up.address().port, head('POST', '/up', `Connection: close\r\n${extra}`));
      for (let at = 0; at < size; at += 1400) {
        c.socket.write(frame('z'.repeat(Math.min(1400, size - at))));
        await new Promise(setImmediate);
      }
      if (label === 'chunked') c.socket.write('0\r\n\r\n');
      await until(() => c.closed, 15000);
      check(`อัปโหลด 1 MB ชิ้นละ 1,400 ไบต์ (${label}) → ครบ`, status(c) === 200 && c.got.endsWith(String(size)), c.got.slice(-40));
    }
    up.close();

    // ── 6. คำขอที่ส่งไม่จบมีเวลาหมดอายุ (ย่อเวลาในชุดนี้) ──
    const quick = await start(['serve', 'short']);
    const stay = ioClient(`http://127.0.0.1:${quick.port}`, { auth: { token: quick.token }, transports: ['websocket'], reconnection: false });
    await until(() => stay.connected);
    const headers = raw(quick.port, 'POST /api/auth/guest HTTP/1.1\r\nHost: x\r\n');
    const half = raw(quick.port, head('POST', '/api/auth/guest', 'Content-Type: application/json\r\nContent-Length: 100') + '{"a":');
    const rejected = raw(quick.port, chunked('POST', '/socket.io/?EIO=4&transport=polling', 'text/plain'));
    await until(() => headers.closed && half.closed && rejected.closed, 6000);
    check('header ไม่จบ → ปิด', headers.closed);
    check('body ไม่จบ → ปิด', half.closed);
    check('polling ที่ถูกปฏิเสธแต่ body ไม่จบ → ปิด', rejected.closed);
    await sleep(1000);
    check('websocket ที่ต่ออยู่ไม่โดนเวลารับคำขอตัด', stay.connected);
    stay.close();
    check('จบทุกชุดแล้ว server ยังอยู่', !main_.dead && !quick.dead, main_.stderr.slice(-200));
  } finally {
    for (const child of children) child.kill();
    fs.rmSync(art, { recursive: true, force: true });
  }

  console.log(`\nผ่าน ${passed} · ไม่ผ่าน ${failed}`);
  process.exit(failed ? 1 : 0);
}

(process.argv[2] === 'serve' ? serve(process.argv[3] === 'short') : main()).catch((err) => {
  console.log(`  FAIL error ที่ไม่คาด :: ${err.stack || err}`);
  process.exit(1);
});

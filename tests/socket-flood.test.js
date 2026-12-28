// ข้อมูลขาเข้าถล่มการเชื่อมต่อต้องไม่ทำ server ค้างหรือกินหน่วยความจำ (security.md #78 · #80) — ไม่ต้องมีฐานข้อมูล
// server รับ websocket อย่างเดียว · การปิด polling และ body ของ REST อยู่ใน http-flood.test.js (#79)
//   node tests/socket-flood.test.js
// server รันในโพรเซสลูกที่จำกัด heap เพื่อวัดเวลาค้างและหน่วยความจำของฝั่ง server อย่างเดียว
const http = require('http');
const path = require('path');
const crypto = require('crypto');
const { fork } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const HEAP_MB = 128;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ───── โพรเซสลูก: realtime ตัวจริง + การอ่านบัญชีปลอม ─────
async function serve() {
  process.env.DATABASE_URL = 'postgresql://changeme@127.0.0.1:1/none'; // ห้ามแตะฐานจริง
  const { env } = require(ROOT + '/server/src/config/env');
  env.jwtSecret = crypto.randomBytes(36).toString('base64url');
  const logger = require(ROOT + '/server/src/shared/logger');
  logger.warn = () => {};
  logger.error = () => {};
  const authService = require(ROOT + '/server/src/auth/authService');
  const { signAuthToken } = require(ROOT + '/server/src/auth/tokens');
  const user = { id: 7, token_version: 0, public_name: 'ผู้ทดสอบ' };
  let reads = 0;
  authService.resolveUserFromClaims = async () => {
    reads += 1;
    await sleep(20);
    return user;
  };
  const server = http.createServer();
  const { io } = require(ROOT + '/server/src/realtime')(server).ctx;
  await new Promise((r) => server.listen(0, '127.0.0.1', r));

  // เวลาที่ event loop ไม่ได้ทำอย่างอื่น + หน่วยความจำสูงสุด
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
    const nsp = io.of('/');
    const tcp = await new Promise((r) => server.getConnections((err, n) => r(n)));
    if (m.cmd === 'reset') {
      for (const conn of Object.values(io.engine.clients)) conn.close(true); // ของชุดก่อนไม่ปนกับชุดนี้
      reads = 0;
      maxLag = 0;
      base = process.memoryUsage().rss;
      peak = base;
    }
    if (m.cmd === 'emit') for (let i = 0; i < m.n; i += 1) nsp.emit('probe', 'x'.repeat(m.size || 0));
    process.send({ id: m.id, tcp, maxLag, grewMb: Math.round((peak - base) / 1048576), conns: Object.values(io.engine.clients).filter((c) => c.readyState === 'open').length, sockets: nsp.sockets.size, waiting: nsp._preConnectSockets.size, reads });
  });
  process.send({ ready: server.address().port, token: signAuthToken(user) });
}

// ───── ฝั่งโจมตี ─────
async function main() {
  const WebSocket = require('ws');
  const ioClient = require('socket.io-client');
  let passed = 0;
  let failed = 0;
  const check = (name, ok, extra = '') => {
    if (ok) passed += 1;
    else failed += 1;
    console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${extra ? ` :: ${extra}` : ''}`);
  };

  const child = fork(__filename, ['serve'], { execArgv: [`--max-old-space-size=${HEAP_MB}`], stdio: ['ignore', 'ignore', 'pipe', 'ipc'] });
  let childErr = '';
  child.stderr.on('data', (d) => { childErr += d; });
  let dead = false;
  child.on('exit', () => { dead = true; });
  const waiting = new Map();
  let seq = 0;
  const { port, token } = await new Promise((resolve, reject) => {
    child.on('message', (m) => {
      if (m.ready) resolve({ port: m.ready, token: m.token });
      else waiting.get(m.id)?.(m);
    });
    child.on('exit', (code) => reject(new Error(`server ดับก่อนพร้อม ${code} ${childErr.slice(-300)}`)));
  });
  const ask = (cmd, extra = {}) => new Promise((resolve) => {
    if (dead) return resolve({ dead: true });
    const id = (seq += 1);
    const timer = setTimeout(() => resolve({ dead: true }), 20000);
    waiting.set(id, (m) => { clearTimeout(timer); resolve(m); });
    child.send({ id, cmd, ...extra });
  });
  // รอจนไม่เหลือการเชื่อมต่อที่ยังรับข้อมูลได้ แล้วคืนตัวเลขของช่วงนั้น
  const settled = async (ms = 6000) => {
    await sleep(150);
    let s = await ask('stats');
    for (const end = Date.now() + ms; !s.dead && (s.conns || s.sockets || s.waiting) && Date.now() < end; s = await ask('stats')) await sleep(50);
    return s;
  };
  const brief = (s) => (s.dead ? 'server ตาย' : `ค้าง ${s.maxLag}ms · +${s.grewMb}MB · conns ${s.conns} sockets ${s.sockets + s.waiting} อ่านฐาน ${s.reads}`);
  // เพดานเผื่อเครื่องช้า — ของที่ยังไม่แก้ค้างหลายวินาทีและโตหลายร้อย MB
  const calm = (s) => !s.dead && s.maxLag < 1000 && s.grewMb < 80;
  const clean = (s) => calm(s) && s.conns === 0 && s.sockets === 0 && s.waiting === 0;

  // websocket ดิบ — ส่งข้อความอะไรก็ได้ตามใจ ('4' นำหน้า = message ของ engine.io)
  const sockets = [];
  const ws = (query = 'EIO=4&transport=websocket') => new Promise((resolve, reject) => {
    const s = new WebSocket(`ws://127.0.0.1:${port}/socket.io/?${query}`);
    const c = { s, got: [], closed: false };
    sockets.push(s);
    s.on('message', (m) => c.got.push(String(m)));
    s.on('close', () => { c.closed = true; });
    s.on('error', () => {});
    s.once('open', () => resolve(c));
    s.once('error', reject);
  });
  const CONNECT = `40${JSON.stringify({ token })}`;
  const authed = async () => {
    const c = await ws();
    c.s.send(CONNECT);
    if (!(await until(() => c.got.some((m) => m.startsWith('40'))))) throw new Error('ไม่ผ่านด่าน');
    return c;
  };
  // ยิงรัวแล้วดูว่าถูกตัดไหม
  const flood = async (c, messages) => {
    for (const m of messages) {
      if (c.s.readyState !== 1) break;
      c.s.send(m);
    }
    return { closed: await until(() => c.closed) };
  };
  const cutOff = (s, o) => clean(s) && o.closed;
  const until = async (ok, ms = 5000) => {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(10)) if (ok()) return true;
    return ok();
  };
  const scenario = async (name, run, judge) => {
    await ask('reset');
    let outcome;
    try {
      outcome = await run();
    } catch (err) {
      outcome = { error: err.message };
    }
    const s = await settled();
    const ok = !outcome?.error && judge(s, outcome);
    check(name, ok, `${brief(s)}${ok || !outcome ? '' : ` · ${JSON.stringify(outcome)}`}`);
    for (const x of sockets.splice(0)) x.terminate();
  };
  try {
    const first = await ws();
    await until(() => first.got.length > 0);
    const hello = JSON.parse(first.got[0].slice(1));
    check(`server บอกเพดานข้อความ 16 KB · ไม่เสนออัปเกรด (ลูก heap ${HEAP_MB} MB)`, hello.maxPayload === 16 * 1024 && hello.upgrades.length === 0, first.got[0]);
    first.s.close();
    await settled();

    // ── 1. ก่อนผ่านด่าน ──
    const kinds = {
      'CONNECT ไม่มี token': '40',
      'CONNECT token ผิด': '40{"token":"x"}',
      'CONNECT token ถูก (ซ้อน)': CONNECT,
      'CONNECT ไป namespace ที่ไม่มี': '40/x,',
      noop: '6',
      EVENT: '42["a"]',
    };
    for (const [label, packet] of Object.entries(kinds)) {
      await scenario(`ก่อนผ่านด่าน: ${label} 100000 ข้อความ → ตัด`, async () => flood(await ws(), Array(100000).fill(packet)), (s, o) => cutOff(s, o) && s.reads <= 1);
    }
    await scenario('100 การเชื่อมต่อยิงพร้อมกันคนละ 3000 → ตัดหมด', async () => {
      const list = await Promise.all(Array.from({ length: 100 }, () => ws()));
      list.forEach((c, i) => { for (let k = 0; k < 3000; k += 1) c.s.send(i % 2 ? '40' : '42["a"]'); }); // ส่งให้ครบก่อนค่อยรอ
      return { closed: await until(() => list.every((c) => c.closed), 15000) };
    }, cutOff);

    // ส่งทีละใบแล้วรอคำตอบ — จำนวน packet ยังต่ำกว่าเพดานมาก จึงเหลือเพดานขนาดอย่างเดียวที่ตัดได้
    await scenario('ก่อนผ่านด่าน: ข้อมูลรวมเกิน 8 KB (CONNECT token ผิดใบละ 1 KB ทีละใบ) → ตัดที่ใบที่เก้า', async () => {
      const c = await ws();
      await until(() => c.got.length > 0);
      let sent = 0;
      while (sent < 20 && !c.closed) {
        const before = c.got.length;
        c.s.send(`40{"token":"${'x'.repeat(1000)}"}`);
        sent += 1;
        await until(() => c.closed || c.got.length > before);
      }
      return { closed: c.closed, sent };
    }, (s, o) => cutOff(s, o) && o.sent === 9);

    await scenario('ข้อความใหญ่กว่า 16 KB → ตัด', async () => flood(await ws(), [`40{"token":"${'x'.repeat(17000)}"}`]), (s, o) => cutOff(s, o) && s.reads === 0);

    await scenario('ข้อความเดียวหั่น 200 เฟรม → ตัด', async () => {
      const c = await ws();
      c.s.send('4', { fin: false });
      for (let i = 0; i < 200 && c.s.readyState === 1; i += 1) c.s.send('0', { fin: false });
      return { closed: await until(() => c.closed) };
    }, cutOff);

    await scenario('เฟรมเดียวหยดทีละไบต์ (ชิ้น TCP จิ๋ว) → ตัดก่อนครบ', async () => {
      const c = await ws();
      // เฟรมข้อความ 16,000 ไบต์ · mask ศูนย์ = เนื้อหาไม่ถูกแปลง
      c.s._socket.setNoDelay(true);
      c.s._socket.write(Buffer.from([0x81, 0xfe, 0x3e, 0x80, 0, 0, 0, 0]));
      let sent = 0;
      while (sent < 4000 && !c.closed && c.s._socket?.writable) {
        c.s._socket.write('x');
        sent += 1;
        await new Promise(setImmediate);
      }
      return { closed: await until(() => c.closed), sent };
    }, (s, o) => cutOff(s, o) && o.sent < 4000);

    await scenario('ping ถล่มโดยไม่อ่านคำตอบ → ตัด', async () => {
      const c = await ws();
      c.s._socket.pause();
      for (let i = 0; i < 100000 && c.s.readyState === 1; i += 1) c.s.ping('x'.repeat(100));
      await sleep(500);
      c.s._socket?.resume();
      return { closed: await until(() => c.closed) };
    }, cutOff);

    await scenario('ping 20 ครั้งไม่ตัด · เกิน 100 ครั้งใน 10 วินาที → ตัด', async () => {
      const c = await authed();
      for (let i = 0; i < 20; i += 1) c.s.ping();
      await sleep(300);
      const few = !c.closed;
      for (let i = 0; i < 100 && c.s.readyState === 1; i += 1) c.s.ping();
      return { few, closed: await until(() => c.closed) };
    }, (s, o) => cutOff(s, o) && o.few);

    await scenario('ตัดแล้วสาย TCP หายทันที ไม่รอฝั่งที่ยิงตอบปิด (ไม่อ่าน ไม่ตอบ)', async () => {
      const c = await ws();
      c.s.send('40/x,');
      c.s._socket.pause();
      await sleep(1500);
      return { tcp: (await ask('stats')).tcp };
    }, (s, o) => clean(s) && o.tcp === 0);

    // upgrade ด้วย sid ของการเชื่อมต่อที่มีอยู่ — ช่องที่ไม่ถูกนับในเพดานต่อ IP
    await scenario('อัปเกรดซ้ำด้วย sid เดียว 200 สาย → ปฏิเสธหมด ของเดิมยังต่ออยู่', async () => {
      const c = await authed();
      const sid = JSON.parse(c.got[0].slice(1)).sid;
      const extra = await Promise.all(Array.from({ length: 200 }, () => ws(`EIO=4&transport=websocket&sid=${sid}`).then(() => 'open', () => 'refused')));
      await sleep(300);
      const { tcp } = await ask('stats');
      const outcome = { refused: extra.filter((x) => x === 'refused').length, tcp, alive: !c.closed };
      c.s.close();
      return outcome;
    }, (s, o) => clean(s) && o.refused === 200 && o.tcp === 1 && o.alive);

    // ── 2. รูปแบบที่ client ของเราไม่ส่ง (#80) → ตัดตั้งแต่ใบแรก ไม่มีคำตอบ ──
    const odd = {
      'ช่องว่างแทน 0 + namespace': '4 /x,',
      'ช่องว่างแทน 0': '4 ',
      'แท็บแทน 0': '4\t/x,',
      'ขึ้นบรรทัดแทน 0': '4\n/x,',
      'namespace อื่น': '40/x,',
      'CONNECT ตามด้วยช่องว่าง': '40 ',
      'CONNECT ข้อความ': '40"s"',
      'CONNECT ตามด้วยเลข': '401',
      'DISCONNECT namespace อื่น': '41/x,',
      'DISCONNECT เกินรูป': '411',
      'EVENT มี ack id': '421["a"]',
      'EVENT namespace อื่น': '42/x,["a"]',
      'EVENT เว้นวรรค': '42 ["a"]',
      'EVENT ว่าง': '42',
      ack: '431[]',
      'CONNECT_ERROR': '44{}',
      'binary event': '451-["a",{"_placeholder":true,"num":0}]',
      'binary ack': '461-1[{"_placeholder":true,"num":0}]',
      'ชนิดไม่มีจริง': '47',
      'ชนิดเป็นตัวอักษร': '4x',
      'message ว่าง': '4',
      'engine open': '0',
      'engine close': '1',
      'engine ping': '2',
      'engine probe': '2probe',
      'engine upgrade': '5',
      'engine noop': '6',
      'pong มีข้อมูล': '3x',
      'ชนิด engine ไม่มีจริง': '9',
      'ข้อความว่าง': '',
      'เฟรม binary': Buffer.from('0'),
    };
    for (const [stage, make] of [['ก่อนผ่านด่าน', () => ws()], ['ผ่านด่านแล้ว', authed]]) {
      await scenario(`${stage}: รูปแบบนอกรายการ ${Object.keys(odd).length} แบบ → ตัดทุกแบบ ไม่มีคำตอบ`, async () => {
        const passed_ = [];
        for (const [label, packet] of Object.entries(odd)) {
          const c = await make();
          await until(() => c.got.length > 0);
          const before = c.got.length;
          c.s.send(packet);
          if (!(await until(() => c.closed, 1000)) || c.got.length !== before) passed_.push(label);
          c.s.terminate();
        }
        return { passed: passed_ };
      }, (s, o) => calm(s) && o.passed.length === 0 || !check(`  รูปแบบที่รอด: ${o.passed.join(' · ')}`, false));
    }
    await scenario('100 การเชื่อมต่อยิง "4 /<ชื่อ 15,000 ตัว>," โดยไม่อ่านคำตอบ (#80) → ตัดหมด', async () => {
      const list = await Promise.all(Array.from({ length: 100 }, authed));
      const name = `4 /${'n'.repeat(15000)},`;
      for (const c of list) c.s._socket.pause();
      for (let round = 0; round < 30; round += 1) for (const c of list) if (c.s.readyState === 1) c.s.send(name);
      await sleep(1000);
      for (const c of list) c.s._socket?.resume();
      return { closed: await until(() => list.every((c) => c.closed)) };
    }, cutOff);
    await scenario('รูปแบบที่ client ส่งจริง (EVENT · pong · DISCONNECT · CONNECT ใหม่) ไม่ถูกตัด', async () => {
      const c = await authed();
      for (const m of ['42["readyForNextRound"]', '42["submitClue",{"clue":"x"}]', '3', '41']) c.s.send(m);
      await sleep(50); // socket.io ทำ DISCONNECT ใน tick ถัดไป — CONNECT ที่ตามติดกันถูกตัดอยู่แล้วเป็นปกติ
      c.s.send(CONNECT);
      await until(() => c.got.filter((m) => m.startsWith('40')).length === 2);
      c.s.send('42["a"]'); // client จริงรอ CONNECT ตอบก่อนส่ง event
      await sleep(300);
      const outcome = { alive: !c.closed, joins: c.got.filter((m) => m.startsWith('40')).length };
      c.s.close();
      return outcome;
    }, (s, o) => clean(s) && o.alive && o.joins === 2);

    // ── 3. ผ่านด่านแล้ว ยิงรัวด้วยรูปแบบที่ถูก (ใครก็ขอ token guest ได้) ──
    for (const [label, packet] of Object.entries({ EVENT: '42["a"]', pong: '3', 'CONNECT ซ้ำ': CONNECT })) {
      await scenario(`ผ่านด่านแล้ว ${label} 2000 ข้อความ → ตัด`, async () => flood(await authed(), Array(2000).fill(packet)), cutOff);
    }
    await scenario('ผ่านด่านแล้ว DISCONNECT/CONNECT สลับรัว → ตัด อ่านฐานไม่พุ่ง', async () => flood(await authed(), Array.from({ length: 120 }, (_, i) => (i % 2 ? CONNECT : '41'))), (s, o) => cutOff(s, o) && s.reads <= 3);
    await scenario('ผ่านด่านแล้วส่งข้อความใหญ่ (15 KB) รัว → ตัดที่เพดานขนาดรวม', async () => {
      const c = await authed();
      let sent = 0;
      while (sent < 100 && c.s.readyState === 1) {
        c.s.send(`42["a","${'x'.repeat(15000)}"]`);
        sent += 1;
        await sleep(5);
      }
      return { closed: await until(() => c.closed), sent };
    }, (s, o) => cutOff(s, o) && o.sent < 40);
    for (const [label, n, size] of [['จำนวน (600 ข้อความเล็ก)', 600, 0], ['ขนาด (100 ข้อความ 16 KB)', 100, 16 * 1024]]) {
      await scenario(`คำตอบค้างรอส่งเกินเพดาน${label} → ส่งอะไรมาอีกก็ตัด`, async () => {
        const c = await authed();
        c.s._socket.pause();
        await ask('emit', { n: 800, size: 16 * 1024 }); // เติมบัฟเฟอร์ของสายให้เต็มก่อน ที่เหลือจึงค้างใน server
        await sleep(300);
        await ask('emit', { n, size });
        c.s.send('42["a"]');
        await sleep(500);
        c.s._socket?.resume();
        return { closed: await until(() => c.closed) };
      }, (s, o) => !s.dead && o.closed && s.conns === 0 && s.sockets === 0);
    }

    // ── 4. client จริงยังเล่นได้ ──
    const client = (options) => ioClient(`http://127.0.0.1:${port}`, { auth: { token }, reconnectionDelay: 50, reconnectionDelayMax: 100, randomizationFactor: 0, ...options });
    const c = client({ transports: ['websocket'] });
    try {
      const up = () => until(() => c.connected);
      const connected = await up();
      let dropped = 0;
      c.on('disconnect', () => { dropped += 1; });
      for (let i = 0; i < 100; i += 1) c.emit('readyForNextRound');
      c.emit('submitClue', { clue: 'ก'.repeat(60) });
      await sleep(1200);
      const kept = c.connected && dropped === 0;
      c.io.engine.close();
      await sleep(20);
      const back = await up();
      c.disconnect();
      c.connect();
      check('client จริง (websocket แบบแอป/เว็บ): ต่อ ส่ง 100 event ไม่ถูกตัด สายหลุดต่อใหม่ได้ ออกแล้วเข้าใหม่ได้', connected && kept && back && (await up()), `dropped=${dropped}`);
    } finally {
      c.close();
    }
    const polling = client({ reconnection: false });
    try {
      let failure = null;
      polling.on('connect_error', (e) => { failure = e; });
      await until(() => failure);
      check('client ที่ใช้ค่าตั้งต้น (เริ่มด้วย polling) → ต่อไม่ได้', Boolean(failure) && !polling.connected, String(failure?.message));
    } finally {
      polling.close();
    }
    await settled();
    check('จบทุกชุดแล้ว server ยังอยู่', !dead, childErr.slice(-200));
  } finally {
    for (const x of sockets) x.terminate();
    child.kill();
  }

  console.log(`\nผ่าน ${passed} · ไม่ผ่าน ${failed}`);
  process.exit(failed ? 1 : 0);
}

(process.argv[2] === 'serve' ? serve() : main()).catch((err) => {
  console.log(`  FAIL error ที่ไม่คาด :: ${err.stack || err}`);
  process.exit(1);
});

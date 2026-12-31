// สวิตช์โหมด "ฉันคือใคร" ฝั่ง server (T-2719 · design.md §3.17 RM-18 · RM-3 · RM-7 · RM-8 · test-plan.md TP-RM18 ข้อ 1–5 · 7)
//
// ไม่ต้องใช้ DB: ทุกเคสรันเป็น process ลูก (config/features ตัดสินตอนโหลด require ซ้ำใน process เดียวไม่ได้)
//   · ส่วน "ค่า" และ "ไม่บูต" โหลดแค่ config/env + config/features
//   · ส่วน "พฤติกรรม" (--probe) เปิด server จริง + socket.io-client จริงด้วย auth-stub (ไม่แตะฐาน) แล้วพิมพ์ผลเป็น JSON ให้ตัวแม่ตรวจ
// ความปลอดภัยของเทสต์: process ลูกทุกตัวถูกบังคับ DATABASE_URL ไปที่พอร์ตที่ต่อไม่ได้ (127.0.0.1:1) — ไม่แตะฐาน dev
//
// ข้อ 6 (ชุดเดิมของ whoami รันตอนเปิดโดยไม่แก้): `npm test` รันทุกชุดใน full → auto = เปิด · ชุดที่ใช้ whoami ใน beta (admin-stats) ตั้ง GAME_MODE_WHOAMI=on เอง
const path = require('path');
const ROOT = path.join(__dirname, '..');
const PROBE = process.argv.includes('--probe');

if (PROBE) {
  // ── process ลูก: พฤติกรรมจริงผ่าน socket · โหมดที่รันมาจาก env ที่ตัวแม่ตั้ง ──
  const { tokenFor } = require('./lib/auth-stub'); // ต้องมาก่อน server/src/**
  const http = require('http');
  const { io: ioClient } = require('socket.io-client');
  const createApp = require(ROOT + '/server/src/app');
  const createRealtimeServer = require(ROOT + '/server/src/realtime');
  const userRepository = require(ROOT + '/server/src/db/repositories/userRepository');
  const Room = require(ROOT + '/server/src/game/Room');
  userRepository.findById = async () => null; // อวาตาร์ตอนเข้าห้องไม่ต้องแตะฐาน (roomHandlers#currentAvatar ใช้แถวจาก token แทน)

  const race = (sock, events, ms = 3000) => new Promise((resolve) => {
    const hs = [];
    const off = () => hs.forEach(([e, h]) => sock.off(e, h));
    const t = setTimeout(() => { off(); resolve({ event: '__timeout' }); }, ms);
    for (const e of events) { const h = (payload) => { clearTimeout(t); off(); resolve({ event: e, payload }); }; hs.push([e, h]); sock.on(e, h); }
  });

  (async () => {
    const server = http.createServer(createApp());
    const realtime = createRealtimeServer(server);
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const port = server.address().port;
    const connect = (id) => new Promise((resolve, reject) => {
      const s = ioClient(`http://127.0.0.1:${port}`, { transports: ['websocket'], reconnection: false, auth: { token: tokenFor(id) } });
      s.on('connect', () => resolve(s));
      s.on('connect_error', reject);
    });
    const rooms = realtime.ctx.rooms;
    const HOST_REJOIN = 'changeme-' + 'h1'; // ค่าทดสอบตายตัว ไม่ใช่ความลับจริง
    const WRONG_REJOIN = 'changeme-' + 'wrong';
    const out = {};

    const cfg = await fetch(`http://127.0.0.1:${port}/api/app/config`, { headers: { authorization: `Bearer ${tokenFor(1)}` } });
    out.config = { status: cfg.status, body: await cfg.json() };

    const a = await connect(1);
    const b = await connect(2);
    const c = await connect(99); // เจ้าของที่นั่ง h1 (hostUserId 99) — rejoin ต้องมาจากบัญชีเจ้าของที่นั่ง (GA-13) ไม่งั้นถูกปฏิเสธด้วยเหตุอื่นที่ไม่ใช่ที่ทดสอบ

    // createRoom whoami
    a.emit('createRoom', { pid: 'probe-a1', mode: 'whoami', clueRounds: 1 });
    const created = await race(a, ['roomCreated', 'gameError']);
    out.create = { event: created.event, message: created.payload?.message, mode: created.payload?.mode, roomCount: rooms.rooms.size, modes: [...rooms.rooms.values()].map((r) => r.mode) };

    // ควบคุม: แกะดำสร้างได้เสมอ
    a.emit('leaveRoom');
    await new Promise((r) => setTimeout(r, 150));
    a.emit('createRoom', { pid: 'probe-a2', mode: 'blacksheep', clueRounds: 1 });
    const control = await race(a, ['roomCreated', 'gameError']);
    out.control = { event: control.event, mode: control.payload?.mode };

    // ห้อง whoami ค้างในหน่วยความจำ (กรณีที่ปกติไม่มี) — ฉีดตรงเข้าทะเบียน แล้วลองเข้า/กลับเข้า
    const stale = new Room({ code: 'ZZWHO1', hostId: 'h1', hostNickname: 'host', hostSocketId: null, hostRejoinToken: HOST_REJOIN, hostUserId: 99, hostAvatar: null, mode: 'whoami', initialClueRounds: 1 });
    rooms.rooms.set('ZZWHO1', stale);
    b.emit('joinRoom', { code: 'ZZWHO1', pid: 'probe-b1' });
    const joined = await race(b, ['roomJoined', 'gameError']);
    out.join = { event: joined.event, message: joined.payload?.message, playersAfter: stale.players.size };
    // คำขอจากเว็บ (webRoom: true) — GAME_MODE_WHOAMI=web เปิดเฉพาะทางนี้
    const d = await connect(3);
    d.emit('joinRoom', { code: 'ZZWHO1', pid: 'probe-d1', webRoom: true });
    const webJoined = await race(d, ['roomJoined', 'gameError']);
    d.emit('leaveRoom');
    await new Promise((r) => setTimeout(r, 150));
    d.emit('createRoom', { pid: 'probe-d2', mode: 'whoami', clueRounds: 1, webRoom: true });
    const webCreated = await race(d, ['roomCreated', 'gameError']);
    out.web = { join: webJoined.event, create: webCreated.event, message: webCreated.payload?.message, maxPlayers: webCreated.payload?.maxPlayers };
    d.close();
    c.emit('rejoinRoom', { code: 'ZZWHO1', pid: 'h1', rejoinToken: HOST_REJOIN });
    const rejoined = await race(c, ['rejoined', 'rejoinFailed', 'gameError']);
    out.rejoin = { event: rejoined.event, message: rejoined.payload?.message };
    c.emit('rejoinRoom', { code: 'ZZWHO1', pid: 'h1', rejoinToken: WRONG_REJOIN });
    const wrong = await race(c, ['rejoined', 'rejoinFailed', 'gameError']);
    out.rejoinWrongToken = { event: wrong.event, message: wrong.payload?.message };

    console.log('RESULT ' + JSON.stringify(out));
    a.close(); b.close(); c.close(); server.close();
    process.exit(0);
  })().catch((e) => { console.error('probe ล้ม:', e); process.exit(2); });
} else {
  const { spawnSync } = require('child_process');
  let pass = 0;
  let fail = 0;
  const check = (name, ok, extra = '') => {
    if (ok) { pass++; console.log('  PASS ' + name); }
    else { fail++; console.log('  FAIL ' + name + (extra ? ' :: ' + extra : '')); }
  };
  const section = (t) => console.log(`\n[${t}]`);

  const DEAD_DB = 'postgresql://changeme@127.0.0.1:1/changeme';
  const MESSAGE = /GAME_MODE_WHOAMI ไม่ถูกต้อง/;
  // whoami = undefined → ไม่ตั้งตัวแปรเลย · matchMode = undefined → ไม่ตั้ง MATCH_MODE
  function run(args, { release, whoami, matchMode, extra = {} }) {
    const env = { ...process.env, DATABASE_URL: DEAD_DB, JWT_SECRET: 'changeme'.repeat(5), ...extra };
    delete env.GAME_MODE_WHOAMI;
    delete env.MATCH_MODE;
    if (release === undefined) delete env.RELEASE_MODE; else env.RELEASE_MODE = release;
    if (whoami !== undefined) env.GAME_MODE_WHOAMI = whoami;
    if (matchMode !== undefined) env.MATCH_MODE = matchMode;
    const r = spawnSync(process.execPath, args, { cwd: ROOT, env, encoding: 'utf8', timeout: 60000 });
    return { status: r.status, out: `${r.stdout || ''}${r.stderr || ''}` };
  }
  const loadFeatures = "const f = require('./server/src/config/features'); console.log('RESULT ' + JSON.stringify({ whoami: f.features.whoami, web: f.features.whoamiWeb, frozen: Object.isFrozen(f.features), keys: Object.keys(f.features).length, byMode: [f.FEATURES_BY_MODE.beta.whoami, f.FEATURES_BY_MODE.full.whoami] }));";
  const parse = (r) => { const m = /RESULT (.*)/.exec(r.out); return m ? JSON.parse(m[1]) : null; };

  // ── 1) TP-RM18 ข้อ 1: GAME_MODE_WHOAMI × RELEASE_MODE ──
  section('1. features.whoami = f(GAME_MODE_WHOAMI, RELEASE_MODE) — auto ตามโหมด · on/off ทับได้ทั้งสองโหมด (RM-18)');
  const MATRIX = [
    ['ไม่ตั้ง + beta', 'beta', undefined, false], ['ไม่ตั้ง + full', 'full', undefined, true],
    ['auto + beta', 'beta', 'auto', false], ['auto + full', 'full', 'auto', true],
    ['on + beta (ทับเปิด)', 'beta', 'on', true], ['on + full', 'full', 'on', true],
    ['off + beta', 'beta', 'off', false], ['off + full (ทับปิด)', 'full', 'off', false],
    ['ไม่ตั้ง RELEASE_MODE (= beta) + ไม่ตั้ง', undefined, undefined, false],
    ['web + beta (เปิดเฉพาะเว็บ)', 'beta', 'web', false, true], ['web + full (เปิดเฉพาะเว็บ)', 'full', 'web', false, true],
  ];
  for (const [why, release, whoami, expected, web = expected] of MATRIX) {
    const r = run(['-e', loadFeatures], { release, whoami });
    const p = r.status === 0 ? parse(r) : null;
    check(`${why} → features.whoami = ${expected} · whoamiWeb = ${web}`, p && p.whoami === expected && p.web === web && p.frozen === true, `${r.status} ${r.out.slice(0, 200)}`);
  }
  const base = parse(run(['-e', loadFeatures], { release: 'full' }));
  check('features มี 14 คีย์ · ตารางโหมดเดิม beta=false / full=true (ค่าของ auto)', base && base.keys === 14 && base.byMode[0] === false && base.byMode[1] === true, JSON.stringify(base));

  // ── 2) TP-RM18 ข้อ 2: ค่าอื่นไม่บูต ──
  section('2. ค่าที่ไม่ใช่ auto / on / off ตรงตัว → ไม่บูตทุกทางเข้า (โหลด env/features · server)');
  const BAD = [['On', 'On'], ['ON', 'ON'], ['yes', 'yes'], ['"off " (ช่องว่างท้าย)', 'off '], ['" on" (ช่องว่างหน้า)', ' on'], ['Auto', 'Auto'], ['true', 'true'], ['1', '1'], ['Web', 'Web'], ['สตริงว่าง ("")', ''], ['off\\n', 'off\n']];
  for (const [why, value] of BAD) {
    for (const release of ['beta', 'full']) {
      const r = run(['-e', loadFeatures], { release, whoami: value });
      check(`ไม่บูต (${release}): ${why}`, r.status !== 0 && MESSAGE.test(r.out) && /auto/.test(r.out) && /on/.test(r.out) && /off/.test(r.out), `${r.status} ${r.out.slice(0, 160)}`);
    }
  }
  const serverEntry = run(['server/src/index.js'], { release: 'full', whoami: 'On' });
  check('server/src/index.js ไม่บูตด้วย GAME_MODE_WHOAMI=On (exit ≠ 0 · ข้อความของด่านนี้)', serverEntry.status !== 0 && MESSAGE.test(serverEntry.out), `${serverEntry.status} ${serverEntry.out.slice(0, 200)}`);
  const envOnly = run(['-e', "const { env } = require('./server/src/config/env'); console.log('RESULT ' + JSON.stringify({ v: env.gameModeWhoami }));"], { release: 'beta', whoami: 'off' });
  check('อ่านครั้งเดียวตอนโหลด: env.gameModeWhoami = ค่าที่ตั้ง (off) — ไม่มีทางรับค่าจากคำขอ (RM-7)', parse(envOnly)?.v === 'off', envOnly.out.slice(0, 200));

  // ── 5) TP-RM18 ข้อ 5: MATCH_MODE=whoami ──
  section('5. MATCH_MODE=whoami ขณะที่ whoami ปิด → ไม่บูต · เปิดอยู่ → บูตได้');
  const MM = /MATCH_MODE=whoami/;
  for (const [why, opts, boots] of [
    ['beta + auto (ปิด)', { release: 'beta' }, false], ['beta + off', { release: 'beta', whoami: 'off' }, false], ['full + off', { release: 'full', whoami: 'off' }, false], ['beta + web (คิวมีทั้งแอปและเว็บ)', { release: 'beta', whoami: 'web' }, false],
    ['full + auto (เปิด)', { release: 'full' }, true], ['beta + on (เปิด)', { release: 'beta', whoami: 'on' }, true],
  ]) {
    const r = run(['-e', loadFeatures], { ...opts, matchMode: 'whoami' });
    check(`MATCH_MODE=whoami · ${why} → ${boots ? 'บูตได้' : 'ไม่บูต พร้อมข้อความ'}`, boots ? r.status === 0 : (r.status !== 0 && MM.test(r.out)), `${r.status} ${r.out.slice(0, 200)}`);
  }
  const mmServer = run(['server/src/index.js'], { release: 'beta', matchMode: 'whoami' });
  check('server/src/index.js ไม่บูตเมื่อ MATCH_MODE=whoami ขณะปิด (beta ไม่ตั้งสวิตช์)', mmServer.status !== 0 && MM.test(mmServer.out), `${mmServer.status} ${mmServer.out.slice(0, 200)}`);
  const mmOther = run(['-e', loadFeatures], { release: 'beta', matchMode: 'quiz' });
  check('MATCH_MODE=quiz / ไม่ตั้ง ใน beta → บูตได้ (กั้นเฉพาะ whoami)', mmOther.status === 0 && run(['-e', loadFeatures], { release: 'beta' }).status === 0, mmOther.out.slice(0, 200));

  // ── 3 · 4 · 7) พฤติกรรมจริงผ่าน socket / HTTP ──
  const probe = (opts) => {
    const r = run([__filename, '--probe'], opts);
    const parsed = parse(r);
    return { parsed, raw: r.out.slice(-400) };
  };
  const CLOSED = 'โหมดนี้ยังไม่เปิด';
  for (const [label, opts] of [['full + off', { release: 'full', whoami: 'off' }], ['beta + auto (ไม่ตั้งสวิตช์)', { release: 'beta' }]]) {
    section(`3/4/7. ปิดอยู่ (${label}) — createRoom / joinRoom / rejoinRoom / /api/app/config`);
    const { parsed: p, raw } = probe(opts);
    if (!p) { check('probe รันได้', false, raw); continue; }
    check(`createRoom {mode:'whoami'} → gameError "${CLOSED}"`, p.create.event === 'gameError' && p.create.message === CLOSED, JSON.stringify(p.create));
    check('ไม่มีห้องถูกสร้าง — ไม่ใช่ได้ห้องแกะดำแทน (ไม่มี roomCreated · ทะเบียนห้องว่าง)', p.create.mode === undefined && p.create.roomCount === 0 && p.create.modes.length === 0, JSON.stringify(p.create));
    check('ควบคุม: createRoom แกะดำยังสร้างได้ตามปกติ', p.control.event === 'roomCreated' && p.control.mode === 'blacksheep', JSON.stringify(p.control));
    check(`joinRoom เข้าห้อง whoami ค้าง → gameError "${CLOSED}" · ไม่มีใครถูกเพิ่มในห้อง`, p.join.event === 'gameError' && p.join.message === CLOSED && p.join.playersAfter === 1, JSON.stringify(p.join));
    check(`rejoinRoom (token ถูก) เข้าห้อง whoami → rejoinFailed "${CLOSED}"`, p.rejoin.event === 'rejoinFailed' && p.rejoin.message === CLOSED, JSON.stringify(p.rejoin));
    check('rejoinRoom (token ผิด) ยังได้ข้อความทั่วไป ไม่เปิดเผยว่าเป็นห้องโหมดอะไร', p.rejoinWrongToken.event === 'rejoinFailed' && p.rejoinWrongToken.message !== CLOSED, JSON.stringify(p.rejoinWrongToken));
    check('คำขอจากเว็บก็ถูกปฏิเสธเหมือนกัน', p.web.create === 'gameError' && p.web.join === 'gameError' && p.web.message === CLOSED, JSON.stringify(p.web));
    const f = p.config.body?.features || {};
    check('GET /api/app/config → 200 · features 14 คีย์ รวม whoami=false · whoamiWeb=false (RM-8)', p.config.status === 200 && Object.keys(f).length === 14 && f.whoami === false && f.whoamiWeb === false, JSON.stringify(p.config));
  }
  for (const [label, opts] of [['full + auto', { release: 'full' }], ['beta + on', { release: 'beta', whoami: 'on' }]]) {
    section(`3/4/7. เปิดอยู่ (${label}) — เล่นได้เหมือนเดิม`);
    const { parsed: p, raw } = probe(opts);
    if (!p) { check('probe รันได้', false, raw); continue; }
    check("createRoom {mode:'whoami'} → roomCreated mode=whoami (ไม่ตกเป็นแกะดำ)", p.create.event === 'roomCreated' && p.create.mode === 'whoami' && p.create.modes.join() === 'whoami', JSON.stringify(p.create));
    check('joinRoom เข้าห้อง whoami → roomJoined · rejoinRoom (token ถูก) → rejoined', p.join.event === 'roomJoined' && p.rejoin.event === 'rejoined', JSON.stringify([p.join, p.rejoin]));
    const f = p.config.body?.features || {};
    check('GET /api/app/config → features 14 คีย์ รวม whoami=true · whoamiWeb=true', p.config.status === 200 && Object.keys(f).length === 14 && f.whoami === true && f.whoamiWeb === true, JSON.stringify(p.config));
  }
  {
    section('8. เปิดเฉพาะเว็บ (beta + web) — คำขอจากเว็บผ่าน · แอปถูกปฏิเสธ');
    const { parsed: p, raw } = probe({ release: 'beta', whoami: 'web' });
    check('probe รันได้', Boolean(p), raw);
    if (p) {
      check(`แอป (ไม่มี webRoom): สร้างและเข้าไม่ได้ "${CLOSED}"`, p.create.event === 'gameError' && p.create.message === CLOSED && p.join.event === 'gameError' && p.join.message === CLOSED && p.join.playersAfter === 1, JSON.stringify([p.create, p.join]));
      check('เว็บ: สร้างและเข้าได้ · เพดานห้อง 10 คน', p.web.create === 'roomCreated' && p.web.join === 'roomJoined' && p.web.maxPlayers === 10, JSON.stringify(p.web));
      check('คนที่มีที่นั่งอยู่แล้วกลับเข้าห้องได้', p.rejoin.event === 'rejoined', JSON.stringify(p.rejoin));
      const f = p.config.body?.features || {};
      check('/api/app/config: whoami=false (แอปซ่อนการ์ด) · whoamiWeb=true', f.whoami === false && f.whoamiWeb === true, JSON.stringify(f));
    }
  }

  console.log(`\nรวม: ${pass} ผ่าน / ${fail} ไม่ผ่าน`);
  process.exit(fail === 0 ? 0 : 1);
}

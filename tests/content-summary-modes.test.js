// GET /api/admin/content-summary คืน releaseMode + modes (T-2413 · design.md AS-1 · RM-18 · RM-19 · test-plan.md TP-2413 ข้อ 1–3)
//
// ไม่ต้องใช้ DB: features ตัดสินตอนโหลดโมดูล (อ่านครั้งเดียวตอนบูต — RM-7) ทุกเคสจึงรันเป็น process ลูกตามชุดตัวแปรสภาพแวดล้อม
// process ลูกเปิด app จริง (router + requireAdmin + adminLimiter จริง) แต่ **ตัดเฉพาะ statsRepository.contentSummary** เป็นข้อมูลคงที่ (ไม่แตะฐาน)
// ฟิลด์ที่ผูกกับฐานจริง (นับถูก · ไม่มี 'กลาง') ถูกพิสูจน์ที่ admin-content.test.js (ทั้งสองโหมด) และ entity-difficulty.test.js
// ความปลอดภัยของเทสต์: DATABASE_URL ของ process ลูกถูกบังคับไปที่พอร์ตที่ต่อไม่ได้
const path = require('path');
const { spawnSync } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PROBE = process.argv.includes('--probe');

if (PROBE) {
  const http = require('http');
  const statsRepository = require(ROOT + '/server/src/db/repositories/statsRepository');
  const createApp = require(ROOT + '/server/src/app');
  const { env } = require(ROOT + '/server/src/config/env');
  const FIXED = { whoami: [{ entityType: 'player', category: 'x', difficulty: 'ยาก', total: 2, active: 1 }], blacksheep: [{ entityType: 'player', category: 'x', total: 1, playable: 1 }], quiz: [{ category: 'q', difficulty: 'กลาง', total: 3, active: 3 }] };
  let dbCalls = 0;
  statsRepository.contentSummary = async () => { dbCalls += 1; return JSON.parse(JSON.stringify(FIXED)); };
  (async () => {
    const server = http.createServer(createApp());
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const port = server.address().port;
    const get = async (headers) => {
      const res = await fetch(`http://127.0.0.1:${port}/api/admin/content-summary`, { headers });
      return { status: res.status, text: await res.text() };
    };
    const ok = await get({ 'x-admin-key': env.adminKey });
    const none = await get({});
    const wrong = await get({ 'x-admin-key': 'changeme-wrong' });
    const post = await fetch(`http://127.0.0.1:${port}/api/admin/content-summary`, { method: 'POST', headers: { 'x-admin-key': env.adminKey } });
    const bearer = await get({ authorization: 'Bearer changeme' });
    console.log('RESULT ' + JSON.stringify({ ok: { status: ok.status, body: JSON.parse(ok.text), text: ok.text }, none: none.status, wrong: wrong.status, post: post.status, bearer: bearer.status, dbCalls, fixed: FIXED, adminKey: env.adminKey }));
    server.close();
    process.exit(0);
  })().catch((e) => { console.error('probe ล้ม:', e); process.exit(1); });
} else {
  let pass = 0;
  let fail = 0;
  const check = (name, ok, extra = '') => {
    if (ok) { pass++; console.log('  PASS ' + name); }
    else { fail++; console.log('  FAIL ' + name + (extra ? ' :: ' + extra : '')); }
  };
  const section = (t) => console.log('\n' + t);
  const adminKey = ['changeme', 'test', 'admin', Math.random().toString(36).slice(2, 8), 'x'.repeat(12)].join('-'); // ค่าทดสอบสร้างตอนรัน ไม่ใช่ความลับจริง
  const DEAD_DB = 'postgresql://changeme@127.0.0.1:1/changeme';
  function probe({ release, whoami }) {
    const env = { ...process.env, DATABASE_URL: DEAD_DB, JWT_SECRET: 'changeme'.repeat(5), ADMIN_KEY: adminKey };
    delete env.GAME_MODE_WHOAMI;
    delete env.MATCH_MODE;
    env.RELEASE_MODE = release;
    if (whoami !== undefined) env.GAME_MODE_WHOAMI = whoami;
    const r = spawnSync(process.execPath, [__filename, '--probe'], { cwd: ROOT, env, encoding: 'utf8', timeout: 60000 });
    const out = `${r.stdout || ''}${r.stderr || ''}`;
    const m = /RESULT (.*)/.exec(out);
    return { parsed: m ? JSON.parse(m[1]) : null, raw: out.slice(-300) };
  }
  const KEYS = 'blacksheep,headsup,quiz,whoami';
  // [ชื่อเคส, ค่า env, whoami ที่คาด] — headsup เปิดทั้งสองโหมด (RM-19) · blacksheep · quiz เปิดเสมอ
  const MATRIX = [
    ['beta ไม่ตั้งสวิตช์ (auto)', { release: 'beta' }, false], ['beta + GAME_MODE_WHOAMI=on', { release: 'beta', whoami: 'on' }, true],
    ['beta + GAME_MODE_WHOAMI=off', { release: 'beta', whoami: 'off' }, false],
    ['full ไม่ตั้งสวิตช์ (auto)', { release: 'full' }, true], ['full + GAME_MODE_WHOAMI=off', { release: 'full', whoami: 'off' }, false],
    ['beta + GAME_MODE_WHOAMI=web', { release: 'beta', whoami: 'web' }, true],
    ['full + GAME_MODE_WHOAMI=on', { release: 'full', whoami: 'on' }, true],
  ];
  section('1-2. releaseMode + modes ตาม features ของ server — ทั้ง beta และ full · สลับ GAME_MODE_WHOAMI แล้วค่าตาม');
  for (const [why, opts, whoami] of MATRIX) {
    const { parsed: p, raw } = probe(opts);
    if (!p) { check(`${why}: probe รันได้`, false, raw); continue; }
    const b = p.ok.body;
    check(`${why} → 200 · releaseMode=${opts.release} · modes = { blacksheep: true, quiz: true, whoami: ${whoami}, headsup: true }`,
      p.ok.status === 200 && b.releaseMode === opts.release && Object.keys(b.modes).sort().join() === KEYS
      && b.modes.blacksheep === true && b.modes.quiz === true && b.modes.whoami === whoami && b.modes.headsup === true, JSON.stringify([p.ok.status, b.releaseMode, b.modes]));
    check(`${why}: ค่าของ modes เป็น boolean จริงทุกตัว ไม่ใช่สตริง`, Object.values(b.modes).every((v) => typeof v === 'boolean'));
    check(`${why}: ฟิลด์เดิม (whoami · blacksheep · quiz) เหมือนที่ repository คืนทุกตัวอักษร — ไม่ถูกเปลี่ยน/ตัด`, JSON.stringify(b.whoami) === JSON.stringify(p.fixed.whoami) && JSON.stringify(b.blacksheep) === JSON.stringify(p.fixed.blacksheep) && JSON.stringify(b.quiz) === JSON.stringify(p.fixed.quiz) && Object.keys(b).sort().join() === 'blacksheep,modes,quiz,releaseMode,whoami');
  }

  section('3. ด่านเดิม: ไม่มี/ผิดคีย์ → ปฏิเสธ · อ่านอย่างเดียว · ไม่มีค่าลับในคำตอบ');
  for (const release of ['beta', 'full']) {
    const { parsed: p, raw } = probe({ release });
    if (!p) { check(`${release}: probe รันได้`, false, raw); continue; }
    check(`${release}: ไม่มีคีย์ → 401 · คีย์ผิด → 401 · Bearer ของผู้เล่นแทนคีย์ → 401 (ไม่เรียก repository เลยสำหรับคำขอที่ถูกปฏิเสธ)`, p.none === 401 && p.wrong === 401 && p.bearer === 401 && p.dbCalls === 1, JSON.stringify([p.none, p.wrong, p.bearer, p.dbCalls]));
    check(`${release}: POST ไม่มีเส้น (อ่านอย่างเดียว) → ไม่ใช่ 2xx`, p.post >= 400, String(p.post));
    check(`${release}: คำตอบไม่มีค่าลับ — ไม่มี ADMIN_KEY · JWT_SECRET · DATABASE_URL · ไม่มีคีย์ที่ชื่อบอกความลับ`, !p.ok.text.includes(p.adminKey) && !/secret|password|token|database|jwt|key/i.test(Object.keys(p.ok.body).join() + Object.keys(p.ok.body.modes).join()), p.ok.text.slice(0, 200));
  }

  console.log(`\nรวม: ${pass} ผ่าน / ${fail} ไม่ผ่าน`);
  process.exit(fail === 0 ? 0 : 1);
}

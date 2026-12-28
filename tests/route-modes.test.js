// 🔒 TP-RM ข้อ 14 (design.md §3.17 RM-4 ก · R-25 · M-25 · review.md #69) — วน **ทุกเส้นของ router จริง** ทั้งใน `beta` และ `full`
//
//   · beta: เส้นของความสามารถที่ปิด = 404 แบบเดียวกับเส้นที่ไม่มีอยู่ ไม่ว่าจะถืออะไรมา · เส้นที่เหลือตอบเหมือน full
//   · full: ทุกเส้นเมานต์ครบและยังถือกติกา token ของ MA-11
//   · เส้นใหม่ที่ยังไม่ถูกจัดใน ROUTES ข้างล่าง → ล้ม (กันเส้นที่ลืมเช็ก features)
//
// ไม่ใช้ DB: `features` ถูกอ่านครั้งเดียวตอนโหลด จึงรันโหมดละหนึ่ง process ลูก · ลูกใช้ผู้ใช้ปลอม (lib/auth-stub) และ
// DATABASE_URL ที่ต่อไม่ติดโดยตั้งใจ — เส้นแอดมิน/เส้นเขียนที่ยิงด้วยคีย์ถูกจึงไม่มีทางแตะข้อมูลจริง
// (handler ที่ต้องใช้ฐานตอบ 5xx เหมือนกันทั้งสองโหมด · ด่านชั้นข้อมูลของ beta ตรวจที่ release-mode.test.js)
const { spawnSync } = require('child_process');

const DEAD_DATABASE_URL = 'postgres://changeme:changeme@127.0.0.1:1/changeme_none';
const TEST_ADMIN_KEY = 'changeme-test-admin-key-0000000';
const MARK = 'ROUTE_MODES_RESULT=';
// ความสามารถที่ปิดใน beta ตาม design.md RM-3 / RM-4 ก — เขียนจากสัญญา ไม่อ่านจาก config/features.js (ถ้าตารางในโค้ดผิดต้องจับได้)
// headsup ไม่อยู่ในรายการนี้แล้ว: เปิดทั้งสองโหมด (RM-19 · T-2721) — ในโหมด beta เส้นของ headsup ต้องเมานต์ครบรวมแอดมินและ /finish
const CLOSED_IN_BETA = new Set(['economy', 'shop', 'ads', 'leaderboard']);

// ทุกเส้นของ router ต้องมีหนึ่งบรรทัดที่นี่ · gate: 'both' = เปิดทั้งสองโหมด ไม่งั้นคือชื่อความสามารถ
// auth: 'bearer' = ต้องมี token · 'admin' = ADMIN_KEY · 'public' = ข้อยกเว้นของ MA-11
const ROUTES = {
  'GET /health': ['both', 'public'],
  'GET /app/config': ['both', 'bearer'],
  'POST /auth/guest': ['both', 'public'],
  'POST /auth/google': ['both', 'public'],
  'POST /auth/apple': ['both', 'public'],
  'POST /auth/apple/nonce': ['both', 'public'],
  'POST /auth/logout': ['both', 'bearer'],
  'GET /auth/me': ['both', 'bearer'],
  'GET /profile/options': ['both', 'bearer'],
  'PUT /profile/name': ['both', 'bearer'],
  'PUT /profile/avatar': ['both', 'bearer'],
  'PUT /profile/frame': ['both', 'bearer'], // RM-17
  'GET /frames': ['both', 'bearer'], // RM-17
  'GET /admin/stats': ['both', 'admin'],
  'GET /admin/content-summary': ['both', 'admin'],
  // ลบบัญชี · บล็อก (design.md §3.21) — เปิดทั้งสองโหมด
  'POST /account/deletion': ['both', 'bearer'],
  'POST /account/deletion/cancel': ['both', 'public'],
  'POST /account/deletion/web': ['both', 'public'],
  'GET /blocks': ['both', 'bearer'],
  'DELETE /blocks/:userId': ['both', 'bearer'],
  'GET /admin/account-deletions': ['both', 'admin'],
  'POST /admin/account-deletions/run': ['both', 'admin'],
  'POST /admin/account-deletions/requests/:id/delete': ['both', 'admin'],
  'POST /admin/account-deletions/requests/:id/reject': ['both', 'admin'],
  'GET /reports': ['both', 'admin'],
  'POST /reports/:id/review': ['both', 'admin'],
  'POST /reports/users/:id/active': ['both', 'admin'],
  'GET /entities': ['both', 'admin'],
  'GET /entities/meta': ['both', 'admin'],
  'POST /entities': ['both', 'admin'],
  'POST /entities/bulk': ['both', 'admin'],
  'PUT /entities/:id': ['both', 'admin'],
  'DELETE /entities/:id': ['both', 'admin'],
  'GET /entity-pairs': ['both', 'admin'],
  'POST /entity-pairs': ['both', 'admin'],
  'PUT /entity-pairs/:id': ['both', 'admin'],
  'DELETE /entity-pairs/:id': ['both', 'admin'],
  'GET /quiz-questions': ['both', 'admin'],
  'GET /quiz-questions/meta': ['both', 'admin'],
  'POST /quiz-questions': ['both', 'admin'],
  'POST /quiz-questions/bulk': ['both', 'admin'],
  'PUT /quiz-questions/:id': ['both', 'admin'],
  'DELETE /quiz-questions/:id': ['both', 'admin'],
  'GET /wallet': ['economy', 'bearer'],
  'GET /wallet/history': ['economy', 'bearer'],
  'GET /items': ['shop', 'bearer'],
  'POST /items/:code/purchase': ['shop', 'bearer'],
  'POST /profile/frames/:code/purchase': ['shop', 'bearer'],
  'GET /ads/config': ['ads', 'bearer'],
  'GET /ads/admob/ssv': ['ads', 'public'],
  'POST /ads/rewarded/ticket': ['ads', 'bearer'],
  'GET /ads/rewarded/ticket/:ticket': ['ads', 'bearer'],
  'GET /headsup/categories': ['both', 'bearer'],
  'GET /headsup/images/:code': ['both', 'bearer'],
  'POST /headsup/deck': ['both', 'bearer'],
  'POST /headsup/finish': ['both', 'bearer'],
  'GET /headsup/admin/categories': ['both', 'admin'],
  'POST /headsup/admin/categories': ['both', 'admin'],
  'PUT /headsup/admin/categories/:id': ['both', 'admin'],
  'DELETE /headsup/admin/categories/:id': ['both', 'admin'],
  'GET /leaderboard': ['leaderboard', 'public'],
};

const PROBES = ['none', 'junk', 'bearer', 'wrongKey', 'adminKey'];

// ───────────────────────── process ลูก: โหลด app ในโหมดเดียว วนเส้นจริง แล้วยิงเส้นที่ตัวแม่สั่ง ─────────────────────────
async function child() {
  const { tokenFor } = require('./lib/auth-stub'); // ต้องมาก่อน server/src/**
  const http = require('http');
  const { listRoutes, fillParams } = require('./lib/list-routes');
  const { env } = require('../server/src/config/env');
  if (env.databaseUrl !== DEAD_DATABASE_URL || env.adminKey !== TEST_ADMIN_KEY) throw new Error('ลูกต้องใช้ฐานปลอมและคีย์ทดสอบเท่านั้น');
  const createApp = require('../server/src/app');
  const apiRouter = require('../server/src/api/routes');
  const { releaseMode } = require('../server/src/config/features');

  const server = http.createServer(createApp());
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  const token = tokenFor(1);
  const headersFor = {
    none: {},
    junk: { authorization: 'Bearer not.a.jwt' },
    bearer: { authorization: `Bearer ${token}` },
    wrongKey: { 'x-admin-key': 'changeme-wrong-key-wrong-key' },
    adminKey: { 'x-admin-key': TEST_ADMIN_KEY },
  };
  let seq = 0;
  const call = async (method, p, headers) => {
    seq += 1;
    // คนละ IP ทุกคำขอ (TRUST_PROXY=1) — ไม่ให้ rate limiter ตอบ 429 มาบังสถานะจริง
    const ip = `10.${(seq >> 16) & 255}.${(seq >> 8) & 255}.${seq & 255}`;
    const res = await fetch(`http://127.0.0.1:${port}${p}`, {
      method,
      headers: { 'content-type': 'application/json', 'x-forwarded-for': ip, ...headers },
      body: method === 'GET' ? undefined : '{}',
    });
    const text = await res.text();
    return { status: res.status, notMounted: res.status === 404 && text.includes('ไม่พบ endpoint') };
  };

  const own = listRoutes(apiRouter).map((r) => `${r.method} ${r.path}`);
  const targets = process.env.ROUTE_MODES_TARGETS ? JSON.parse(process.env.ROUTE_MODES_TARGETS) : own;
  const results = {};
  for (const key of targets) {
    const [method, path] = key.split(' ');
    results[key] = {};
    for (const probe of PROBES) results[key][probe] = await call(method, '/api' + fillParams(path), headersFor[probe]);
  }
  const missing = await call('GET', '/api/qa-no-such-route', headersFor.bearer);
  process.stdout.write(`\n${MARK}${JSON.stringify({ releaseMode, own, results, missing })}\n`, () => process.exit(0));
}

// ───────────────────────── ตัวแม่ ─────────────────────────
function walk(mode, targets) {
  const out = spawnSync(process.execPath, [__filename, '--walk'], {
    encoding: 'utf8',
    timeout: 120000,
    maxBuffer: 20 * 1024 * 1024,
    env: {
      ...process.env,
      RELEASE_MODE: mode,
      NODE_ENV: 'test',
      DATABASE_URL: DEAD_DATABASE_URL,
      ADMIN_KEY: TEST_ADMIN_KEY,
      TRUST_PROXY: '1',
      ADS_REWARDED_ENABLED: 'false',
      ...(targets ? { ROUTE_MODES_TARGETS: JSON.stringify(targets) } : {}),
    },
  });
  const line = String(out.stdout || '').split('\n').find((l) => l.startsWith(MARK));
  if (out.status !== 0 || !line) throw new Error(`วนเส้นในโหมด ${mode} ไม่สำเร็จ (exit ${out.status}): ${String(out.stderr).slice(-1500)}`);
  return JSON.parse(line.slice(MARK.length));
}

function main() {
  let pass = 0;
  let fail = 0;
  const check = (name, problems) => {
    const list = Array.isArray(problems) ? problems : problems ? [] : ['ไม่ผ่าน'];
    if (list.length === 0) { pass += 1; console.log('✓ ' + name); }
    else { fail += 1; console.log(`✗ ${name}\n    ${list.join('\n    ')}`); }
  };

  delete process.env.ROUTE_MODES_TARGETS;
  const full = walk('full');
  const beta = walk('beta', full.own);
  check('ลูกทั้งสองรันในโหมดที่สั่งจริง', full.releaseMode === 'full' && beta.releaseMode === 'beta');
  check(`วนเจอเส้นจริงจาก router (full ${full.own.length} เส้น · beta ${beta.own.length} เส้น)`, full.own.length > 25 && beta.own.length > 15);

  check('ทุกเส้นใน router ถูกจัดความสามารถแล้ว (เส้นใหม่ต้องเพิ่มใน ROUTES)', [...new Set([...full.own, ...beta.own])].filter((k) => !ROUTES[k]));
  check('ไม่มีรายการค้างใน ROUTES ที่ router ไม่มีแล้ว', Object.keys(ROUTES).filter((k) => !full.own.includes(k)));
  check('router ของ beta ไม่มีเส้นที่ full ไม่มี', beta.own.filter((k) => !full.own.includes(k)));

  const closed = Object.keys(ROUTES).filter((k) => CLOSED_IN_BETA.has(ROUTES[k][0]));
  const open = Object.keys(ROUTES).filter((k) => !CLOSED_IN_BETA.has(ROUTES[k][0]));
  check('ทุกบรรทัดที่ไม่ปิดใน beta ถูกระบุ both ชัด ๆ (ไม่ใช่สะกดชื่อความสามารถผิด)', open.filter((k) => ROUTES[k][0] !== 'both'));

  check(`beta: เส้นของความสามารถที่ปิด (${closed.length} เส้น) ไม่อยู่ใน router`, closed.filter((k) => beta.own.includes(k)));
  check('beta: เส้นที่เปิดทั้งสองโหมดอยู่ใน router ครบ', open.filter((k) => !beta.own.includes(k)));
  check('เส้นที่ไม่มีอยู่จริง → 404 "ไม่พบ endpoint" (ตัวเทียบ)', full.missing.notMounted && beta.missing.notMounted);

  const exposed = [];
  for (const k of closed) {
    for (const probe of PROBES) {
      const r = beta.results[k]?.[probe];
      if (!r?.notMounted) exposed.push(`${k} (${probe}) → ${r?.status}`);
    }
  }
  check(`beta: เส้นที่ปิดตอบ 404 เหมือนไม่มีอยู่ ทุกแบบ (${closed.length} × ${PROBES.length})`, exposed);

  const differ = [];
  for (const k of open) {
    for (const probe of PROBES) {
      const b = beta.results[k]?.[probe];
      const f = full.results[k]?.[probe];
      if (!b || !f || b.status !== f.status || b.notMounted !== f.notMounted) differ.push(`${k} (${probe}) → beta ${b?.status} / full ${f?.status}`);
    }
  }
  check(`เส้นที่เปิดทั้งสองโหมด (${open.length} เส้น) ตอบสถานะเท่ากันทุกแบบ`, differ);

  // กติกาสิทธิ์ (MA-11) บนเส้นที่เมานต์อยู่จริงของแต่ละโหมด
  for (const [mode, run, keys] of [['full', full, Object.keys(ROUTES)], ['beta', beta, open]]) {
    const wrong = [];
    for (const k of keys) {
      const r = run.results[k];
      if (!r) { wrong.push(`${k} ไม่ได้ถูกยิง`); continue; }
      const auth = ROUTES[k][1];
      const bad = (probe, ok) => { if (!ok) wrong.push(`${k} (${probe}) → ${r[probe].status}`); };
      for (const probe of PROBES) bad(probe, !r[probe].notMounted);
      if (auth === 'bearer') {
        for (const probe of ['none', 'junk', 'wrongKey', 'adminKey']) bad(probe, r[probe].status === 401);
        bad('bearer', r.bearer.status !== 401);
      } else if (auth === 'admin') {
        for (const probe of ['none', 'junk', 'bearer', 'wrongKey']) bad(probe, r[probe].status === 401);
        bad('adminKey', r.adminKey.status !== 401);
      } else {
        for (const probe of PROBES) bad(probe, r[probe].status !== 401);
      }
      for (const probe of PROBES) bad(probe, r[probe].status !== 429); // ถ้าโดนเพดานความถี่ ผลเทียบข้างบนเชื่อไม่ได้
    }
    check(`${mode}: ${keys.length} เส้นเมานต์จริงและถือกติกา token/ADMIN_KEY ตาม MA-11`, wrong);
  }

  console.log(`\nรวม: ${pass} ผ่าน / ${fail} ไม่ผ่าน`);
  process.exit(fail === 0 ? 0 : 1);
}

if (process.argv.includes('--walk')) {
  child().catch((e) => { console.error(e); process.exit(1); });
} else {
  main();
}

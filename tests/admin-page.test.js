// T-2401 (design.md MA-15 · MA-10 · MA-11 · TP-M23 ข้อ 1–4) — หน้าแอดมิน /admin ที่ server เสิร์ฟเป็นไฟล์ static
//
// T-2411 (ภาพรวม) · T-2404 (จัดการเนื้อหา) · T-2402 (รายงานผู้เล่น): หน้าแอดมินมีหลายไฟล์ใน server/admin/ — ชุดนี้ตรวจแบบไม่ใช้เบราว์เซอร์: เสิร์ฟครบ · CSP ไม่ถูกลดระดับ ·
// ไม่ใช้ innerHTML/localStorage กับคีย์ · และรันตรรกะเล็กๆ ที่แยกได้ (ตัวเรียก API · ระดับของคู่) ใน vm
//
// ไม่ต้องใช้ DB — ยิง request จริงเข้า app ที่ createApp() คืนมา (เคสที่ต้องมีคีย์ใช้ ADMIN_KEY ชั่วคราวที่ตั้งในเทสต์นี้เอง
// ไม่อ่านจาก .env และไม่เรียกเส้นที่แตะฐาน) · ข้อ 5–7 ของ TP-M23 เป็นงาน T-2402…T-2404 ข้อ 8 เป็นด่านของคน
process.env.RELEASE_MODE = process.env.RELEASE_MODE || 'full'; // ชุดนี้ทดสอบเส้นทางเต็ม (design.md RM-12) — ต้องตั้งก่อน require โค้ด server
const fs = require('fs');
const http = require('http');
const path = require('path');
const vm = require('vm');
const createApp = require('../server/src/app');
const { env } = require('../server/src/config/env');
const { ADMIN_DIR } = require('../server/src/admin/adminPage');

let passed = 0;
let failed = 0;
function check(name, ok, extra = '') {
  if (ok) {
    passed += 1;
    console.log(`✓ ${name}`);
  } else {
    failed += 1;
    console.log(`✗ ${name}${extra ? `\n    ${extra}` : ''}`);
  }
}

function request(port, p, { method = 'GET', headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: p, method, headers }, (res) => {
      let body = '';
      res.on('data', (c) => { body += c; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
    });
    req.on('error', reject);
    req.end();
  });
}

// อ่านค่า CSP เป็น { directive: [source...] }
const raw0 = (r) => String(r.headers['content-security-policy'] || '');
function parseCsp(header) {
  const out = {};
  for (const part of String(header || '').split(';')) {
    const [name, ...sources] = part.trim().split(/\s+/);
    if (name) out[name] = sources;
  }
  return out;
}

(async () => {
  const realKey = env.adminKey;
  env.adminKey = 'changeme-admin-key-for-test-only';
  const server = http.createServer(createApp());
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();

  try {
    console.log('[1] GET /admin ตอบหน้าได้โดยไม่ต้องมี key (static) · ไม่เสิร์ฟ client/dist (MA-10)');
    for (const p of ['/admin', '/admin/']) {
      const r = await request(port, p);
      check(`GET ${p} → 200 text/html`, r.status === 200 && /text\/html/.test(r.headers['content-type'] || ''), `${r.status} ${r.headers['content-type']}`);
      check(`GET ${p} เป็นหน้าแอดมิน (ไม่ใช่ client/dist)`, /หลังบ้านแอดมิน/.test(r.body) && !/id="root"/.test(r.body));
    }
    const head = await request(port, '/admin', { method: 'HEAD' });
    check('HEAD /admin → 200', head.status === 200, String(head.status));
    const post = await request(port, '/admin', { method: 'POST' });
    check('POST /admin → ไม่ใช่ 200 (ไม่รับ method อื่น)', post.status !== 200, String(post.status));
    for (const p of ['/', '/index.html', '/admin.html', '/assets/index.js']) {
      const r = await request(port, p);
      check(`GET ${p} → 404 (ไม่เสิร์ฟ client/dist · ไม่มี /admin.html เดิม)`, r.status === 404 && !/<html/i.test(r.body), `${r.status}`);
    }
    for (const p of ['/admin/nope.js', '/admin/../package.json', '/admin/%2e%2e/package.json', '/admin/..%2f..%2fpackage.json', '/admin/.env', '/admin/%00']) {
      const r = await request(port, p);
      check(`GET ${p} → ไม่ตอบไฟล์นอกโฟลเดอร์ admin (${r.status})`, r.status !== 200 || /หลังบ้านแอดมิน/.test(r.body), `${r.status} ${r.body.slice(0, 60)}`);
    }
    const css = await request(port, '/admin/admin.css');
    const js = await request(port, '/admin/admin.js');
    check('ไฟล์ประกอบ /admin/admin.css · /admin/admin.js เสิร์ฟได้', css.status === 200 && js.status === 200, `${css.status} ${js.status}`);
    check('JS ตอบเป็น javascript (ไม่ใช่ text/html — ไม่ให้ nosniff บล็อก)', /javascript/.test(js.headers['content-type'] || ''), js.headers['content-type']);
    // ทุกไฟล์ที่ index.html อ้าง (css/js หลายไฟล์ตั้งแต่ T-2411) ต้องเสิร์ฟได้จริงและชนิดถูก
    const indexHtml = fs.readFileSync(path.join(ADMIN_DIR, 'index.html'), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
    const referenced = [...indexHtml.matchAll(/\b(?:src|href)="(\/admin\/[A-Za-z0-9._-]+)"/g)].map((m) => m[1]);
    check('index.html อ้างไฟล์ประกอบอย่างน้อย css 1 + js หลายไฟล์', referenced.filter((u) => u.endsWith('.js')).length >= 8 && referenced.some((u) => u.endsWith('.css')), JSON.stringify(referenced));
    for (const url of referenced) {
      const r = await request(port, url);
      const want = url.endsWith('.js') ? /javascript/ : /text\/css/;
      check(`${url} → 200 ชนิดถูก`, r.status === 200 && want.test(r.headers['content-type'] || '') && r.body.length > 0, `${r.status} ${r.headers['content-type']}`);
    }
    const listedJs = fs.readdirSync(ADMIN_DIR).filter((f) => f.endsWith('.js')).map((f) => `/admin/${f}`);
    check('ทุกไฟล์ .js ในโฟลเดอร์ถูกอ้างจาก index.html (ไม่มีไฟล์กำพร้า)', listedJs.every((u) => referenced.includes(u)), JSON.stringify(listedJs.filter((u) => !referenced.includes(u))));

    console.log('[2] CSP ของหน้านี้เข้ม · แยกจาก CSP ของ /api · ไม่โหลดสคริปต์ภายนอก');
    const page = await request(port, '/admin');
    const csp = parseCsp(page.headers['content-security-policy']);
    check('มี CSP', Object.keys(csp).length > 0);
    check("default-src 'none'", JSON.stringify(csp['default-src']) === JSON.stringify(["'none'"]), JSON.stringify(csp['default-src']));
    check("script-src 'self' เท่านั้น", JSON.stringify(csp['script-src']) === JSON.stringify(["'self'"]), JSON.stringify(csp['script-src']));
    check("style-src 'self' เท่านั้น (ไม่มี 'unsafe-inline')", JSON.stringify(csp['style-src']) === JSON.stringify(["'self'"]), JSON.stringify(csp['style-src']));
    check("connect-src 'self' (เรียก API ได้เฉพาะ origin เดียวกัน)", JSON.stringify(csp['connect-src']) === JSON.stringify(["'self'"]));
    for (const d of ['base-uri', 'form-action', 'frame-ancestors', 'object-src']) {
      check(`${d} 'none'`, JSON.stringify(csp[d]) === JSON.stringify(["'none'"]), JSON.stringify(csp[d]));
    }
    const raw = page.headers['content-security-policy'] || '';
    for (const bad of ["'unsafe-inline'", "'unsafe-eval'", 'http:', 'https:', 'data:', 'blob:', '*', 'google', 'googlesyndication']) {
      check(`CSP ไม่มี ${bad}`, !raw.includes(bad), raw);
    }
    check('ไม่มี upgrade-insecure-requests (dev ใช้ http://localhost)', !('upgrade-insecure-requests' in csp));
    check('Cache-Control: no-store', /no-store/.test(page.headers['cache-control'] || ''), String(page.headers['cache-control']));
    check('X-Content-Type-Options: nosniff', page.headers['x-content-type-options'] === 'nosniff');
    check('ไม่มี Set-Cookie · ไม่มี CORS', page.headers['set-cookie'] === undefined && page.headers['access-control-allow-origin'] === undefined);
    check('header CSP ของไฟล์ประกอบก็เข้มเท่ากัน', js.headers['content-security-policy'] === page.headers['content-security-policy']);
    check('CSP ไม่เปิด font-src / frame-src / media-src (ฟอนต์ของเครื่องเท่านั้น · ไม่ฝังอะไร)', !('font-src' in csp) && !('frame-src' in csp) && !('media-src' in csp), raw0(page));

    const apiCsp = (await request(port, '/api/health')).headers['content-security-policy'] || '';
    check('CSP ของ /api ไม่ถูกเปลี่ยน (ยังเป็น default ของ helmet)', apiCsp.includes("default-src 'self'") && apiCsp !== page.headers['content-security-policy'], apiCsp);

    console.log('[2b] เนื้อไฟล์ในหน้า: ไม่มี script ข้ามโดเมน · ไม่มี inline · ไม่ฝังคีย์');
    const files = fs.readdirSync(ADMIN_DIR).map((f) => ({ name: f, text: fs.readFileSync(path.join(ADMIN_DIR, f), 'utf8') }));
    const html = files.find((f) => f.name === 'index.html').text;
    // คอมเมนต์ HTML อธิบายกติกาได้ จึงตัดออกก่อนตรวจแท็ก
    const htmlNoComments = html.replace(/<!--[\s\S]*?-->/g, '');
    const scriptTags = [...htmlNoComments.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
    check('มี <script> อย่างน้อยหนึ่งตัว และทุกตัวมี src แบบ path ใน origin เดียวกัน', scriptTags.length > 0 && scriptTags.every((m) => /\bsrc="\/admin\/[A-Za-z0-9._-]+"/.test(m[1])), JSON.stringify(scriptTags.map((m) => m[1])));
    check('ไม่มี inline script (เนื้อใน <script> ว่าง)', scriptTags.every((m) => m[2].trim() === ''));
    check('ไม่มี <style> / style="" / on*="" (inline)', !/<style\b/i.test(htmlNoComments) && !/\sstyle\s*=/i.test(htmlNoComments) && !/\son[a-z]+\s*=/i.test(htmlNoComments));
    const externals = [...htmlNoComments.matchAll(/\b(?:src|href|action)\s*=\s*"([^"]+)"/gi)].map((m) => m[1]).filter((u) => /^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(u) || /^[a-z][a-z0-9+.-]*:/i.test(u));
    check('ไม่อ้างทรัพยากรข้ามโดเมน/โปรโตคอลใน HTML', externals.length === 0, JSON.stringify(externals));
    check('ไม่มี CDN/URL ภายนอกใน css/js ของหน้า', files.filter((f) => f.name !== 'index.html').every((f) => !/https?:\/\//i.test(f.text)));
    check('ไม่มีค่าคีย์ฝังในไฟล์ใดของหน้า (ADMIN_KEY ของเครื่อง/ของเทสต์)', files.every((f) => (!realKey || !f.text.includes(realKey)) && !f.text.includes(env.adminKey)));

    console.log('[3] การเก็บคีย์ในเบราว์เซอร์ + การใส่ข้อความ (TP-M23 ข้อ 3 — ตรวจจากซอร์ส)');
    const jsFiles = files.filter((f) => f.name.endsWith('.js')).map((f) => ({ name: f.name, code: f.text.split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n') })); // ตัดบรรทัดคอมเมนต์ ตรวจเฉพาะโค้ด
    const allCode = jsFiles.map((f) => f.code).join('\n');
    const codeOf = (name) => (jsFiles.find((f) => f.name === name) || { code: '' }).code;
    check('มีไฟล์ js ของทุกหน้า (dashboard · quiz · pairs · entities · headsup · reports)', ['dashboard.js', 'quiz.js', 'pairs.js', 'entities.js', 'headsup.js', 'reports.js', 'deletions.js', 'api.js', 'admin.js'].every((n) => codeOf(n).length > 0));
    check('คีย์ใช้ sessionStorage (api.js)', /sessionStorage\.setItem\(/.test(codeOf('api.js')) && /sessionStorage\.getItem\(/.test(codeOf('api.js')));
    check('ไม่มี cookie / indexedDB ในไฟล์ใดเลย', !/document\.cookie|indexedDB/.test(allCode));
    check('localStorage อยู่ใน theme.js ไฟล์เดียว และไม่แตะคีย์', jsFiles.filter((f) => /localStorage/.test(f.code)).map((f) => f.name).join() === 'theme.js' && !/adminKey|x-admin-key/i.test(codeOf('theme.js')));
    check('theme.js เก็บเฉพาะชื่อธีม (dark/light)', /'adminTheme'/.test(codeOf('theme.js')) && /\['dark', 'light'\]/.test(codeOf('theme.js')));
    check('ไม่เอาคีย์ใส่ URL (ไม่ต่อคีย์ใน query · บรรทัดที่แตะ location/history ไม่มีคำว่า key)', !/[?&]key=|searchParams/.test(allCode) && allCode.split('\n').filter((l) => /location\.|history\./.test(l)).every((l) => !/key/i.test(l)));
    check('location ถูกใช้ใน admin.js ไฟล์เดียว (เมนูแบบ hash)', jsFiles.filter((f) => /location\./.test(f.code)).map((f) => f.name).join() === 'admin.js');
    check('ไม่ log (ไม่มี console.*)', !/console\./.test(allCode));
    check('ไม่ใช้ innerHTML / outerHTML / insertAdjacentHTML / document.write / eval / new Function — security #16', !/innerHTML|outerHTML|insertAdjacentHTML|document\.write|[^A-Za-z]eval\(|new Function|srcdoc/.test(allCode));
    check('ข้อความจาก server เข้าหน้าเป็น text node/textContent เท่านั้น (dom.js)', /createTextNode/.test(codeOf('dom.js')) && /textContent/.test(codeOf('ui.js')) && !/innerText\s*=/.test(allCode));
    check('ไม่ตั้ง inline style/handler ผ่าน JS (setAttribute style · on*= · cssText · <style>)', !/setAttribute\(\s*['"]style|\.cssText|\.on(click|change|input|submit|load|error|key[a-z]*|focus|blur|mouse[a-z]*)\s*=[^=]|<style/i.test(allCode));
    check('dom.js ปฏิเสธ style และ on* attribute', /ห้ามใช้/.test(codeOf('dom.js')) && /name === 'style'/.test(codeOf('dom.js')));
    check('ส่งคีย์เป็นเฮดเดอร์ x-admin-key (ไม่ใช่ Bearer ผู้เล่น)', /'x-admin-key'/.test(codeOf('api.js')) && !/Authorization|Bearer/i.test(allCode));
    check('ไม่มีฟอนต์/สคริปต์ภายนอก: ไม่มี @import · @font-face · url( ใน css', files.filter((f) => f.name.endsWith('.css')).every((f) => !/@import|@font-face|url\(/i.test(f.text)));

    console.log('[3b] ขอบเขตของหน้า (ตามที่ผู้ใช้อนุมัติ 2026-12-06)');
    const routes = [...htmlNoComments.matchAll(/data-route="([a-z]+)"/g)].map((m) => m[1]);
    check('เมนูมี 7 รายการ: ภาพรวม · ทายคำถาม · คู่คำ · คลังคำ · Heads Up · หมวด (T-2407) · รายงานผู้เล่น · คำขอลบ (WD-4)', JSON.stringify(routes) === JSON.stringify(['dashboard', 'quiz', 'pairs', 'entities', 'headsup', 'reports', 'deletions']), JSON.stringify(routes));
    check('เมนูรายงานผู้เล่นอยู่ใต้กลุ่ม "ดูแลชุมชน" (ตามร่างที่อนุมัติ)', /ดูแลชุมชน<\/div>\s*<a href="#\/reports" data-route="reports"><span>รายงานผู้เล่น<\/span>/.test(htmlNoComments));
    check('ใช้ชื่อ "คลังคำ" ไม่เหลือ "ตัวตน / คำ" ในหน้า', html.includes('คลังคำ') && files.every((f) => !/ตัวตน \/ คำ/.test(f.text)));
    check('ไม่มี DAU / "คนที่เล่นจริง" / ป้ายที่มาของร่าง ในหน้าจริง', !/DAU|คนที่เล่นจริง|ต้องให้ server ทำเพิ่ม|ต้องให้คุณตัดสิน|ป้ายที่มา/.test(`${allCode}
${htmlNoComments}`));
    check('ภาพรวมเรียกเส้นสถิติ/สรุปเนื้อหาจริง และไม่มีเส้นที่ API ไม่มี', /\/api\/admin\/stats/.test(codeOf('dashboard.js')) && /\/api\/admin\/content-summary/.test(codeOf('admin.js')) && !/\/bulk/.test(codeOf('pairs.js')));
    check('ระดับของคู่ไม่ใช่คอลัมน์ "ระดับ A / B" อีกต่อไป', !/ระดับ A \/ B/.test(allCode));
    check('คลังคำ (T-2903): ระดับมาจาก meta.difficulties · ไม่ฮาร์ดโค้ด กลาง ในหน้าคลังคำ/คู่คำ · quiz ใช้รายการ 3 ระดับของตัวเอง · ไม่มี ui.DIFFICULTIES ร่วม', /meta\.difficulties/.test(codeOf('entities.js')) && !/กลาง/.test(codeOf('entities.js')) && !/กลาง/.test(codeOf('pairs.js')) && /QUIZ_DIFFICULTIES/.test(codeOf('quiz.js')) && !/ui\.DIFFICULTIES|\bDIFFICULTIES\b/.test(allCode.replace(/QUIZ_DIFFICULTIES|ENTITY_DIFFICULTIES_FALLBACK/g, '')));
    check('ป้าย "ปิดอยู่" (T-2414): อ่านจาก modes ของ content-summary ผ่าน modeClosed · ไม่เดาจากชื่อโหมดหรือ releaseMode', /modeClosed\(Admin\.summary\.data && Admin\.summary\.data\.modes/.test(codeOf('admin.js')) && /modeOff\('whoami'\)/.test(codeOf('entities.js')) && /modeOff\(modeKey\)/.test(codeOf('dashboard.js')) && !/releaseMode/.test(allCode) && !/GAME_MODE_WHOAMI/.test(allCode));

    console.log('[3c] ตรรกะที่แยกรันได้ (vm — ไม่มีเบราว์เซอร์)');
    const stubStorage = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), _m: m }; };
    function boot(fetchImpl) {
      const sandbox = { window: {}, sessionStorage: stubStorage(), Node: class {}, Intl, fetch: fetchImpl, encodeURIComponent, String, JSON, Error, Promise, Object, Number, Math, Set, Array, RegExp, Date };
      sandbox.window = sandbox; // เหมือนเบราว์เซอร์: window.Admin ↔ ตัวแปรโลก
      vm.createContext(sandbox);
      for (const f of ['dom.js', 'api.js', 'ui.js']) vm.runInContext(files.find((x) => x.name === f).text, sandbox, { filename: f });
      return sandbox;
    }
    const reply = (status, body) => async () => ({ ok: status >= 200 && status < 300, status, json: async () => { if (body === undefined) throw new Error('no body'); return body; } });
    const A = boot(reply(200, {})).Admin;
    check('ระดับของคู่ (§2.16): ยากถ้าคำใดคำหนึ่งเป็น ยาก หรือ กลาง ไม่งั้นง่าย (กลางนับเป็นยาก)', A.ui.pairDifficulty('ยาก', 'ง่าย') === 'ยาก' && A.ui.pairDifficulty('ง่าย', 'ยาก') === 'ยาก' && A.ui.pairDifficulty('ยาก', 'ยาก') === 'ยาก' && A.ui.pairDifficulty('ง่าย', 'กลาง') === 'ยาก' && A.ui.pairDifficulty('กลาง', 'ง่าย') === 'ยาก' && A.ui.pairDifficulty('กลาง', 'กลาง') === 'ยาก' && A.ui.pairDifficulty('ง่าย', 'ง่าย') === 'ง่าย');
    check('ระดับ: คำถาม quiz คง 3 ค่า · ค่าสำรองของคลังคำมี 2 ค่า (ไม่มีรายการร่วม DIFFICULTIES)', JSON.stringify(A.ui.QUIZ_DIFFICULTIES) === JSON.stringify(['ง่าย', 'กลาง', 'ยาก']) && JSON.stringify(A.ui.ENTITY_DIFFICULTIES_FALLBACK) === JSON.stringify(['ง่าย', 'ยาก']) && A.ui.DIFFICULTIES === undefined);
    check('difficultyOptions ใช้รายการที่ส่งให้: คลังคำ 2 ตัวเลือก (+ทุกระดับ) · quiz 3 ตัวเลือก', JSON.stringify(A.ui.difficultyOptions(['ง่าย', 'ยาก'], 'ทุกระดับ').map((o) => o.value)) === JSON.stringify(['', 'ง่าย', 'ยาก']) && A.ui.difficultyOptions(A.ui.QUIZ_DIFFICULTIES).length === 3);
    const modesApi = { blacksheep: true, quiz: true, whoami: false, headsup: true };
    check('ป้าย "ปิดอยู่" (AS-1): ปิดเฉพาะเมื่อ modes[x] === false · true/ไม่มีคีย์/ไม่มี modes/ค่าอื่น = ไม่ติดป้าย (ไม่เดา)', A.ui.modeClosed(modesApi, 'whoami') === true && A.ui.modeClosed(modesApi, 'quiz') === false && A.ui.modeClosed(modesApi, 'headsup') === false && A.ui.modeClosed(modesApi, 'other') === false && A.ui.modeClosed(undefined, 'whoami') === false && A.ui.modeClosed(null, 'whoami') === false && A.ui.modeClosed({ whoami: 0 }, 'whoami') === false && A.ui.modeClosed({ whoami: null }, 'whoami') === false);
    check('ป้ายประเภท + วันที่ภาษาไทย (วันไม่เลื่อนตาม timezone เครื่อง)', A.ui.typeLabel('national_team') === 'ทีมชาติ' && A.ui.fmt.day('2026-12-06') === '6 ธ.ค.' && A.ui.fmt.day('2026-01-31') === '31 ม.ค.');

    const seen = [];
    const S1 = boot(async (url, init) => { seen.push({ url, init }); return reply(200, { ok: 1 })(); });
    S1.Admin.api.key.set('k-test');
    await S1.Admin.api.get('/api/entities', { q: 'เมสซี่ & ๑', difficulty: '', limit: 25 });
    check('api: ส่ง x-admin-key ในเฮดเดอร์ · query เข้ารหัส · ค่าว่างไม่ถูกส่ง · ไม่มีคีย์ใน URL', seen[0].init.headers['x-admin-key'] === 'k-test' && seen[0].url === `/api/entities?q=${encodeURIComponent('เมสซี่ & ๑')}&limit=25` && !seen[0].url.includes('k-test'), seen[0].url);
    const kinds = {};
    for (const [label, status, body] of [['401', 401, { error: 'ไม่มีสิทธิ์' }], ['429', 429, { error: 'ถี่เกินไป' }], ['409', 409, { error: 'ซ้ำ' }], ['404', 404, { error: 'ไม่พบ' }], ['400', 400, { error: 'ผิด' }], ['cfg', 500, { error: 'เซิร์ฟเวอร์ยังไม่ได้กำหนด ADMIN_KEY' }], ['500', 500, { error: 'ภายใน' }], ['html', 502, undefined]]) {
      const B = boot(reply(status, body));
      B.Admin.api.key.set('k');
      let lost = 0;
      B.Admin.api.hooks.onAuthLost = () => { lost += 1; };
      try { await B.Admin.api.get('/api/x'); } catch (e) { kinds[label] = { kind: e.kind, message: e.message, lost }; }
    }
    check('api: จัดชนิด error ถูก (401 auth · 429 limit · 409 conflict · 404 notfound · 400 invalid · ไม่มี ADMIN_KEY = config)', kinds['401'].kind === 'auth' && kinds['429'].kind === 'limit' && kinds['409'].kind === 'conflict' && kinds['404'].kind === 'notfound' && kinds['400'].kind === 'invalid' && kinds.cfg.kind === 'config' && kinds['500'].kind === 'server', JSON.stringify(kinds));
    check('api: ข้อความ error ของ server ส่งต่อตามที่ได้ (429/409) · ตอบไม่ใช่ JSON ได้ข้อความสำรองพร้อมรหัส', kinds['429'].message === 'ถี่เกินไป' && kinds['409'].message === 'ซ้ำ' && /502/.test(kinds.html.message), JSON.stringify(kinds.html));
    check('api: 401 ระหว่างใช้งานเรียก onAuthLost (กลับหน้าเข้าระบบ) · ชนิดอื่นไม่เรียก', kinds['401'].lost === 1 && kinds['429'].lost === 0 && kinds['500'].lost === 0);
    const Bn = boot(async () => { throw new TypeError('Failed to fetch'); });
    Bn.Admin.api.key.set('k');
    const net = await Bn.Admin.api.get('/api/x').catch((e) => e);
    check('api: เครือข่ายล้ม → ชนิด network (ไม่ใช่ข้อความดิบของเบราว์เซอร์)', net.kind === 'network' && /เชื่อมต่อ/.test(net.message), net.message);
    const Bv = boot(reply(401, { error: 'x' }));
    let lostOnVerify = 0;
    Bv.Admin.api.hooks.onAuthLost = () => { lostOnVerify += 1; };
    const ver = await Bv.Admin.api.verify('typed-key').catch((e) => e);
    check('api: ตรวจคีย์ที่เพิ่งพิมพ์ — ผิด = auth แต่ไม่เรียก onAuthLost · ไม่เก็บคีย์ผิดลง sessionStorage', ver.kind === 'auth' && lostOnVerify === 0 && Bv.sessionStorage.getItem('adminKey') === null);
    const noKeyApi = boot(reply(204)).Admin.api; // ไม่มีคีย์ → ไม่ยิง request
    const noKeyErr = await noKeyApi.get('/api/x').catch((e) => e);
    check('api: ไม่มีคีย์ในแท็บ → 401 ทันที ไม่ยิง request', noKeyErr.kind === 'auth');

    console.log('[3d] หน้ารายงานผู้เล่น (T-2402 · MD-6/7/8/13 · UX-42…46)');
    const rp = codeOf('reports.js');
    check('เรียกเส้นจริง: GET /api/reports (status · limit) · POST /:id/review {note} · POST /users/:id/active {active}', /'\/api\/reports'/.test(rp) && /status: dataset/.test(rp) && /limit: LIMIT/.test(rp) && /\/review`, \{ note \}/.test(rp) && /\/users\/\$\{r\.reportedUserId\}\/active`, \{ active: nextActive \}/.test(rp), 'ไม่พบการเรียกที่คาด');
    check('"ตรวจแล้ว" ใช้ status=all กรองที่หน้า (ไม่ส่ง status อื่น) · เพดาน 500 แถว ไม่มี offset/แบ่งหน้า', /state\.filter === 'pending' \? 'pending' : 'all'/.test(rp) && /const LIMIT = 500/.test(rp) && !/offset|ui\.pager/.test(rp));
    check('ผู้รายงานแสดงเป็นรหัส (ไม่มีชื่อ) · ไม่มีช่องชื่อผู้รายงานในโค้ด', /บัญชี #\$\{r\.reporterUserId\}/.test(rp) && !/reporterName|reporterCurrentName/.test(rp));
    check('เลขสองตัวแยกกัน มีหน่วยกำกับ: "รายงานทั้งหมด (ครั้ง)" · "ผู้รายงานไม่ซ้ำ (คน)" และคำอธิบายใต้หัวเรื่อง', /'รายงานทั้งหมด \(ครั้ง\)'/.test(rp) && /'ผู้รายงานไม่ซ้ำ \(คน\)'/.test(rp) && /ไม่ใช่เฉพาะแถวที่เห็น/.test(rp));
    check('ไม่มีปุ่ม/ข้อความลงโทษอัตโนมัติ · ไม่สัญญาลงโทษ · ไม่ใช้สีเตือนตามจำนวนรายงาน', !/ลงโทษอัตโนมัติ'\s*[,)]|แบนถาวร|จะถูก(ลงโทษ|แบน|ปิด)|ban\b/i.test(rp.replace(/ระบบไม่ปิดบัญชีหรือลงโทษให้อัตโนมัติ/g, '')) && !/class: `flag (bad|warn)`[^\n]*(Total|Distinct)/.test(rp) && /ไม่ได้ปิดบัญชีและไม่ลงโทษใคร/.test(rp));
    check('ปิดบัญชีมีเฉพาะในกล่องยืนยันที่บอกว่าหลุดจากเกมทันที · guest บอกว่าไม่กันถาวร (ติดตั้งใหม่ = บัญชีใหม่)', /หลุดจากเกมที่เล่นอยู่ทันที/.test(rp) && /ติดตั้งแอปใหม่จะได้บัญชี guest ใหม่/.test(rp) && /การปิดจึงไม่กันเครื่องนั้นถาวร/.test(rp) && (rp.match(/openAccountConfirm\(/g) || []).length === 2);
    check('ล้มเหลวบอกว่ายังไม่ได้ปิด/เปิดบัญชี และให้ลองซ้ำ · 404 ของผลตรวจแสดงใต้ช่องบันทึก', /ยังไม่ได้ปิดบัญชี/.test(rp) && /ยังไม่ได้เปิดบัญชีกลับ/.test(rp) && /ลองปิดบัญชีอีกครั้ง/.test(rp) && /noteField\.error\(/.test(rp));
    check('อัปเดตแถวจากคำตอบของ server (ไม่โหลดทั้งหน้า) · สลับสถานะบัญชีอัปเดตทุกแถวของบัญชีเดียวกัน', /applyReview/.test(rp) && /for \(const x of state\.rows\)/.test(rp) && /x\.reportedUserId !== r\.reportedUserId/.test(rp) && !/location\./.test(rp));
    check('ข้อความของผู้เล่น (contextText · ชื่อ) ใส่ผ่าน h() เท่านั้น — ไม่มี textContent = กับข้อมูลรายงาน', /h\('div', \{ class: 'evid', tabindex/.test(rp) && !/\.textContent\s*=\s*r\./.test(rp));

    const Rp = boot(reply(200, {}));
    vm.runInContext(files.find((x) => x.name === 'reports.js').text, Rp, { filename: 'reports.js' });
    const L = Rp.Admin.reportsLogic;

      // review.md #153: กล่องปฏิเสธคำขอลบต้องไม่สัญญาว่า "บัญชีไม่ถูกลบ" เมื่อบัญชีกดลบในแอปไว้ด้วย
      const Dp = { Admin: { dom: {}, ui: {} }, Intl, Date, Number, Math };
      Dp.window = Dp;
      vm.createContext(Dp);
      vm.runInContext(files.find((x) => x.name === 'deletions.js').text, Dp, { filename: 'deletions.js' });
      const { rejectNote } = Dp.Admin.deletionsLogic;
      const both = rejectNote({ appDeletionDueAt: '2027-01-05T03:00:00Z' });
      const webOnly = rejectNote({ appDeletionDueAt: null });
      check('ปฏิเสธคำขอของบัญชีที่กดลบในแอปด้วย → บอกว่ายังถูกลบตามกำหนด พร้อมวันที่ · ไม่บอกว่าไม่ถูกลบ', /ยังถูกลบตามกำหนด \(5 ม\.ค\. 2570\)/.test(both) && !both.includes('บัญชีไม่ถูกลบ'), both);
      check('ปฏิเสธคำขอจากเว็บอย่างเดียว → บอกว่าไม่ถูกลบ "จากคำขอนี้" และกรณีกดลบในแอป', webOnly.includes('ไม่ถูกลบจากคำขอนี้') && webOnly.includes('ถ้าเจ้าของกดลบในแอปด้วย'), webOnly);
    check('reports.js ลงทะเบียนหน้า reports ใน Admin.pages', typeof Rp.Admin.pages.reports.mount === 'function');
    check('ตัวนับ null = "นับไม่ได้" (ไม่ใช่ 0) · undefined ก็นับไม่ได้ · 0 จริงแสดง 0', L.countText(null, 'ครั้ง') === 'นับไม่ได้' && L.countText(undefined, 'คน') === 'นับไม่ได้' && L.countText(0, 'ครั้ง') === '0 ครั้ง' && L.countText(1234, 'คน') === '1,234 คน', JSON.stringify([L.countText(null, 'x'), L.countText(0, 'ครั้ง')]));
    check('ข้อความหลักฐาน: null/ว่าง/ช่องว่างล้วน = ไม่มีข้อความ (ข้อความกลางข้อเดียว) · มีตัวอักษร = มี', !L.hasText({ contextText: null }) && !L.hasText({}) && !L.hasText({ contextText: '  \n ' }) && L.hasText({ contextText: 'ซัวเรซ' }) && /ไม่มีข้อความ/.test(L.NO_TEXT) && /ไม่เคยมี/.test(L.NO_TEXT) && /ถูกลบ/.test(L.NO_TEXT));
    check('ชื่อที่แสดง: ชื่อปัจจุบันก่อน ไม่มีค่อยใช้ชื่อตอนถูกรายงาน · ป้ายประเภทบัญชี guest/สมาชิก/ไม่มี (field ยังไม่มาก็ไม่แสดง)', L.displayName({ reportedCurrentName: 'ใหม่', reportedName: 'เก่า' }) === 'ใหม่' && L.displayName({ reportedCurrentName: null, reportedName: 'เก่า' }) === 'เก่า' && L.kindLabel('guest') === 'guest' && L.kindLabel('member') === 'สมาชิก' && L.kindLabel(null) === '' && L.kindLabel(undefined) === '');
    check('แถวไม่มี reportedUserId = ไม่มีบัญชี (ไม่มีปุ่มปิดบัญชี) · มี id = มีบัญชี', !L.hasAccount({ reportedUserId: null }) && !L.hasAccount({}) && L.hasAccount({ reportedUserId: 7 }));
    check('ผู้รายงานเป็นรหัส: บัญชี # → pid ตัดสั้น → ไม่ทราบ', L.reporterLabel({ reporterUserId: 3310 }) === 'บัญชี #3310' && L.reporterLabel({ reporterUserId: null, reporterPid: 'abcdefghijkl' }) === 'pid abcdefgh…' && L.reporterLabel({}) === 'ไม่ทราบ');
    const rows = [
      { id: 1, reportedName: 'แกะน้อย', reportedCurrentName: 'แกะใหญ่', roomCode: 'KQ7M2', reviewedAt: null },
      { id: 2, reportedName: 'ChampTH', reportedCurrentName: null, roomCode: 'M4X9A', reviewedAt: '2026-12-06T10:00:00Z' },
    ];
    const pick = (filter, q) => rows.filter((r) => L.matches(r, filter, q)).map((r) => r.id).join();
    check('ตัวกรอง: รอตรวจ/ตรวจแล้ว/ทั้งหมด · ค้นชื่อ (ทั้งสองชื่อ) หรือรหัสห้อง ไม่สนตัวพิมพ์', pick('pending', '') === '1' && pick('done', '') === '2' && pick('all', '') === '1,2' && pick('all', 'แกะน้อย') === '1' && pick('all', 'แกะใหญ่') === '1' && pick('all', 'champ') === '2' && pick('all', 'm4x9a') === '2' && pick('pending', 'champ') === '' && pick('all', 'ไม่มี') === '');
    check('เวลาแสดงเป็นเวลาไทยพร้อมวัน (UTC 07:20 → 14:20) · ค่าเสียไม่ทำให้พัง', /14:20/.test(L.when('2026-12-07T07:20:00Z')) && L.when(null) === '—' && L.when('x') === '—', L.when('2026-12-07T07:20:00Z'));

    console.log('[3e] หน้า Heads Up · หมวด (T-2407 · UX-47…UX-49 · TP-RM19 ข้อ 13a 13b)');
    const hu = codeOf('headsup.js');
    check('เรียกเส้นจริง: GET/POST /api/headsup/admin/categories · PUT/DELETE /:id · รายชื่อจาก /api/entities ประเภท player', /'\/api\/headsup\/admin\/categories'/.test(hu) && /Admin\.api\.put\(`\$\{PATH\}\/\$\{cat\.id\}`/.test(hu) && /Admin\.api\.del\(`\$\{PATH\}\/\$\{cat\.id\}`/.test(hu) && /Admin\.api\.post\(PATH, newBody\(/.test(hu) && /'\/api\/entities'/.test(hu) && /entityType: 'player'/.test(hu));
    const fieldLabels = [...hu.matchAll(/ui\.field\(\s*(['`])([^'`]*)\1/g)].map((m) => m[2]);
    check('ฟอร์มมีแค่ช่องรหัส (เฉพาะหมวดใหม่) · ชื่อหมวด · ค้นนักเตะ — ไม่มีช่องหน้าตา ราคา ฟรี/ต้องซื้อ ลำดับ คำอธิบาย สถานะ', JSON.stringify(fieldLabels) === JSON.stringify(['รหัสหมวด', 'ชื่อหมวด (ผู้เล่นเห็น · ไม่เกิน ${MAX_NAME})', 'เพิ่มนักเตะ']) && !/ui\.select\(|textArea\(|type: 'color'|type: 'checkbox'|type: 'number'/.test(hu), JSON.stringify(fieldLabels));
    check('ปิดใช้และลบต้องผ่านกล่องยืนยัน (alertdialog) · ลบมี "ปิดใช้แทน" · เปิดใช้กดได้ทันที', /function openDisable/.test(hu) && /function openDelete/.test(hu) && (hu.match(/kind: 'alert'/g) || []).length === 2 && /'ปิดใช้แทน'/.test(hu) && /setActive\(cat, true\)/.test(hu));
    check('ข้อความลบบอกจำนวนรายชื่อที่หาย · ตัวนักเตะยังอยู่ในคลังคำ · หมวดต้องซื้อบอกว่าเลิกขายและคนที่ซื้อเล่นไม่ได้อีก', /รายชื่อในหมวด \(\$\{ui\.fmt\.num\(n\)\} คน\) จะถูกลบ/.test(hu) && /ตัวนักเตะยังอยู่ในคลังคำ/.test(hu) && /ลบแล้วจะเลิกขาย และคนที่ซื้อไว้จะเล่นหมวดนี้ไม่ได้อีก/.test(hu));
    check('ไม่อ่าน releaseMode · โหมดปิดอ่านจาก modeOff(\'headsup\')', !/releaseMode/.test(hu) && /modeOff\('headsup'\)/.test(hu));
    check('index.html โหลด headsup.js ก่อน admin.js', html.indexOf('/admin/headsup.js') > 0 && html.indexOf('/admin/headsup.js') < html.indexOf('/admin/admin.js'));

    const Hb = boot(reply(200, {}));
    vm.runInContext(files.find((x) => x.name === 'headsup.js').text, Hb, { filename: 'headsup.js' });
    const HL = Hb.Admin.headsupLogic;
    check('headsup.js ลงทะเบียนหน้า headsup ใน Admin.pages', typeof Hb.Admin.pages.headsup.mount === 'function');
    const paidCat = { id: 9, code: 'lfc', nameTh: 'ลิเวอร์พูล', subtitle: null, isFree: false, priceCoins: 30, itemActive: true, isActive: true, sortOrder: 7, kitColor: '#aa0000', trimColor: '#ffffff', skinColor: '#f1c7a5', hairColor: '#000000', hairStyle: 'afro', shirtNo: 8, entityIds: [1, 2, 3] };
    const pb = HL.bodyFor(paidCat, { nameTh: 'หงส์แดง' });
    check('bodyFor (PUT ทั้งก้อน): ส่งค่าเดิมทุกช่อง + ชื่อใหม่ · คง isFree=false และราคา · ไม่มี code/entityIds ถ้าไม่ได้ส่ง', pb.nameTh === 'หงส์แดง' && pb.isFree === false && pb.priceCoins === 30 && pb.isActive === true && pb.sortOrder === 7 && pb.kitColor === '#aa0000' && pb.trimColor === '#ffffff' && pb.skinColor === '#f1c7a5' && pb.hairColor === '#000000' && pb.hairStyle === 'afro' && pb.shirtNo === 8 && pb.subtitle === '' && !('code' in pb) && !('entityIds' in pb), JSON.stringify(pb));
    const fb = HL.bodyFor(Object.assign({}, paidCat, { isFree: true, priceCoins: null }), { isActive: false });
    check('bodyFor หมวดฟรี: ไม่ส่งราคา · ปิดใช้ส่ง isActive=false อย่างเดียวที่เปลี่ยน', fb.isFree === true && !('priceCoins' in fb) && fb.isActive === false && fb.nameTh === 'ลิเวอร์พูล');
    const nb = HL.newBody('thai', 'ไทยลีก', [4, 5]);
    check('newBody: หมวดใหม่ isFree: true เสมอ ไม่มีราคา · ไม่ส่ง entityIds ถ้าโหลดรายชื่อไม่ได้', nb.isFree === true && !('priceCoins' in nb) && nb.entityIds.length === 2 && !('entityIds' in HL.newBody('thai', 'ไทยลีก')));
    const players = new Map([[1, { id: 1, is_active: true }], [2, { id: 2, is_active: false }], [3, { id: 3, is_active: true }]]);
    const cnt = HL.countPlayers(paidCat, players);
    check('นับนักเตะ: เปิดใช้ 2 · ปิดอยู่ 1 · โหลดคลังคำไม่ได้ = นับคนเปิดใช้ไม่ได้ (null ไม่ใช่ 0)', cnt.active === 2 && cnt.off === 1 && cnt.total === 3 && HL.countPlayers(paidCat, null).active === null);
    const vis = (over, active) => HL.visibility(Object.assign({}, paidCat, over), active);
    check('สถานะผู้เล่นเห็น: ปิดอยู่ · ต้องซื้อไม่มีสินค้า · ไม่มีนักเตะเปิดใช้ · ล็อก · เห็น · ยังบอกไม่ได้', vis({ isActive: false }, 3) === 'off' && vis({ itemActive: false }, 3) === 'nosale' && vis({}, 0) === 'empty' && vis({}, 2) === 'locked' && vis({ isFree: true }, 2) === 'open' && vis({ isFree: true }, null) === null && vis({ isActive: false }, null) === 'off');
    const sm = HL.summarize([paidCat, Object.assign({}, paidCat, { isFree: true }), Object.assign({}, paidCat, { isFree: true, isActive: false })], players);
    check('สรุปหัวหน้า: ฟรี/ต้องซื้อ · เห็น (เล่นได้ · ล็อก) — ไม่มีหมวดฟรีที่เห็น ใช้เตือน', sm.total === 3 && sm.free === 2 && sm.paid === 1 && sm.open === 1 && sm.locked === 1 && HL.summarize([paidCat], players).open === 0 && HL.summarize([paidCat], null).known === false);
    check('ตรวจรหัส: ตัวพิมพ์ใหญ่แปลงเป็นเล็ก · ช่องว่าง/ขีด/เกิน 24/ว่าง = ข้อความเดียวกับ server', HL.checkCode(' ThaiLeague ').code === 'thaileague' && HL.checkCode('thaileague').error === '' && HL.checkCode('Man U').error === HL.CODE_MSG && HL.checkCode('a-b').error === HL.CODE_MSG && HL.checkCode('a'.repeat(25)).error === HL.CODE_MSG && HL.checkCode('').error === HL.CODE_MSG && HL.checkCode('a'.repeat(24)).error === '');
    check('ตรวจชื่อ: ตัดช่องว่าง · ว่าง/เกิน 40 = ข้อความเดียวกับ server', HL.checkName('  ไทยลีก ').name === 'ไทยลีก' && HL.checkName('ก'.repeat(40)).error === '' && HL.checkName('ก'.repeat(41)).error === HL.NAME_MSG && HL.checkName('   ').error === HL.NAME_MSG);
    const plist = [{ id: 1, name_th: 'เวย์น รูนีย์', name_en: 'Wayne Rooney' }, { id: 2, name_th: 'รูด ฟาน นิสเตลรอย', name_en: 'Ruud van Nistelrooy' }, { id: 3, name_th: 'พอล สโคลส์', name_en: 'Paul Scholes' }];
    const sr = HL.searchPlayers(plist, 'ROO', new Set([1]), 8);
    check('ค้นนักเตะ: ไทย/อังกฤษ ไม่สนตัวพิมพ์ · ไม่รวมคนที่อยู่ในหมวดแล้ว · คำว่าง = ไม่มีผล · จำกัดจำนวนแต่บอกยอดรวม', sr.total === 1 && sr.items[0].id === 2 && HL.searchPlayers(plist, 'สโคลส์', new Set(), 8).items[0].id === 3 && HL.searchPlayers(plist, '  ', new Set(), 8).total === 0 && HL.searchPlayers(plist, 'l', new Set(), 1).items.length === 1 && HL.searchPlayers(plist, 'l', new Set(), 1).total === 2);
    const E = (kind, message) => ({ kind, message });
    check('ข้อผิดพลาดตอนบันทึก: 409 → ช่องรหัส · 400 รหัส/ชื่อ → ช่องนั้น · 404 → หมวดถูกลบ · 429/500/เครือข่าย → แถบรวม', HL.errorPlace(E('conflict', 'รหัสหมวดนี้ถูกใช้แล้ว')) === 'code' && HL.errorPlace(E('invalid', HL.CODE_MSG)) === 'code' && HL.errorPlace(E('invalid', HL.NAME_MSG)) === 'name' && HL.errorPlace(E('notfound', 'ไม่พบหมวดนี้')) === 'gone' && HL.errorPlace(E('limit', 'x')) === 'banner' && HL.errorPlace(E('server', 'x')) === 'banner' && HL.errorPlace(E('network', 'x')) === 'banner' && HL.errorPlace(E('invalid', 'หมวดที่เสียเหรียญต้องระบุราคา')) === 'banner');

    console.log('[3f] หน้า Heads Up · หมวด — กดปุ่มจริงบน DOM จำลอง (review #105 · #106)');
    // DOM จำลองขนาดเล็กพอให้ dom.js · ui.js · headsup.js ทำงาน (ไม่พึ่งไลบรารีภายนอก) — ตรวจเส้นทางของปุ่ม ไม่ใช่แค่ข้อความในโค้ด
    function fakeDom() {
      class FNode {
        constructor() { this.childNodes = []; this.parentNode = null; this.listeners = {}; }
        get firstChild() { return this.childNodes[0] || null; }
        appendChild(c) { if (c.parentNode) c.parentNode.removeChild(c); c.parentNode = this; this.childNodes.push(c); return c; }
        removeChild(c) { const i = this.childNodes.indexOf(c); if (i >= 0) this.childNodes.splice(i, 1); c.parentNode = null; return c; }
        remove() { if (this.parentNode) this.parentNode.removeChild(this); }
        get textContent() { return this.childNodes.map((c) => c.textContent).join(''); }
        set textContent(v) { this.childNodes = []; if (v !== '') this.appendChild(new FText(String(v))); }
        addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); }
        dispatchEvent(evt) { for (const fn of this.listeners[evt.type] || []) fn(evt); return !evt.defaultPrevented; }
      }
      class FText extends FNode { constructor(d) { super(); this.data = d; } get textContent() { return this.data; } }
      class FEl extends FNode {
        constructor(tag) { super(); this.tagName = tag.toUpperCase(); this.attrs = new Map(); this.dataset = {}; this.hidden = false; this.disabled = false; this.value = ''; this.open = false; }
        setAttribute(n, v) { this.attrs.set(n, String(v)); }
        getAttribute(n) { return this.attrs.has(n) ? this.attrs.get(n) : null; }
        removeAttribute(n) { this.attrs.delete(n); }
        get className() { return this.getAttribute('class') || ''; }
        set className(v) { this.setAttribute('class', v); }
        get id() { return this.getAttribute('id') || ''; }
        set id(v) { this.setAttribute('id', v); }
        focus() {}
        click() { if (!this.disabled) this.dispatchEvent({ type: 'click', preventDefault() {} }); }
        showModal() { this.open = true; }
        close() { if (this.open) { this.open = false; this.dispatchEvent({ type: 'close' }); } }
        all() { const out = []; const walk = (n) => { for (const c of n.childNodes) if (c instanceof FEl) { out.push(c); walk(c); } }; walk(this); return out; }
        querySelectorAll(sel) { const tag = sel.toUpperCase(); return this.all().filter((e) => e.tagName === tag); }
      }
      const body = new FEl('body');
      const document = { body, createElement: (t) => new FEl(t), createTextNode: (d) => new FText(d), getElementById: (id) => body.all().find((e) => e.id === id) || null };
      return { document, Node: FNode, FEl };
    }
    async function mountHeadsup({ cats, players, modes, playersReply }) {
      const D = fakeDom();
      const calls = [];
      let releasePlayers = null;
      const json = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
      const fetchStub = async (url, init) => {
        calls.push({ url, method: init.method, body: init.body ? JSON.parse(init.body) : undefined });
        if (url.startsWith('/api/entities')) {
          if (playersReply === 'fail') return json(500, { error: 'ฐานล่ม' });
          if (playersReply === 'hold') return new Promise((r) => { releasePlayers = () => r(json(200, { entities: players })); });
          return json(200, { entities: players });
        }
        if (url === '/api/headsup/admin/categories' && init.method === 'GET') return json(200, { categories: JSON.parse(JSON.stringify(cats)) });
        return json(init.method === 'POST' ? 201 : 204, init.method === 'POST' ? { id: 99 } : undefined);
      };
      const sandbox = { window: {}, document: D.document, Node: D.Node, sessionStorage: stubStorage(), Intl, fetch: fetchStub, encodeURIComponent, String, JSON, Error, Promise, Object, Number, Math, Set, Map, Array, RegExp, Date, setTimeout, clearTimeout };
      sandbox.window = sandbox;
      vm.createContext(sandbox);
      for (const f of ['dom.js', 'api.js', 'ui.js', 'headsup.js']) vm.runInContext(files.find((x) => x.name === f).text, sandbox, { filename: f });
      sandbox.Admin.api.key.set('k-test');
      sandbox.Admin.summary = { refresh: async () => ({}), modeOff: (k) => Boolean(modes) && modes[k] === false };
      const notice = D.document.createElement('div');
      notice.id = 'notice';
      const root = D.document.createElement('div');
      D.document.body.appendChild(notice);
      D.document.body.appendChild(root);
      sandbox.Admin.pages.headsup.mount(root);
      const flush = async () => { for (let i = 0; i < 20; i += 1) await new Promise((r) => setImmediate(r)); };
      await flush();
      const buttons = () => D.document.body.querySelectorAll('button');
      const btnBy = (label) => buttons().find((b) => b.getAttribute('aria-label') === label || b.textContent === label);
      const openDialogs = () => D.document.body.querySelectorAll('dialog').filter((d) => d.open);
      const writes = () => calls.filter((c) => c.method !== 'GET');
      return { D, root, calls, writes, flush, btnBy, openDialogs, text: () => D.document.body.textContent, release: async () => { releasePlayers(); await flush(); } };
    }
    const huCats = [
      { id: 1, code: 'manu', nameTh: 'แมนยู', subtitle: 'ปีศาจแดง', isFree: true, priceCoins: null, itemActive: false, isActive: true, sortOrder: 1, kitColor: '#c8333b', trimColor: '#f2f2f2', skinColor: '#f1c7a5', hairColor: '#3a2618', hairStyle: 'short', shirtNo: 10, entityIds: [1, 2] },
      { id: 2, code: 'lfc', nameTh: 'ลิเวอร์พูล', subtitle: 'หงส์แดง', isFree: false, priceCoins: 50, itemActive: true, isActive: true, sortOrder: 7, kitColor: '#a8141d', trimColor: '#f6d36b', skinColor: '#c98e66', hairColor: '#1d1d1d', hairStyle: 'afro', shirtNo: 11, entityIds: [1, 2, 3] },
      { id: 3, code: 'thai', nameTh: 'ทีมชาติไทย', subtitle: '', isFree: true, priceCoins: null, itemActive: false, isActive: false, sortOrder: 4, kitColor: '#0033a0', trimColor: '#ffffff', skinColor: '#c98e66', hairColor: '#111111', hairStyle: 'short', shirtNo: 9, entityIds: [3] },
    ];
    const huPlayers = [
      { id: 1, entity_type: 'player', name_th: 'เวย์น รูนีย์', name_en: 'Wayne Rooney', is_active: true },
      { id: 2, entity_type: 'player', name_th: 'พอล สโคลส์', name_en: 'Paul Scholes', is_active: false },
      { id: 3, entity_type: 'player', name_th: 'โมฮาเหม็ด ซาลาห์', name_en: 'Mohamed Salah', is_active: true },
      { id: 4, entity_type: 'player', name_th: 'ลิโอเนล เมสซี่', name_en: 'Lionel Messi', is_active: true },
    ];
    const keep = (sent, cat) => ['nameTh', 'subtitle', 'isFree', 'sortOrder', 'kitColor', 'trimColor', 'skinColor', 'hairColor', 'hairStyle', 'shirtNo'].every((k) => sent[k] === (k === 'subtitle' ? cat.subtitle || '' : cat[k])) && (cat.isFree ? !('priceCoins' in sent) : sent.priceCoins === cat.priceCoins);

    const P1 = await mountHeadsup({ cats: huCats, players: huPlayers });
    check('DOM: หน้าโหลดหมวดและรายชื่อนักเตะ แสดงครบ 3 หมวด · นับคนเปิดใช้ (แมนยู 1 คน · ปิดอยู่ 1)', /แมนยู/.test(P1.text()) && /ลิเวอร์พูล/.test(P1.text()) && /ทีมชาติไทย/.test(P1.text()) && /ปิดอยู่ในคลังคำ 1 คน/.test(P1.text()) && !/โหลดคลังคำไม่ได้/.test(P1.text()));
    P1.btnBy('ปิดใช้หมวด แมนยู').click();
    await P1.flush();
    check('(ง) กด "ปิดใช้" → ขึ้นกล่องยืนยันก่อน ยังไม่ยิง PUT', P1.openDialogs().length === 1 && P1.writes().length === 0 && /ปิดหมวด “แมนยู”\?/.test(P1.openDialogs()[0].textContent));
    P1.btnBy('ปิดหมวด').click();
    await P1.flush();
    const offPut = P1.writes()[0];
    check('(ก) ยืนยันปิดใช้ → PUT /:id ที่ไม่มี entityIds (รายชื่อเดิมไม่ถูกล้าง) · isActive=false · ค่าอื่นเท่าเดิม', P1.writes().length === 1 && offPut.method === 'PUT' && offPut.url === '/api/headsup/admin/categories/1' && !('entityIds' in offPut.body) && offPut.body.isActive === false && keep(offPut.body, huCats[0]) && P1.openDialogs().length === 0, JSON.stringify(offPut));
    P1.btnBy('เปิดใช้หมวด ทีมชาติไทย').click();
    await P1.flush();
    const onPut = P1.writes()[1];
    check('(ก) กด "เปิดใช้" → PUT ทันที ไม่มี entityIds · isActive=true · ค่าอื่นเท่าเดิม', onPut && onPut.url === '/api/headsup/admin/categories/3' && !('entityIds' in onPut.body) && onPut.body.isActive === true && keep(onPut.body, huCats[2]), JSON.stringify(onPut));
    P1.btnBy('ลบหมวด ลิเวอร์พูล').click();
    await P1.flush();
    const delText = P1.openDialogs().length === 1 ? P1.openDialogs()[0].textContent : '';
    check('(ค) กด "ลบ" → ขึ้นกล่องยืนยันก่อน ยังไม่ยิง DELETE · บอกจำนวนรายชื่อ · หมวดต้องซื้อบอกว่าเลิกขาย', P1.writes().length === 2 && /รายชื่อในหมวด \(3 คน\) จะถูกลบ/.test(delText) && /ลบแล้วจะเลิกขาย/.test(delText) && /ตัวนักเตะยังอยู่ในคลังคำ/.test(delText), delText);
    check('(จ) กล่องลบของหมวดที่เปิดอยู่มีปุ่ม "ปิดใช้แทน"', Boolean(P1.btnBy('ปิดใช้แทน')));
    P1.btnBy('ปิดใช้แทน').click();
    await P1.flush();
    const insteadPut = P1.writes()[2];
    check('(จ) "ปิดใช้แทน" → PUT ปิดใช้ (ไม่ใช่ DELETE) ไม่มี entityIds · หมวดที่ต้องซื้อคง isFree=false และราคา', insteadPut && insteadPut.method === 'PUT' && insteadPut.url === '/api/headsup/admin/categories/2' && !('entityIds' in insteadPut.body) && insteadPut.body.isActive === false && keep(insteadPut.body, huCats[1]), JSON.stringify(insteadPut));
    P1.btnBy('ลบหมวด แมนยู').click();
    await P1.flush();
    P1.btnBy('ลบถาวร').click();
    await P1.flush();
    check('(ค) ยืนยัน "ลบถาวร" → DELETE /:id ครั้งเดียว', P1.writes().filter((c) => c.method === 'DELETE').map((c) => c.url).join() === '/api/headsup/admin/categories/1');
    P1.btnBy('แก้ไขหมวด ลิเวอร์พูล').click();
    await P1.flush();
    P1.btnBy('เอา พอล สโคลส์ ออกจากหมวด').click();
    P1.btnBy('บันทึก').click();
    await P1.flush();
    const editPut = P1.writes()[P1.writes().length - 1];
    check('แก้ไขตอนโหลดรายชื่อได้ → PUT ส่งรายชื่อใหม่ (เอาออก 1 คน) · ราคา/หน้าตาเดิม', editPut.method === 'PUT' && JSON.stringify(editPut.body.entityIds) === '[1,3]' && keep(editPut.body, huCats[1]), JSON.stringify(editPut));

    const P2 = await mountHeadsup({ cats: huCats, players: huPlayers, playersReply: 'fail', modes: { headsup: false } });
    check('(ฉ) โหมด Heads Up ปิด (modes.headsup === false) → แถบแจ้งขึ้น', /โหมด Heads Up ปิดอยู่ที่ server/.test(P2.text()));
    check('โหลดคลังคำไม่ได้ → แถบแจ้ง + ช่องนักเตะบอกว่าโหลดไม่ได้', /โหลดรายชื่อนักเตะจากคลังคำไม่สำเร็จ/.test(P2.text()) && /โหลดคลังคำไม่ได้/.test(P2.text()));
    P2.btnBy('แก้ไขหมวด ลิเวอร์พูล').click();
    await P2.flush();
    const nameInput = P2.openDialogs()[0].all().find((e) => e.tagName === 'INPUT' && e.value === 'ลิเวอร์พูล');
    nameInput.value = 'หงส์แดงใหม่';
    P2.btnBy('บันทึก').click();
    await P2.flush();
    const failPut = P2.writes()[0];
    check('(ข) บันทึกตอนโหลดคลังคำไม่ได้ → PUT ไม่มี entityIds (รายชื่อเดิมไม่ถูกล้าง) · ชื่อใหม่ · ราคา/หน้าตาเดิม', failPut && !('entityIds' in failPut.body) && failPut.body.nameTh === 'หงส์แดงใหม่' && keep(Object.assign({}, failPut.body, { nameTh: huCats[1].nameTh }), huCats[1]), JSON.stringify(failPut));

    const P3 = await mountHeadsup({ cats: huCats, players: huPlayers, playersReply: 'hold' });
    check('#106: ระหว่างรอคลังคำ ไม่บอกว่า "โหลดไม่ได้" — บอกว่ากำลังนับ/กำลังตรวจ', !/โหลดคลังคำไม่ได้|ไม่สำเร็จ/.test(P3.text()) && /กำลังนับคนที่เปิดใช้…/.test(P3.text()) && /กำลังตรวจ…/.test(P3.text()));
    await P3.release();
    check('#106: คลังคำโหลดเสร็จ → ตัวเลขจริงแทนข้อความรอ', !/กำลังนับคนที่เปิดใช้…|กำลังตรวจ…/.test(P3.text()) && /ปิดอยู่ในคลังคำ 1 คน/.test(P3.text()));

    console.log('[4] เส้น API แอดมินยังป้องกันด้วย ADMIN_KEY — key ผิด/ไม่มี/Bearer ผู้เล่น → ปฏิเสธ (MA-11)');
    const noKey = await request(port, '/api/reports?limit=1');
    check('ไม่มี x-admin-key → 401', noKey.status === 401, String(noKey.status));
    const wrong = await request(port, '/api/reports?limit=1', { headers: { 'x-admin-key': 'changeme-wrong-key' } });
    check('key ผิด → 401', wrong.status === 401, String(wrong.status));
    const bearer = await request(port, '/api/reports?limit=1', { headers: { authorization: 'Bearer changeme.token.value' } });
    check('Bearer ของผู้เล่นไม่ใช่ทางผ่านเส้นแอดมิน → 401', bearer.status === 401, String(bearer.status));
    const bearerPlusWrong = await request(port, '/api/reports?limit=1', { headers: { authorization: 'Bearer changeme.token.value', 'x-admin-key': 'changeme-wrong-key' } });
    check('Bearer + key ผิด → 401', bearerPlusWrong.status === 401, String(bearerPlusWrong.status));
  } finally {
    env.adminKey = realKey;
    server.close();
  }

  console.log(`\nผ่าน ${passed} · ไม่ผ่าน ${failed}`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((e) => {
  console.error('ล้มระหว่างเทสต์:', e);
  process.exit(1);
});

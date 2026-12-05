// T-2401 (design.md MA-15 · MA-10 · MA-11 · TP-M23 ข้อ 1–4) — หน้าแอดมิน /admin ที่ server เสิร์ฟเป็นไฟล์ static
//
// ไม่ต้องใช้ DB — ยิง request จริงเข้า app ที่ createApp() คืนมา (เคสที่ต้องมีคีย์ใช้ ADMIN_KEY ชั่วคราวที่ตั้งในเทสต์นี้เอง
// ไม่อ่านจาก .env และไม่เรียกเส้นที่แตะฐาน) · ข้อ 5–7 ของ TP-M23 เป็นงาน T-2402…T-2404 ข้อ 8 เป็นด่านของคน
process.env.RELEASE_MODE = process.env.RELEASE_MODE || 'full'; // ชุดนี้ทดสอบเส้นทางเต็ม (design.md RM-12) — ต้องตั้งก่อน require โค้ด server
const fs = require('fs');
const http = require('http');
const path = require('path');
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

    console.log('[3] การเก็บคีย์ในเบราว์เซอร์ (TP-M23 ข้อ 3 — ตรวจจากซอร์ส)');
    const adminJs = files.find((f) => f.name === 'admin.js').text;
    const code = adminJs.split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n'); // ตัดบรรทัดคอมเมนต์ ตรวจเฉพาะโค้ด
    check('ใช้ sessionStorage', /sessionStorage\.setItem\(/.test(code) && /sessionStorage\.getItem\(/.test(code));
    check('ไม่ใช้ localStorage / cookie / indexedDB', !/localStorage|document\.cookie|indexedDB/.test(code));
    check('ไม่เอาคีย์ใส่ URL (ไม่แตะ location/history ไม่ต่อคีย์ใน query)', !/location\.|history\.|[?&]key=|searchParams/.test(code));
    check('ไม่ log (ไม่มี console.*)', !/console\./.test(code));
    check('ไม่ใช้ innerHTML / outerHTML / insertAdjacentHTML / document.write / eval / new Function — security #16', !/innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/.test(code));
    check('ส่งคีย์เป็นเฮดเดอร์ x-admin-key (ไม่ใช่ Bearer ผู้เล่น)', /'x-admin-key'/.test(code) && !/Authorization|Bearer/i.test(code));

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

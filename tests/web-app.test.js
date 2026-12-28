// แอปรุ่นเว็บที่ server เสิร์ฟ (server/src/web/webApp.js · ผู้ใช้สั่ง 2026-12-27) — ปิดเป็นค่าตั้งต้น ·
// เปิดแล้วต้องไม่บัง/ไม่ผ่อน /api · /admin · header เดิม · CSP ของหน้าเว็บ script มาจาก origin เดียวกันเท่านั้น
//
// ไม่ต้องใช้ DB — ใช้โฟลเดอร์ export จำลองในโฟลเดอร์ชั่วคราว
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const createApp = require('../server/src/app');
const { env } = require('../server/src/config/env');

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

function request(port, p, { method = 'GET', headers = { accept: 'text/html,*/*' } } = {}) {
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

const csp = (r) => {
  const out = {};
  for (const part of String(r.headers['content-security-policy'] || '').split(';')) {
    const [name, ...sources] = part.trim().split(/\s+/);
    if (name) out[name] = sources.join(' ');
  }
  return out;
};

async function withApp({ webAppDir, webGoogleSignIn = false }, run) {
  const saved = { webAppDir: env.webAppDir, webGoogleSignIn: env.webGoogleSignIn };
  Object.assign(env, { webAppDir, webGoogleSignIn });
  const server = http.createServer(createApp());
  Object.assign(env, saved);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    await run((p, o) => request(server.address().port, p, o));
  } finally {
    await new Promise((r) => server.close(r));
  }
}

(async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fbs-web-'));
  const dir = path.join(root, 'dist');
  fs.mkdirSync(path.join(dir, '_expo', 'static', 'js'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), '<!doctype html><title>FUTDiva</title>');
  fs.writeFileSync(path.join(dir, '_expo', 'static', 'js', 'entry-abc.js'), 'console.log(1)');
  fs.writeFileSync(path.join(dir, 'favicon.ico'), 'icon');
  fs.writeFileSync(path.join(dir, '.env'), 'SECRET=1');
  fs.writeFileSync(path.join(root, 'outside.txt'), 'OUTSIDE');

  try {
    console.log('[1] ไม่ตั้ง WEB_APP_DIR / โฟลเดอร์ไม่มี index.html = เหมือนเดิม');
    for (const [label, webAppDir] of [['ไม่ตั้ง', ''], ['ไม่มี index.html', root]]) {
      await withApp({ webAppDir }, async (get) => {
        const home = await get('/');
        check(`${label}: GET / = 404 JSON`, home.status === 404 && /error/.test(home.body), `${home.status} ${home.body}`);
        check(`${label}: ไม่มี /web-config.json`, (await get('/web-config.json')).status === 404);
      });
    }

    console.log('[2] เปิดแล้ว: หน้า · path ของจอ · ไฟล์ · cache');
    await withApp({ webAppDir: dir }, async (get) => {
      const home = await get('/');
      check('GET / ได้ index.html', home.status === 200 && home.body.includes('FUTDiva'), `${home.status}`);
      check('index.html ไม่ cache ค้าง', home.headers['cache-control'] === 'no-cache', home.headers['cache-control']);
      const deep = await get('/lobby');
      check('GET /lobby (รีเฟรชกลางห้อง) ได้ index.html', deep.status === 200 && deep.body.includes('FUTDiva'));
      const js = await get('/_expo/static/js/entry-abc.js');
      check('สคริปต์ชื่อมี hash cache ยาว', js.status === 200 && /immutable/.test(js.headers['cache-control']), js.headers['cache-control']);
      const icon = await get('/favicon.ico');
      check('ไฟล์อื่นต้องถามใหม่', icon.status === 200 && icon.headers['cache-control'] === 'no-cache');
      check('ไฟล์ที่ไม่มี = 404 ไม่ใช่ index.html', (await get('/nope.js')).status === 404);
      check('คำขอที่ไม่รับ html = 404', (await get('/lobby', { headers: { accept: 'application/json' } })).status === 404);
      check('POST / = 404', (await get('/', { method: 'POST' })).status === 404);
      check('ไฟล์จุดไม่ถูกเสิร์ฟ', !(await get('/.env')).body.includes('SECRET'));
      check('ออกนอกโฟลเดอร์ไม่ได้', !(await get('/%2e%2e/outside.txt')).body.includes('OUTSIDE'));
      const config = await get('/web-config.json');
      check('/web-config.json บอกว่าปุ่ม Google ปิด', config.status === 200 && JSON.parse(config.body).googleSignIn === false, config.body);

      console.log('[3] header');
      const c = csp(home);
      check("script-src 'self' เท่านั้น", c['script-src'] === "'self'", c['script-src']);
      check("default-src 'none' · frame-ancestors 'none'", c['default-src'] === "'none'" && c['frame-ancestors'] === "'none'");
      check('ไม่มีโดเมนภายนอกใน CSP ของหน้าเว็บ', !/https?:/.test(home.headers['content-security-policy']));
      check('ไม่เปิด CORS · ไม่ตั้ง cookie', !home.headers['access-control-allow-origin'] && !home.headers['set-cookie']);

      console.log('[4] /api และ /admin ไม่ถูกบังและ header ไม่เปลี่ยน');
      for (const p of ['/api/nope', '/API/nope', '/socket.io-nothing/x.y']) {
        const r = await get(p);
        check(`${p} = 404 JSON ของ API`, r.status === 404 && /error/.test(r.body), `${r.status} ${r.body.slice(0, 60)}`);
        check(`${p} ใช้ CSP ทั่วไปเดิม`, csp(r)['default-src'] === "'self'", csp(r)['default-src']);
      }
      const bare = await get('/api');
      check('/api ไม่ได้ index.html', !bare.body.includes('FUTDiva'));
      const admin = await get('/admin');
      check('/admin ยังเป็นหน้าแอดมินพร้อม CSP ของมันเอง', admin.status === 200 && !admin.body.includes('<title>FUTDiva</title>') && csp(admin)['style-src'] === "'self'", csp(admin)['style-src']);
    });

    console.log('[5] WEB_GOOGLE_SIGNIN=true ผ่อนเฉพาะหน้าเว็บ');
    await withApp({ webAppDir: dir, webGoogleSignIn: true }, async (get) => {
      const home = await get('/');
      const c = csp(home);
      check('script-src เพิ่มเฉพาะ gsi/client', c['script-src'] === "'self' https://accounts.google.com/gsi/client", c['script-src']);
      check('frame-src เฉพาะ gsi', c['frame-src'] === 'https://accounts.google.com/gsi/', c['frame-src']);
      check('COOP ยอม popup', home.headers['cross-origin-opener-policy'] === 'same-origin-allow-popups');
      check('/web-config.json = true', JSON.parse((await get('/web-config.json')).body).googleSignIn === true);
      const api = await get('/api/nope');
      check('CSP ของ /api ไม่มี Google', !/google/.test(api.headers['content-security-policy']) && api.headers['cross-origin-opener-policy'] === 'same-origin');
    });
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }

  console.log(`\nผ่าน ${passed} · ไม่ผ่าน ${failed}`);
  process.exit(failed ? 1 : 0);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});

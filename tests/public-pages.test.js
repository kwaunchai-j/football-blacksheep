// หน้าเว็บสาธารณะ /privacy · /account/delete (design.md WD-1…WD-3 · PP-1) — ไม่ใช้ DB
//   [1] ยังไม่ตั้งชื่อผู้พัฒนา/อีเมล = 503 · ตั้งแล้วเปิดได้โดยไม่ต้องมี token · ป้ายร่าง · escape
//   [2] CSP ผ่อนเฉพาะหน้าขอลบและเฉพาะวิธีที่ตั้งค่า · หน้าอื่นไม่เปลี่ยน · แอปรุ่นเว็บไม่กลืน path
//   [3] สคริปต์ของหน้าขอลบ (DOM จำลอง) — ต้องติ๊กยืนยัน · ส่งคำขอ Google/Apple ถูกรูป
process.env.JWT_SECRET = 'changeme'.repeat(5); // test-only placeholder (>=32 chars)
process.env.DATABASE_URL = 'postgresql://nobody:changeme@127.0.0.1:1/none';

const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const vm = require('vm');
const { webcrypto, createHash } = require('crypto');

const ROOT = path.join(__dirname, '..');
const { env } = require(ROOT + '/server/src/config/env');
const logger = require(ROOT + '/server/src/shared/logger');
const createApp = require(ROOT + '/server/src/app');

let pass = 0;
let fail = 0;
let finished = false;
process.on('exit', (code) => {
  if (!finished && code === 0) { console.log('✗ ชุดทดสอบจบก่อนครบ'); process.exitCode = 1; }
});
const check = (name, ok, extra = '') => {
  if (ok) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' :: ' + extra : '')); }
};
const section = (t) => console.log(`\n[${t}]`);
const warnings = [];
logger.warn = (...args) => warnings.push(args.join(' '));

function get(port, url) {
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path: url }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { body += c; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
    }).on('error', reject);
  });
}
const csp = (res) => Object.fromEntries(String(res.headers['content-security-policy'] || '').split(';').map((d) => d.trim().split(/\s+/)).filter((d) => d[0]).map(([k, ...v]) => [k, v]));
const external = (policy) => Object.values(policy).flat().filter((v) => /^https?:/.test(v));

async function listen() {
  const server = http.createServer(createApp());
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { server, port: server.address().port };
}

// ค่าที่ SDK ปลอมส่งกลับ (ไม่ใช่ของจริง)
const APPLE_ID_FIXTURE = 'changeme';
const GOOGLE_ID_FIXTURE = 'changeme';

// DOM จำลองเท่าที่ delete-account.js ใช้
function runScript({ google, apple }) {
  const element = () => {
    const handlers = {};
    return { textContent: '', hidden: false, checked: false, disabled: false, addEventListener: (e, h) => { handlers[e] = h; }, fire: (e) => handlers[e]?.(), handlers };
  };
  const elements = { confirm: element(), login: element(), status: element() };
  elements.login.hidden = true;
  if (google) elements['google-button'] = element();
  if (apple) elements['apple-button'] = element();
  if (apple) elements['apple-button'].disabled = true;
  const requests = [];
  const sdk = { google: null, apple: null };
  const window = {
    ...(google ? { google: { accounts: { id: { initialize: (o) => { sdk.google = o; }, renderButton: () => {} } } } } : {}),
    ...(apple ? { AppleID: { auth: { init: (o) => { sdk.apple = o; }, signIn: async () => ({ authorization: { id_token: APPLE_ID_FIXTURE, code: 'changeme' } }) } } } : {}),
  };
  let nonces = 0;
  const fetch = async (url, options) => {
    requests.push({ url, body: JSON.parse(options.body) });
    if (url === '/api/auth/apple/nonce') { nonces += 1; return { ok: true, json: async () => ({ nonce: `nonce-${nonces}`, expiresInSeconds: 600 }) }; }
    return { ok: true, json: async () => ({ message: 'ได้รับคำขอแล้ว' }) };
  };
  const document = { body: { dataset: { googleClientId: 'g-client', appleServicesId: 'com.example.web', appleRedirectUri: 'https://example.test/account/delete' } }, getElementById: (id) => elements[id] || null };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'server', 'pages', 'delete-account.js'), 'utf8'),
    { window, document, fetch, crypto: webcrypto, TextEncoder, setInterval: () => 0, Uint8Array, Array, Object, JSON, Error });
  return { elements, requests, sdk };
}
const tick = () => new Promise((r) => setTimeout(r, 30));

async function main() {
  console.log('หน้าเว็บสาธารณะ');
  env.privacy.developerName = '';
  env.privacy.contactEmail = '';
  env.deletionWeb.googleWebClientId = '';
  env.deletionWeb.appleServicesId = '';
  env.webAppDir = '';
  let { server, port } = await listen();
  try {
    // ── 1 ──
    section('1. ค่าตั้ง · เนื้อหา');
    for (const url of ['/privacy', '/account/delete']) {
      const res = await get(port, url);
      check(`${url} ยังไม่ตั้งค่า → 503 "ยังไม่พร้อม"`, res.status === 503 && res.body.includes('ยังไม่พร้อม') && external(csp(res)).length === 0, `${res.status}`);
    }
    env.privacy.developerName = 'ทีม <script>x</script>';
    check('ตั้งครึ่งเดียว → ยัง 503', (await get(port, '/privacy')).status === 503);
    check('มี warn บอกชื่อตัวแปรที่ขาด', warnings.some((w) => w.includes('PRIVACY_CONTACT_EMAIL')));
    check('ยิงหลายครั้ง warn ครั้งเดียวต่อการบูต', warnings.filter((w) => w.includes('ยัง') && w.includes('503')).length === 1, String(warnings.length));
    env.privacy.contactEmail = 'contact@example.test';
    const privacy = await get(port, '/privacy');
    check('/privacy → 200 ภาษาไทย ไม่ต้องมี token · ป้ายร่างรอรับรอง', privacy.status === 200 && /text\/html/.test(privacy.headers['content-type']) && privacy.body.includes('lang="th"') && privacy.body.includes('ร่าง — รอผู้ใช้รับรอง'));
    check('ชื่อผู้พัฒนาถูก escape · มีอีเมลติดต่อ', !privacy.body.includes('<script>x') && privacy.body.includes('&lt;script&gt;x') && privacy.body.includes('contact@example.test'));
    check('/privacy ไม่มี script · ไม่มี style ฝังในหน้า · ไม่มีคุกกี้', !/<script|<style|style=/.test(privacy.body) && !privacy.headers['set-cookie']);

    // ข้อความต้องตรงกับที่ระบบทำจริง (#153)
    const { DELAY_NOTE, CHANGE_MIND_NOTE } = require(ROOT + '/server/src/pages/privacyContent');
    const deletion = await get(port, '/account/delete');
    for (const [url, res] of [['/privacy', privacy], ['/account/delete', deletion]]) {
      check(`${url} บอกว่าตามกำหนดอาจช้าได้ · บอกวิธีเปลี่ยนใจ · ไม่สัญญา "ไม่เกิน 90 วัน"`, res.body.includes(DELAY_NOTE) && res.body.includes(CHANGE_MIND_NOTE) && res.body.includes('เมื่อพ้น 90 วัน') && !res.body.includes('ไม่เกิน 90 วัน'));
    }
    check('บอกข้อยกเว้นบัญชีที่ถูกปิด (ยกเลิกเองไม่ได้) ทั้งสองหน้า', privacy.body.includes('ยกเว้นบัญชีที่ถูกปิดใช้งาน') && [privacy, deletion].every((r) => r.body.includes('บัญชีที่ถูกปิดใช้งานยกเลิกเองด้วยวิธีนี้ไม่ได้')));
    check('/privacy บอกข้อมูลที่เก็บในเครื่อง/เบราว์เซอร์', ['ข้อมูลที่เก็บในเครื่องหรือเบราว์เซอร์ของคุณ', 'token', 'รหัสประจำเครื่องของ guest', 'อายุ 13 ปีขึ้นไป', 'ล้างข้อมูลเบราว์เซอร์'].every((t) => privacy.body.includes(t)));
    const savedDays = process.env.REPORT_CONTEXT_RETENTION_DAYS;
    process.env.REPORT_CONTEXT_RETENTION_DAYS = '30';
    const thirty = [await get(port, '/privacy'), await get(port, '/account/delete')];
    process.env.REPORT_CONTEXT_RETENTION_DAYS = 'abc';
    const broken = await get(port, '/privacy');
    if (savedDays === undefined) delete process.env.REPORT_CONTEXT_RETENTION_DAYS;
    else process.env.REPORT_CONTEXT_RETENTION_DAYS = savedDays;
    check('จำนวนวันในหน้าตรงกับ REPORT_CONTEXT_RETENTION_DAYS ที่ตัวกวาดใช้', thirty.every((r) => r.body.includes('เมื่อพ้น 30 วัน') && !r.body.includes('พ้น 90 วัน')));
    check('ค่าผิดรูป (ตัวกวาดไม่ล้าง) → หน้าบอกว่ายังเก็บอยู่ ไม่อ้างจำนวนวัน', broken.status === 200 && broken.body.includes('ข้อความในรายงานยังเก็บอยู่') && !broken.body.includes('เมื่อพ้น'));

    const bare = await get(port, '/account/delete');
    check('ยังไม่ตั้ง Google/Apple → 200 บอกว่าส่งผ่านหน้านี้ไม่ได้ · ไม่โหลด script · CSP ไม่เปิดโดเมนนอก', bare.status === 200 && bare.body.includes('ยังส่งคำขอผ่านหน้านี้ไม่ได้') && !bare.body.includes('<script') && external(csp(bare)).length === 0);
    check('หน้าบอกระยะเวลา สิ่งที่ลบ/เก็บ และข้อจำกัดของ guest', ['30 วัน', 'รายงานผู้เล่น', '90 วัน', 'guest', 'ไม่ลบ guest ให้อัตโนมัติ'].every((t) => bare.body.includes(t)));
    check('ไม่มีช่องกรอกข้อความ (WD-3)', !/<textarea|<input(?![^>]*type="checkbox")/.test(bare.body));

    // ── 2 ──
    section('2. CSP เฉพาะหน้า');
    const adminBefore = await get(port, '/admin/');
    const otherBefore = await get(port, '/no-such-page');
    env.deletionWeb.googleWebClientId = 'g-client.apps.example.test';
    const g = await get(port, '/account/delete');
    const gp = csp(g);
    check('ตั้ง Google → เปิดเฉพาะโดเมน Google · ไม่มี Apple', external(gp).length > 0 && external(gp).every((v) => v.startsWith('https://accounts.google.com/gsi/')) && g.body.includes('https://accounts.google.com/gsi/client') && !g.body.includes('apple-button'), external(gp).join(' '));
    check("ไม่มี 'unsafe-inline' / 'unsafe-eval' · frame-ancestors none", !/unsafe/.test(g.headers['content-security-policy']) && gp['frame-ancestors'][0] === "'none'");
    check('หน้าต่างล็อกอินใช้ได้: COOP same-origin-allow-popups', g.headers['cross-origin-opener-policy'] === 'same-origin-allow-popups');
    check('เปิดแค่ Google → ไม่มีข้อความเรื่องการผูก Apple', !g.body.includes('การผูกบัญชีกับ Apple'));
    env.deletionWeb.appleServicesId = 'com.example.changeme.web';
    env.deletionWeb.appleRedirectUri = 'https://example.test/account/delete';
    const a = await get(port, '/account/delete');
    check('ตั้ง Apple เพิ่ม → เปิดโดเมน Apple · มีปุ่มและค่าใน data-*', external(csp(a)).some((v) => v.includes('appleid.cdn-apple.com')) && a.body.includes('id="apple-button"') && a.body.includes('data-apple-services-id="com.example.changeme.web"'));
    const p2 = await get(port, '/privacy');
    const notice = a.body.indexOf('การผูกบัญชีกับ Apple จะถูกตัดทันทีที่ส่งคำขอ');
    check('เปิด Apple → บอกก่อนช่องยืนยันและปุ่มว่าการผูก Apple ถูกตัดทันทีที่ส่งคำขอ (WD-2)', notice > 0 && notice < a.body.indexOf('id="confirm"') && notice < a.body.indexOf('id="apple-button"') && a.body.includes('แม้คำขอถูกปฏิเสธ'), String(notice));
    check('/privacy ยังไม่เปิดโดเมนนอก แม้ตั้งการล็อกอินแล้ว', external(csp(p2)).length === 0 && p2.headers['cross-origin-opener-policy'] === 'same-origin');
    const adminAfter = await get(port, '/admin/');
    const otherAfter = await get(port, '/no-such-page');
    check('หน้า /admin และเส้นอื่น header CSP/COOP เหมือนเดิมทุกตัวอักษร', ['content-security-policy', 'cross-origin-opener-policy', 'referrer-policy'].every((h) => adminAfter.headers[h] === adminBefore.headers[h] && otherAfter.headers[h] === otherBefore.headers[h]) && !/google|apple/.test(otherAfter.headers['content-security-policy']));
    const style = await get(port, '/account/pages.css');
    const script = await get(port, '/account/delete.js');
    check('ไฟล์ css/js ของหน้าตอบชนิดถูก', /text\/css/.test(style.headers['content-type']) && /javascript/.test(script.headers['content-type']) && script.body.includes('/api/account/deletion/web'));

    // แอปรุ่นเว็บเปิดอยู่
    server.close();
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fbs-pages-'));
    fs.writeFileSync(path.join(dir, 'index.html'), '<!DOCTYPE html><title>app-shell</title>');
    env.webAppDir = dir;
    ({ server, port } = await listen());
    const root = await get(port, '/');
    const viaApp = await get(port, '/privacy');
    const del = await get(port, '/account/delete');
    const reserved = await get(port, '/account/no-such');
    check('เปิดแอปรุ่นเว็บแล้ว /privacy และ /account/delete ยังเป็นหน้าของมันเอง', root.body.includes('app-shell') && viaApp.status === 200 && viaApp.body.includes('นโยบาย') && del.body.includes('ขอลบบัญชี'));
    check('path ใต้ /account และ /privacy ที่ไม่มี → 404 ไม่ใช่หน้าแอป', reserved.status === 404 && !reserved.body.includes('app-shell') && (await get(port, '/privacy/x')).status === 404);
    fs.rmSync(dir, { recursive: true, force: true });
    env.webAppDir = '';

    // ── 3 ──
    section('3. สคริปต์หน้าขอลบ');
    const gRun = runScript({ google: true });
    check('ยังไม่ติ๊กยืนยัน → ปุ่มล็อกอินซ่อน ยังไม่โหลดปุ่ม Google', gRun.elements.login.hidden === true && gRun.sdk.google === null);
    gRun.elements.confirm.checked = true;
    gRun.elements.confirm.fire('change');
    gRun.sdk.google.callback({ credential: GOOGLE_ID_FIXTURE });
    await tick();
    check('ติ๊กแล้วล็อกอิน Google → ส่ง { provider, idToken, confirm: true } และแสดงข้อความจาก server', JSON.stringify(gRun.requests) === JSON.stringify([{ url: '/api/account/deletion/web', body: { confirm: true, provider: 'google', idToken: GOOGLE_ID_FIXTURE } }]) && gRun.elements.status.textContent === 'ได้รับคำขอแล้ว' && gRun.elements.login.hidden === true, JSON.stringify(gRun.requests));

    const aRun = runScript({ apple: true });
    await tick();
    check('Apple: เตรียม nonce จาก server ไว้ก่อนกด · ส่ง sha256 ให้ Apple · ปุ่มกดได้', aRun.sdk.apple?.nonce === createHash('sha256').update('nonce-1').digest('hex') && aRun.sdk.apple.usePopup === true && aRun.elements['apple-button'].disabled === false, JSON.stringify(aRun.sdk.apple));
    aRun.elements.confirm.checked = true;
    aRun.elements.confirm.fire('change');
    aRun.elements['apple-button'].fire('click');
    await tick();
    const sent = aRun.requests.find((r) => r.url === '/api/account/deletion/web');
    check('Apple → ส่ง identityToken + authorizationCode + rawNonce ดิบ แล้วขอ nonce ใหม่', sent?.body.identityToken === APPLE_ID_FIXTURE && sent.body.authorizationCode === 'changeme' && sent.body.rawNonce === 'nonce-1' && aRun.requests.filter((r) => r.url === '/api/auth/apple/nonce').length === 2, JSON.stringify(aRun.requests));
  } finally {
    server.close();
  }
}

main()
  .catch((err) => { fail++; console.log('  FAIL error ที่ไม่คาด :: ' + err.stack); })
  .finally(() => {
    finished = true;
    console.log(`\nผ่าน ${pass} · ไม่ผ่าน ${fail}`);
    process.exit(fail === 0 ? 0 : 1);
  });

// หน้าแอดมิน "Heads Up · หมวด" (T-2407 · TP-RM19 ข้อ 13a 13b) กับฐานจริง — ใช้ตัวสร้าง body จริงของ server/admin/headsup.js
//
// รันทั้ง beta และ full (tests/run.js · modes): เส้นแอดมินของ Heads Up เปิดทั้งสองโหมด และข้อ 13b ต้องเห็นผลใน beta
// (แยกออกจาก headsup.test.js ซึ่งตั้งใจรันเฉพาะ full เพราะมีการซื้อด้วยเหรียญ — review #105 (ช))
// สร้างนักเตะ/หมวดของตัวเองด้วยรหัสสุ่ม แล้วลบทิ้งตอนจบ จึงรันบนฐานที่มีข้อมูลจริงได้
process.env.RELEASE_MODE = process.env.RELEASE_MODE || 'full'; // ต้องตั้งก่อน require โค้ด server
const http = require('http');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');
const createApp = require(ROOT + '/server/src/app');
const { env } = require(ROOT + '/server/src/config/env');
const { query, closePool } = require(ROOT + '/server/src/db/pool');
const authService = require(ROOT + '/server/src/auth/authService');
const { signAuthToken } = require(ROOT + '/server/src/auth/tokens');

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => {
  if (ok) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' :: ' + extra : '')); }
};
const rid = Math.random().toString(36).slice(2, 8);
const createdUserIds = [];
const createdEntityIds = [];
const createdCodes = [];

async function api(port, method, p, body, token, headers = {}) {
  const res = await fetch(`http://127.0.0.1:${port}${p}`, {
    method, headers: { 'content-type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}

async function cleanup() {
  for (const code of createdCodes) {
    await query('delete from user_items where item_code = $1', [`headsup_cat_${code}`]);
    await query('delete from headsup_categories where code = $1', [code]);
    await query('delete from item_catalog where code = $1', [`headsup_cat_${code}`]);
  }
  await query('delete from entities where id = any($1::int[])', [createdEntityIds]);
  await query('delete from users where id = any($1::bigint[])', [createdUserIds]);
}

(async () => {
  const server = http.createServer(createApp());
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const admin = { 'x-admin-key': env.adminKey };
  const call = (method, p, body, token, headers) => api(port, method, p, body, token, headers);
  console.log(`โหมด ${process.env.RELEASE_MODE}`);
  try {
    if (!env.adminKey) throw new Error('ต้องตั้ง ADMIN_KEY ใน .env เพื่อทดสอบหน้าแอดมิน');
    for (let i = 1; i <= 3; i++) {
      const r = await query(
        "insert into entities (entity_type, name_en, name_th, category) values ('player', $1, $2, 'qa') returning id",
        [`QA HuAdmin ${rid} ${i}`, `คิวเอแอดมิน ${rid} ${i}`]
      );
      createdEntityIds.push(r.rows[0].id);
    }
    // ผู้เล่นที่ยังไม่ซื้ออะไร — ดูว่าผู้เล่นเห็นอะไรหลังแอดมินแก้
    const V = await authService.loginWithGoogle({ googleId: `qa-hua-v-${rid}`, email: `qa-hua-v-${rid}@example.test`, displayName: 'QA hua v' });
    createdUserIds.push(V.id);
    const tokenV = signAuthToken(V);

    // โหลดตรรกะของหน้าแอดมินใน vm (ส่วนที่ไม่แตะ DOM) แล้วยิงเส้นจริงด้วย body ที่หน้านั้นสร้าง
    const sandbox = { window: {} };
    sandbox.window = sandbox;
    sandbox.Admin = { dom: { h() {}, replace() {} }, ui: {} };
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'server/admin/headsup.js'), 'utf8'), sandbox, { filename: 'headsup.js' });
    const HL = sandbox.Admin.headsupLogic;
    const lookCode = `qal${rid}`;
    const newCode = `qan${rid}`;
    createdCodes.push(lookCode, newCode);
    const look = { kitColor: '#112233', trimColor: '#445566', skinColor: '#778899', hairColor: '#aabbcc', hairStyle: 'afro', shirtNo: 7, sortOrder: 5, subtitle: 'คำอธิบาย QA' };
    const mkLook = await call('POST', '/api/headsup/admin/categories', { code: lookCode, nameTh: 'หมวดหน้าตา QA', isFree: false, priceCoins: 70, entityIds: createdEntityIds, ...look }, undefined, admin);
    check('สร้างหมวดต้องซื้อที่หน้าตาไม่ใช่ค่าตั้งต้น (ผ่าน API) ได้', mkLook.status === 201, JSON.stringify(mkLook.body));
    const adminCat = async (code) => (await call('GET', '/api/headsup/admin/categories', undefined, undefined, admin)).body.categories.find((c) => c.code === code);
    const lookBefore = await adminCat(lookCode);
    check('รายการแอดมินบอก itemActive (สินค้าเปิดขาย) ของหมวดต้องซื้อ', lookBefore && lookBefore.itemActive === true && lookBefore.priceCoins === 70, JSON.stringify(lookBefore));
    const editBody = HL.bodyFor(lookBefore, { nameTh: 'ชื่อใหม่ QA', entityIds: createdEntityIds.slice(0, 2) });
    check('body แก้ไขไม่มี code และไม่มีช่องที่หน้านี้ไม่ได้แก้ถูกตั้งค่าใหม่', !('code' in editBody) && editBody.isFree === false && editBody.priceCoins === 70);
    const putLook = await call('PUT', `/api/headsup/admin/categories/${lookBefore.id}`, editBody, undefined, admin);
    const lookAfter = await adminCat(lookCode);
    const sameLook = Object.keys(look).every((k) => lookAfter[k] === look[k]);
    check('13a: แก้ชื่อ+รายชื่อแล้ว สีเสื้อ · ขอบเสื้อ · ผิว · ผม · ทรงผม · เลขเสื้อ · ลำดับ · คำอธิบาย ไม่เปลี่ยน', putLook.status === 204 && sameLook && lookAfter.nameTh === 'ชื่อใหม่ QA' && lookAfter.entityIds.length === 2, JSON.stringify({ status: putLook.status, lookAfter }));
    const dbLook = (await query('select c.is_free, i.price_coins, i.is_active, i.guest_allowed from headsup_categories c join item_catalog i on i.code = $2 where c.code = $1', [lookCode, `headsup_cat_${lookCode}`])).rows[0];
    check('13b: หมวดที่ต้องซื้อเดิม is_free ยังเป็น false · ราคาเดิม 70 · สินค้ายังเปิดขาย (ตรวจจากฐาน)', dbLook && dbLook.is_free === false && dbLook.price_coins === 70 && dbLook.is_active === true && dbLook.guest_allowed === true, JSON.stringify(dbLook));
    const offBody = HL.bodyFor(lookAfter, { isActive: false });
    const offLook = await call('PUT', `/api/headsup/admin/categories/${lookAfter.id}`, offBody, undefined, admin);
    const lookOff = await adminCat(lookCode);
    check('ปิดใช้จากหน้านี้ (ไม่ส่ง entityIds) → รายชื่อเดิมอยู่ครบ · หน้าตา/ราคาไม่เปลี่ยน', offLook.status === 204 && !('entityIds' in offBody) && lookOff.isActive === false && lookOff.entityIds.length === 2 && Object.keys(look).every((k) => lookOff[k] === look[k]) && lookOff.priceCoins === 70 && lookOff.isFree === false);
    const onLook = await call('PUT', `/api/headsup/admin/categories/${lookAfter.id}`, HL.bodyFor(lookOff, { isActive: true }), undefined, admin);
    check('เปิดใช้กลับได้', onLook.status === 204 && (await adminCat(lookCode)).isActive === true);

    const htmlName = 'ทดสอบ <b>ไทย</b>';
    const newB = HL.newBody(newCode, htmlName, createdEntityIds.slice(0, 1));
    check('13b: body หมวดใหม่ส่ง isFree: true และไม่ส่งราคา', newB.isFree === true && !('priceCoins' in newB) && newB.code === newCode);
    const mkNew = await call('POST', '/api/headsup/admin/categories', newB, undefined, admin);
    const huCreated = await adminCat(newCode);
    const defaults = { kitColor: '#c8333b', trimColor: '#f2f2f2', skinColor: '#f1c7a5', hairColor: '#3a2618', hairStyle: 'short', shirtNo: 10, sortOrder: 0 };
    check('หมวดใหม่จากหน้านี้: ฟรี · เปิดใช้ · หน้าตาเป็นค่าตั้งต้น · ชื่อมีอักขระ HTML เก็บตามที่พิมพ์', mkNew.status === 201 && huCreated.isFree === true && huCreated.isActive === true && huCreated.itemActive === false && huCreated.nameTh === htmlName && Object.keys(defaults).every((k) => huCreated[k] === defaults[k]), JSON.stringify(huCreated));
    const seenNew = await call('GET', '/api/headsup/categories', undefined, tokenV);
    check('ผู้เล่นเห็นหมวดใหม่ทันที (ไม่ต้องรีสตาร์ต) และเห็นหมวดต้องซื้อที่แก้ชื่อแล้วเป็นหมวดล็อก', seenNew.body.categories.some((c) => c.code === newCode && c.owned === true) && seenNew.body.categories.some((c) => c.code === lookCode && c.nameTh === 'ชื่อใหม่ QA' && c.owned === false), JSON.stringify(seenNew.body.categories.map((c) => [c.code, c.owned])));
    const deckNew = await call('POST', '/api/headsup/deck', { seconds: 30, categories: [newCode] }, tokenV);
    check('13b: ผู้เล่นที่ยังไม่ซื้ออะไรขอชุดจากหมวดใหม่ได้ (หมวดฟรี)', deckNew.status === 200 && deckNew.body.players.length === 1, JSON.stringify(deckNew.body));
    const deckLook = await call('POST', '/api/headsup/deck', { seconds: 30, categories: [lookCode] }, tokenV);
    check('หมวดต้องซื้อที่แก้ผ่านหน้านี้ยังล็อก (403) สำหรับคนที่ยังไม่ซื้อ', deckLook.status === 403, `${deckLook.status}`);
  } catch (err) {
    fail++;
    console.log('  FAIL ข้อยกเว้นระหว่างรัน :: ' + err.stack);
  } finally {
    await cleanup().catch((e) => console.log('  (cleanup ล้มเหลว: ' + e.message + ')'));
    await new Promise((r) => server.close(r));
    await closePool();
  }
  console.log(`\nผล: ผ่าน ${pass} · ไม่ผ่าน ${fail}`);
  process.exit(fail ? 1 : 0);
})();

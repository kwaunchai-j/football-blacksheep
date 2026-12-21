// เกม "ทายนักเตะบนหัว" (2026-11-24) — หมวดนักเตะ · ปลดล็อคด้วยเหรียญ · สิทธิ์ตอนแจกชุด · แอดมินจัดการหมวด
//
// ต้องมี Postgres จริง และรัน migration 2026-11-24-headsup.sql แล้ว — เทสต์สร้างหมวดของตัวเองด้วยรหัสสุ่ม (ไม่พึ่ง seed)
// แล้วลบทิ้งตอนจบ จึงรันบนฐานที่มีข้อมูลจริงได้
process.env.RELEASE_MODE = process.env.RELEASE_MODE || 'full'; // ชุดนี้ทดสอบเส้นทางเต็ม (design.md RM-12) — ต้องตั้งก่อน require โค้ด server
const http = require('http');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const createApp = require(ROOT + '/server/src/app');
const { env } = require(ROOT + '/server/src/config/env');
const { query, closePool } = require(ROOT + '/server/src/db/pool');
const authService = require(ROOT + '/server/src/auth/authService');
const { signAuthToken } = require(ROOT + '/server/src/auth/tokens');
const headsupArt = require(ROOT + '/server/src/game/headsupArt');
const walletRepository = require(ROOT + '/server/src/db/repositories/walletRepository');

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
const balanceOf = async (id) => Number((await query('select coin_balance from users where id=$1', [id])).rows[0].coin_balance);

async function cleanup() {
  for (const code of createdCodes) {
    await query("delete from user_items where item_code = $1", [`headsup_cat_${code}`]);
    await query("delete from headsup_categories where code = $1", [code]);
    await query("delete from item_catalog where code = $1", [`headsup_cat_${code}`]);
  }
  await query('delete from entities where id = any($1::int[])', [createdEntityIds]);
  await query('delete from coin_transactions where user_id = any($1::bigint[])', [createdUserIds]);
  await query('delete from users where id = any($1::bigint[])', [createdUserIds]);
}

(async () => {
  const server = http.createServer(createApp());
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const admin = { 'x-admin-key': env.adminKey };
  const call = (method, p, body, token, headers) => api(port, method, p, body, token, headers);
  try {
    if (!env.adminKey) throw new Error('ต้องตั้ง ADMIN_KEY ใน .env เพื่อทดสอบหน้าแอดมิน');

    // นักเตะทดสอบ 3 คน (ชื่อสุ่ม ไม่ชนข้อมูลจริง)
    for (let i = 1; i <= 3; i++) {
      const r = await query(
        "insert into entities (entity_type, name_en, name_th, category) values ('player', $1, $2, 'qa') returning id",
        [`QA Heads ${rid} ${i}`, `คิวเอ ${rid} ${i}`]
      );
      createdEntityIds.push(r.rows[0].id);
    }
    const freeCode = `qaf${rid}`;
    const paidCode = `qap${rid}`;
    createdCodes.push(freeCode, paidCode);

    console.log('\n[1] แอดมินสร้าง/แก้หมวด');
    const noAdmin = await call('POST', '/api/headsup/admin/categories', { code: freeCode, nameTh: 'x', isFree: true });
    check('ไม่มี x-admin-key → 401', noAdmin.status === 401);
    const mkFree = await call('POST', '/api/headsup/admin/categories', { code: freeCode, nameTh: 'หมวดฟรี QA', isFree: true, entityIds: createdEntityIds.slice(0, 2) }, undefined, admin);
    check('สร้างหมวดฟรีได้ 201', mkFree.status === 201, JSON.stringify(mkFree.body));
    const noPrice = await call('POST', '/api/headsup/admin/categories', { code: paidCode, nameTh: 'หมวดเสียเหรียญ QA', isFree: false }, undefined, admin);
    check('หมวดเสียเหรียญไม่ใส่ราคา → 400', noPrice.status === 400);
    const badCode = await call('POST', '/api/headsup/admin/categories', { code: 'Bad Code!', nameTh: 'x', isFree: true }, undefined, admin);
    check('รหัสหมวดมีช่องว่าง/ตัวพิมพ์ใหญ่ → 400', badCode.status === 400);
    const mkPaid = await call('POST', '/api/headsup/admin/categories', { code: paidCode, nameTh: 'หมวดเสียเหรียญ QA', isFree: false, priceCoins: 50, entityIds: createdEntityIds }, undefined, admin);
    check('สร้างหมวดเสียเหรียญราคา 50 ได้', mkPaid.status === 201, JSON.stringify(mkPaid.body));
    const dup = await call('POST', '/api/headsup/admin/categories', { code: paidCode, nameTh: 'ซ้ำ', isFree: true }, undefined, admin);
    check('รหัสซ้ำ → 409', dup.status === 409);
    const item = (await query('select price_coins, repeatable, is_active from item_catalog where code = $1', [`headsup_cat_${paidCode}`])).rows[0];
    check('มีแถวสินค้า headsup_cat_<code> ราคา 50 · ปลดถาวร', item && item.price_coins === 50 && item.repeatable === false && item.is_active === true, JSON.stringify(item));
    const freeItem = await query('select 1 from item_catalog where code = $1', [`headsup_cat_${freeCode}`]);
    check('หมวดฟรีไม่มีแถวสินค้า', freeItem.rows.length === 0);

    console.log('\n[2] ผู้เล่น — รายการหมวด + แจกชุด');
    // ทุกเส้นฝั่งผู้เล่นต้องมี Bearer (MA-11 · T-1303) — ผู้ดู "guest" เดิมจึงเป็นสมาชิกที่ยังไม่ซื้ออะไร (owned ตามจริง · ไม่ใช่เจ้าของหมวดเสียเหรียญ)
    const V = await authService.loginWithGoogle({ googleId: `qa-hu-v-${rid}`, email: `qa-hu-v-${rid}@example.test`, displayName: 'QA hu v' });
    createdUserIds.push(V.id);
    const tokenV = signAuthToken(V);
    const noTokCat = await call('GET', '/api/headsup/categories');
    const noTokDeck = await call('POST', '/api/headsup/deck', { seconds: 30, categories: [freeCode] });
    check('ไม่มี token → /categories และ /deck ได้ 401', noTokCat.status === 401 && noTokDeck.status === 401, `${noTokCat.status}/${noTokDeck.status}`);
    const guestList = await call('GET', '/api/headsup/categories', undefined, tokenV);
    const gFree = guestList.body.categories.find((c) => c.code === freeCode);
    const gPaid = guestList.body.categories.find((c) => c.code === paidCode);
    check('guest เห็นหมวดฟรี owned=true', gFree && gFree.owned === true);
    check('guest เห็นหมวดเสียเหรียญ owned=false พร้อมราคา 50', gPaid && gPaid.owned === false && gPaid.priceCoins === 50);
    // รูปช่องหมวดที่เจ้าของแอปวางเอง — เสิร์ฟผ่าน API และต้องมี Bearer (MA-11)
    const shippedDir = headsupArt.source.dir;
    const artDir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'hu-img-'));
    try {
      headsupArt.source.dir = artDir;
      fs.writeFileSync(path.join(artDir, `${freeCode}.png`), 'fake-png-bytes');
      const withImg = (await call('GET', '/api/headsup/categories', undefined, tokenV)).body.categories;
      const p = withImg.find((c) => c.code === freeCode)?.imagePath;
      check('หมวดที่มีไฟล์รูปได้ imagePath · หมวดที่ไม่มีได้ null และลายเสื้อ', typeof p === 'string' && withImg.find((c) => c.code === paidCode)?.imagePath === null && withImg.every((c) => c.shirt === 'plain'), String(p));
      const img = await fetch(`http://127.0.0.1:${port}${p}`, { headers: { Authorization: `Bearer ${tokenV}` } });
      check('ขอรูปด้วย token → 200 image/png เนื้อไฟล์ตรง แคชเฉพาะเครื่องผู้ใช้ 30 วัน', img.status === 200 && img.headers.get('content-type') === 'image/png' && img.headers.get('cache-control') === 'private, max-age=2592000' && (await img.text()) === 'fake-png-bytes', `${img.status} ${img.headers.get('cache-control')}`);
      check('ขอรูปโดยไม่มี token → 401', (await call('GET', p)).status === 401);
      const none = await call('GET', `/api/headsup/images/${paidCode}`, undefined, tokenV);
      const climb = await call('GET', '/api/headsup/images/..%2F..%2Fpackage', undefined, tokenV);
      check('หมวดที่ไม่มีรูป และชื่อที่ปีนโฟลเดอร์ → 404', none.status === 404 && climb.status === 404, `${none.status}/${climb.status}`);
      check('ข้อความของ 404 รูป', none.body.error === 'ไม่พบรูปของหมวดนี้', JSON.stringify(none.body));
      // ไฟล์หายระหว่างอ่านรายการกับส่งไฟล์ (#99): ให้ readdir/stat เห็นไฟล์ แล้วลบก่อน sendFile เปิด
      const fsp = require('fs/promises');
      const realStat = fsp.stat;
      fsp.stat = async (f) => { const s = await realStat(f); fs.rmSync(f); return s; };
      let gone;
      try {
        gone = await fetch(`http://127.0.0.1:${port}${p}`, { headers: { Authorization: `Bearer ${tokenV}` } });
      } finally {
        fsp.stat = realStat;
      }
      const goneBody = await gone.json();
      // เปิดไฟล์ไม่ได้ (ถูกล็อก/สิทธิ์) หลัง send ตั้ง header ของไฟล์แล้ว → 404 JSON ที่ไม่มี header ของรูปค้าง (#99 · #103 ก)
      const realStream = fs.createReadStream;
      const streamFails = (afterBytes) => () => {
        const s = new (require('stream').PassThrough)();
        process.nextTick(() => {
          if (afterBytes) s.write(Buffer.alloc(afterBytes));
          s.destroy(Object.assign(new Error('จำลองดิสก์อ่านไม่ได้'), { code: afterBytes ? 'EIO' : 'EACCES' }));
        });
        return s;
      };
      fs.writeFileSync(path.join(artDir, `${freeCode}.png`), Buffer.alloc(200000));
      const imgUrl = (await call('GET', '/api/headsup/categories', undefined, tokenV)).body.categories.find((c) => c.code === freeCode).imagePath;
      const getImg = (extra = {}, init = {}) => fetch(`http://127.0.0.1:${port}${imgUrl}`, { headers: { Authorization: `Bearer ${tokenV}`, ...extra }, ...init });
      fs.createReadStream = streamFails(0);
      let locked;
      try {
        locked = await getImg();
      } finally {
        fs.createReadStream = realStream;
      }
      check('เปิดไฟล์ไม่ได้ → 404 JSON ไม่มี Cache-Control/Last-Modified ของรูป', locked.status === 404 && locked.headers.get('cache-control') === null && locked.headers.get('last-modified') === null && /json/.test(locked.headers.get('content-type')) && (await locked.json()).error === 'ไม่พบรูปของหมวดนี้', `${locked.status} ${locked.headers.get('cache-control')} ${locked.headers.get('last-modified')}`);
      // อ่านไฟล์พังกลางทาง → ตัดการเชื่อมต่อ ไม่ค้าง (security #59 ฉ)
      fs.createReadStream = streamFails(1000);
      let cut;
      try {
        const res = await getImg({}, { signal: AbortSignal.timeout(5000) });
        cut = await res.arrayBuffer().then(() => 'ได้ครบ', (e) => (e.name === 'TimeoutError' ? 'ค้าง' : 'ตัด'));
      } catch (e) {
        cut = e.name === 'TimeoutError' ? 'ค้าง' : 'ตัด';
      } finally {
        fs.createReadStream = realStream;
      }
      check('อ่านไฟล์พังกลางทาง → ตัดการเชื่อมต่อทันที ไม่ค้าง', cut === 'ตัด', cut);
      const ranged = await getImg({ Range: 'bytes=0-9' });
      check('ขอเป็นช่วง (Range) → ได้ทั้งไฟล์ 200 ไม่ประกาศ Accept-Ranges (#103 ข)', ranged.status === 200 && ranged.headers.get('accept-ranges') === null && (await ranged.arrayBuffer()).byteLength === 200000, `${ranged.status} ${ranged.headers.get('accept-ranges')}`);
      for (const bad of ['%', '%E0%A4%A']) {
        const r = await fetch(`http://127.0.0.1:${port}/api/headsup/images/${bad}`);
        check(`รหัสใน URL ถอดไม่ได้ "${bad}" → 400 ไม่ใช่ 500 (#58)`, r.status === 400 && (await r.json()).error === 'คำขอไม่ถูกต้อง', String(r.status));
      }
      fs.writeFileSync(path.join(artDir, `${freeCode}.png`), 'fake-png-bytes');
      check('รูปหายก่อนส่ง → 404 เป็น JSON และไม่ถูกแคช', gone.status === 404 && goneBody.error === 'ไม่พบรูปของหมวดนี้' && gone.headers.get('cache-control') === null && /json/.test(gone.headers.get('content-type')), `${gone.status} ${gone.headers.get('cache-control')} ${gone.headers.get('content-type')}`);
    } finally {
      headsupArt.source.dir = shippedDir;
      fs.rmSync(artDir, { recursive: true, force: true });
    }
    check('playerCount นับนักเตะ', gFree.playerCount === 2 && gPaid.playerCount === 3, `${gFree?.playerCount}/${gPaid?.playerCount}`);

    const deckFree = await call('POST', '/api/headsup/deck', { seconds: 30, categories: [freeCode], count: 10 }, tokenV);
    check('guest ขอชุดจากหมวดฟรีได้ (ได้ 2 คนตามที่มี)', deckFree.status === 200 && deckFree.body.players.length === 2, JSON.stringify(deckFree.body));
    check('การ์ดมี hint = ชื่อหมวด', deckFree.body.players.every((p) => p.hint === 'หมวดฟรี QA'));
    const deckPaidGuest = await call('POST', '/api/headsup/deck', { seconds: 30, categories: [paidCode], count: 10 }, tokenV);
    check('guest ขอชุดจากหมวดเสียเหรียญ → 403 (ไม่ใช่รั่วนักเตะ)', deckPaidGuest.status === 403 && !deckPaidGuest.body.players, JSON.stringify(deckPaidGuest.body));
    const deckNone = await call('POST', '/api/headsup/deck', { seconds: 30, categories: [] }, tokenV);
    check('ไม่เลือกหมวด → 400 พร้อมข้อความ', deckNone.status === 400 && deckNone.body.error === 'กรุณาเลือกหมวด', JSON.stringify(deckNone.body));
    const deckMissing = await call('POST', '/api/headsup/deck', { seconds: 30, categories: ['nopenope'] }, tokenV);
    check('หมวดที่ไม่มี → 404', deckMissing.status === 404);
    const deckHuge = await call('POST', '/api/headsup/deck', { seconds: 30, categories: [freeCode], count: 9999 }, tokenV);
    check('count เกินเพดาน → 400', deckHuge.status === 400);
    const deckMix = await call('POST', '/api/headsup/deck', { seconds: 30, categories: [freeCode, paidCode] }, tokenV);
    check('ส่งมาเกิน 1 หมวด → 400 ไม่มีการ์ด (เล่นได้ครั้งละหมวดเดียว)', deckMix.status === 400 && deckMix.body.error === 'เลือกได้ครั้งละ 1 หมวด' && !deckMix.body.players, JSON.stringify(deckMix.body));

    // กติกาของรายการ (RM-19 ข้อ 1): ไม่มีนักเตะ / ต้องซื้อแต่ไม่มีสินค้าขาย → ไม่อยู่ในรายการและเล่นไม่ได้ · เคยถือแต่เหลือ 0 → ยังล็อก
    const emptyCode = `qae${rid}`;
    createdCodes.push(emptyCode);
    const mkEmpty = await call('POST', '/api/headsup/admin/categories', { code: emptyCode, nameTh: 'หมวดว่าง QA', isFree: true, entityIds: [] }, undefined, admin);
    const inList = async (code) => (await call('GET', '/api/headsup/categories', undefined, tokenV)).body.categories.find((c) => c.code === code);
    const deckOf = async (code) => (await call('POST', '/api/headsup/deck', { seconds: 30, categories: [code], count: 5 }, tokenV)).status;
    check('หมวดไม่มีนักเตะ → ไม่อยู่ในรายการ และขอชุดได้ 404', mkEmpty.status === 201 && !(await inList(emptyCode)) && (await deckOf(emptyCode)) === 404, JSON.stringify(mkEmpty.body));
    await query('update item_catalog set is_active = false where code = $1', [`headsup_cat_${paidCode}`]);
    check('หมวดต้องซื้อที่ไม่มีสินค้าขาย → ไม่อยู่ในรายการ และขอชุดได้ 404', !(await inList(paidCode)) && (await deckOf(paidCode)) === 404);
    await query('update item_catalog set is_active = true where code = $1', [`headsup_cat_${paidCode}`]);
    await query('insert into user_items (user_id, item_code, qty) values ($1, $2, 0)', [V.id, `headsup_cat_${paidCode}`]);
    check('ถือ qty 0 → ยังล็อก (owned=false · 403)', (await inList(paidCode))?.owned === false && (await deckOf(paidCode)) === 403);
    await query('delete from user_items where user_id = $1', [V.id]);

    console.log('\n[3] ปลดล็อคด้วยเหรียญ');
    const U = await authService.loginWithGoogle({ googleId: `qa-hu-${rid}`, email: `qa-hu-${rid}@example.test`, displayName: 'QA hu' });
    createdUserIds.push(U.id);
    const token = signAuthToken(U);
    const before = await balanceOf(U.id);
    const poor = await call('POST', `/api/items/headsup_cat_${paidCode}/purchase`, {}, token, { 'Idempotency-Key': `k-poor-${rid}` });
    check('เหรียญไม่พอ → ซื้อไม่ได้ ยอดไม่ขยับ', poor.status >= 400 && (await balanceOf(U.id)) === before, `${poor.status} ${JSON.stringify(poor.body)}`);
    await walletRepository.credit(U.id, 120, 'admin_adjust', `qa-hu-${rid}`);
    const base = await balanceOf(U.id);
    const buy = await call('POST', `/api/items/headsup_cat_${paidCode}/purchase`, {}, token, { 'Idempotency-Key': `k-buy-${rid}` });
    check('ซื้อสำเร็จ หัก 50', buy.status === 200 && (await balanceOf(U.id)) === base - 50, JSON.stringify(buy.body));
    const again = await call('POST', `/api/items/headsup_cat_${paidCode}/purchase`, {}, token, { 'Idempotency-Key': `k-buy2-${rid}` });
    check('ซื้อซ้ำด้วย key ใหม่ → 409 ไม่หักซ้ำ (ปลดถาวร)', again.status === 409 && (await balanceOf(U.id)) === base - 50, `${again.status}`);
    const memberList = await call('GET', '/api/headsup/categories', undefined, token);
    check('หลังซื้อ owned=true', memberList.body.categories.find((c) => c.code === paidCode)?.owned === true);
    const deckPaid = await call('POST', '/api/headsup/deck', { seconds: 30, categories: [paidCode] }, token);
    check('เจ้าของขอชุดจากหมวดที่ปลดล็อคได้ ครบ 3 คน', deckPaid.status === 200 && deckPaid.body.players.length === 3, JSON.stringify(deckPaid.body));
    const otherUser = await authService.loginWithGoogle({ googleId: `qa-hu2-${rid}`, email: `qa-hu2-${rid}@example.test`, displayName: 'QA hu2' });
    createdUserIds.push(otherUser.id);
    const deckOther = await call('POST', '/api/headsup/deck', { seconds: 30, categories: [paidCode] }, signAuthToken(otherUser));
    check('สมาชิกอีกคนที่ไม่ได้ซื้อ → 403 (สิทธิ์ผูกกับบัญชี)', deckOther.status === 403);
    const shop = await call('GET', '/api/items', undefined, token);
    check('สินค้า headsup_cat_* ไม่โผล่ในร้านค้าทั่วไป', !shop.body.items.some((i) => i.code.startsWith('headsup_cat_')));

    console.log('\n[4] แอดมินเปลี่ยนราคา/ฟรี');
    const upd = await call('PUT', `/api/headsup/admin/categories/${mkPaid.body.id}`, { nameTh: 'หมวดเสียเหรียญ QA', isFree: false, priceCoins: 80, entityIds: createdEntityIds }, undefined, admin);
    check('เปลี่ยนราคาเป็น 80 ได้', upd.status === 204);
    const price80 = (await query('select price_coins from item_catalog where code = $1', [`headsup_cat_${paidCode}`])).rows[0].price_coins;
    check('ราคาใน item_catalog เปลี่ยนตาม (แหล่งความจริงที่เดียว)', price80 === 80);
    const stillOwn = await call('GET', '/api/headsup/categories', undefined, token);
    check('ผู้ที่ซื้อไปแล้วยังถือสิทธิ์หลังขึ้นราคา', stillOwn.body.categories.find((c) => c.code === paidCode)?.owned === true);
    const toFree = await call('PUT', `/api/headsup/admin/categories/${mkPaid.body.id}`, { nameTh: 'หมวดเสียเหรียญ QA', isFree: true }, undefined, admin);
    check('เปลี่ยนเป็นฟรีได้', toFree.status === 204);
    const deckNowFree = await call('POST', '/api/headsup/deck', { seconds: 30, categories: [paidCode] }, tokenV);
    check('เปลี่ยนเป็นฟรีแล้วผู้เล่นที่ยังไม่ซื้อเล่นได้ · รายชื่อนักเตะไม่หาย (PUT ไม่ส่ง entityIds = ไม่แตะ)', deckNowFree.status === 200 && deckNowFree.body.players.length === 3, JSON.stringify(deckNowFree.body));
    const listAdmin = await call('GET', '/api/headsup/admin/categories', undefined, undefined, admin);
    check('แอดมินเห็นหมวดครบพร้อม entityIds', listAdmin.status === 200 && listAdmin.body.categories.find((c) => c.code === paidCode)?.entityIds.length === 3);
    const off = await call('PUT', `/api/headsup/admin/categories/${mkFree.body.id}`, { nameTh: 'หมวดฟรี QA', isFree: true, isActive: false }, undefined, admin);
    const offList = await call('GET', '/api/headsup/categories', undefined, tokenV);
    check('ปิดหมวด (isActive=false) → หายจากหน้าผู้เล่น', off.status === 204 && !offList.body.categories.some((c) => c.code === freeCode));
    const del = await call('DELETE', `/api/headsup/admin/categories/${mkFree.body.id}`, undefined, undefined, admin);
    check('ลบหมวดได้ (นักเตะใน entities ไม่ถูกลบ)', del.status === 204 && (await query('select 1 from entities where id = $1', [createdEntityIds[0]])).rows.length === 1);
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

// เฟส 8 (plan.md T-806, T-810) — ของที่ซื้อด้วยเหรียญ + การ์ดเปลี่ยนชื่อ + โหมด hard (design.md §2.4, §3.8 IT-1…IT-7 · requirement.md F-10)
//
// ต้องมี Postgres จริง และรัน migration 2026-09-12-membership-rules.sql + 2026-09-13-items-hard-mode.sql แล้ว
// การ์ดเปลี่ยนชื่อยังไม่มีแถวจริง (ราคายังไม่เคาะ — UP-2) เทสต์จึง INSERT แถวชั่วคราวราคา 5 แล้วลบทิ้งตอนจบ
process.env.RELEASE_MODE = process.env.RELEASE_MODE || 'full'; // ชุดนี้ทดสอบเส้นทางเต็ม (design.md RM-12) — ต้องตั้งก่อน require โค้ด server
const http = require('http');
const ROOT = require('path').join(__dirname, '..');
const { io: ioClient } = require('socket.io-client');
const createApp = require(ROOT + '/server/src/app');
const createRealtimeServer = require(ROOT + '/server/src/realtime');
const { query, closePool } = require(ROOT + '/server/src/db/pool');
const authService = require(ROOT + '/server/src/auth/authService');
const { signAuthToken } = require(ROOT + '/server/src/auth/tokens');
const walletRepository = require(ROOT + '/server/src/db/repositories/walletRepository');
const itemRepository = require(ROOT + '/server/src/db/repositories/itemRepository');

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => {
  if (ok) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' :: ' + extra : '')); }
};
const rid = Math.random().toString(36).slice(2, 8);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const createdUserIds = [];
let tempRenameRow = false;
let renamePrice = null;
let atomicCode = null; // แถวแคตตาล็อกชั่วคราวของเคส IT-2 (ลบตอน cleanup)

async function api(port, method, p, body, token, headers = {}) {
  const res = await fetch(`http://127.0.0.1:${port}${p}`, {
    method, headers: { 'content-type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}
function connect(port, token) {
  return new Promise((resolve, reject) => {
    const s = ioClient(`http://127.0.0.1:${port}`, { transports: ['websocket'], reconnection: false, auth: token ? { token: token } : {} });
    s.on('connect', () => resolve(s));
    s.on('connect_error', reject);
  });
}
function race(sock, events, timeoutMs = 4000) {
  return new Promise((resolve) => {
    const hs = [];
    const t = setTimeout(() => { cleanup(); resolve({ event: '__timeout' }); }, timeoutMs);
    const cleanup = () => hs.forEach(([e, h]) => sock.off(e, h));
    for (const e of events) {
      const h = (payload) => { clearTimeout(t); cleanup(); resolve({ event: e, payload }); };
      hs.push([e, h]); sock.on(e, h);
    }
  });
}
// ทุก socket ต้องมี token (T-1304 · MA-6) — ผู้เล่นเสริมที่เคยเป็น socket ไม่ล็อกอินจึงเป็นสมาชิกที่มี token จริง (ไม่หัก/ไม่ใช้เหรียญ)
async function makeFiller(tag) {
  const u = await authService.loginWithGoogle({ googleId: `qa-item-f-${tag}-${rid}`, email: `qa-item-f-${tag}-${rid}@example.test`, displayName: 'QA item f' });
  createdUserIds.push(u.id);
  return signAuthToken(u);
}
const balanceOf = async (id) => Number((await query('select coin_balance from users where id=$1', [id])).rows[0].coin_balance);
async function cleanup() {
  await query('delete from coin_transactions where user_id = any($1::bigint[])', [createdUserIds]);
  await query('delete from users where id = any($1::bigint[])', [createdUserIds]);
  if (tempRenameRow) { await query("delete from item_catalog where code = 'rename_card'"); tempRenameRow = false; }
  if (atomicCode) { await query('delete from item_catalog where code = $1', [atomicCode]); atomicCode = null; }
}

(async () => {
  const server = http.createServer(createApp());
  createRealtimeServer(server);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const socks = [];
  const post = (p, token, headers, body = {}) => api(port, 'POST', p, body, token, headers);
  try {
    // ── 1) ซื้อของ — idempotency (IT-3 · R-5) ──
    console.log('\n[1] ซื้อ hard_mode_unlock (100) — Idempotency-Key');
    const A = await authService.loginWithGoogle({ googleId: `qa-item-a-${rid}`, email: `qa-item-a-${rid}@example.test`, displayName: 'QA item a' });
    createdUserIds.push(A.id);
    await walletRepository.credit(A.id, 300, 'admin_adjust', `qa-item-a-${rid}`);
    const tokenA = signAuthToken(A);
    const noKey = await post('/api/items/hard_mode_unlock/purchase', tokenA);
    check('ไม่มี Idempotency-Key → 400 ไม่ใช่ซื้อโดยไม่มี key', noKey.status === 400, JSON.stringify(noKey.body));
    const anon = await post('/api/items/hard_mode_unlock/purchase', undefined, { 'Idempotency-Key': `k-anon-${rid}` });
    check('ไม่ล็อกอิน → 401', anon.status === 401);
    // review.md Open Issue #28 — hard_mode_pass เป็นป้ายราคาล้วน ไม่มีอะไรอ่าน qty ของมันเลย
    // (ราคาจริงถูกหักตอนเริ่มเกมผ่าน hardMode.js#chargeHost ไม่ใช่ผ่าน endpoint นี้) ต้องปฏิเสธไม่ให้ซื้อตรง
    const beforeTag = await balanceOf(A.id);
    const buyTag = await post('/api/items/hard_mode_pass/purchase', tokenA, { 'Idempotency-Key': `k-tag-${rid}` });
    check('ซื้อ hard_mode_pass ตรง (ป้ายราคา) → ปฏิเสธ ไม่หักเหรียญ', buyTag.status === 400 && (await balanceOf(A.id)) === beforeTag, JSON.stringify(buyTag.body));
    const before = await balanceOf(A.id);
    const k1 = `k1-${rid}`;
    const buy1 = await post('/api/items/hard_mode_unlock/purchase', tokenA, { 'Idempotency-Key': k1 });
    check('ซื้อสำเร็จ balance ลด 100 ownedQty=1', buy1.status === 200 && buy1.body.balance === before - 100 && buy1.body.ownedQty === 1 && buy1.body.replayed === false, JSON.stringify(buy1.body));
    const buy1again = await post('/api/items/hard_mode_unlock/purchase', tokenA, { 'Idempotency-Key': k1 });
    check('key เดิมยิงซ้ำ → หักครั้งเดียว (replayed=true ยอดเท่าเดิม)', buy1again.status === 200 && buy1again.body.replayed === true && buy1again.body.balance === before - 100, JSON.stringify(buy1again.body));
    check('ยอดในฐานลดครั้งเดียว', (await balanceOf(A.id)) === before - 100);
    const buy2 = await post('/api/items/hard_mode_unlock/purchase', tokenA, { 'Idempotency-Key': `k2-${rid}` });
    check('ของ non-repeatable ซื้อซ้ำด้วย key ใหม่ → 409 และไม่หัก', buy2.status === 409 && (await balanceOf(A.id)) === before - 100, JSON.stringify(buy2.body));
    const ledger = await query("select reference from coin_transactions where user_id=$1 and reason='item_purchase'", [A.id]);
    check("บรรทัดสมุดบัญชี reference = 'user:<id>:item:<key>' 1 แถว", ledger.rowCount === 1 && ledger.rows[0].reference === `user:${A.id}:item:${k1}`, JSON.stringify(ledger.rows));
    const catalog = await api(port, 'GET', '/api/items', undefined, tokenA);
    check('GET /api/items บอก ownedQty ของเจ้าตัว', catalog.body.items.find((i) => i.code === 'hard_mode_unlock')?.ownedQty === 1, JSON.stringify(catalog.body));
    const catalogAnon = await api(port, 'GET', '/api/items');
    check('ไม่มี token → 401 (MA-11: แคตตาล็อกเปลี่ยนจากสาธารณะเป็นต้องมี token)', catalogAnon.status === 401, String(catalogAnon.status));
    const buyAnon = await post('/api/items/hard_mode_unlock/purchase', undefined, { 'Idempotency-Key': `k-anon-${rid}` });
    check('ซื้อโดยไม่มี token → 401', buyAnon.status === 401, String(buyAnon.status));

    // ── 1.5) ข้าม account: คนละคนใช้ Idempotency-Key ค่าเดียวกัน (review.md Open Issue #27) ──
    // reference เดิมเป็น 'item:<key>' ล้วน ไม่มี user id กำกับ ชนกับ unique (reason, reference) ที่เป็นของทั้งระบบ
    // (walletRepository.js#applyDelta) ทำให้คนที่สองได้ balance_after ของคนแรกกลับมาในคำตอบ — แก้เป็น
    // 'user:<id>:item:<key>' แล้ว เคสนี้พิสูจน์ว่าคนละบัญชีใช้ค่า key ดิบเดียวกันไม่ชนกันอีกต่อไป
    console.log('\n[1.5] คนละบัญชีใช้ Idempotency-Key ค่าเดียวกัน (ต้องไม่ชนกัน)');
    const D = await authService.loginWithGoogle({ googleId: `qa-item-d-${rid}`, email: `qa-item-d-${rid}@example.test`, displayName: 'QA item d' });
    createdUserIds.push(D.id);
    await walletRepository.credit(D.id, 300, 'admin_adjust', `qa-item-d-${rid}`);
    const tokenD = signAuthToken(D);
    const beforeD = await balanceOf(D.id);
    const buyD = await post('/api/items/hard_mode_unlock/purchase', tokenD, { 'Idempotency-Key': k1 }); // ค่าเดียวกับที่ A ใช้ไปแล้ว
    check(
      'D ใช้ key เดิมของ A → ซื้อสำเร็จจริงด้วยยอดของ D เอง ไม่ใช่ replay',
      buyD.status === 200 && buyD.body.replayed === false && buyD.body.balance === beforeD - 100,
      JSON.stringify(buyD.body)
    );
    check('ยอดจริงในฐานของ D ลดถูกต้อง', (await balanceOf(D.id)) === beforeD - 100);
    check('ยอดของ A ไม่ถูกแตะจากการซื้อของ D', (await balanceOf(A.id)) === before - 100);
    const ledgerD = await query("select reference from coin_transactions where user_id=$1 and reason='item_purchase'", [D.id]);
    check("reference ของ D มี user id ของ D นำหน้า ไม่ชนกับของ A แม้ raw key เดียวกัน", ledgerD.rows[0]?.reference === `user:${D.id}:item:${k1}`, JSON.stringify(ledgerD.rows));

    // ── 1.7) IT-2 · TP-801 ข้อ 2: ขั้นเพิ่ม qty ล้ม → เหรียญต้องไม่ถูกหัก (ทรานแซกชันเดียว) ──
    // บังคับให้ขั้น "เพิ่ม qty" ล้มด้วย DML ล้วน (ไม่แตะ schema): ตั้ง user_items.qty = INT_MAX ล่วงหน้า
    // → UPSERT `qty = qty + 1` ล้ม 22003 (integer out of range) หลังจาก applyDelta หักเหรียญไปแล้วในทรานแซกชันเดียวกัน
    console.log('\n[1.7] IT-2 — เพิ่ม qty ล้ม → ไม่เสียเหรียญ (atomic)');
    atomicCode = `qa_atomic_${rid}`;
    await query("insert into item_catalog (code, name_th, price_coins, repeatable) values ($1, 'qa atomic', 3, true)", [atomicCode]);
    const E = await authService.loginWithGoogle({ googleId: `qa-item-e-${rid}`, email: `qa-item-e-${rid}@example.test`, displayName: 'QA item e' });
    createdUserIds.push(E.id);
    await walletRepository.credit(E.id, 50, 'admin_adjust', `qa-item-e-${rid}`);
    const tokenE = signAuthToken(E);
    await query('insert into user_items (user_id, item_code, qty) values ($1, $2, 2147483647)', [E.id, atomicCode]);
    const beforeE = await balanceOf(E.id);
    const ledgerBeforeE = (await query("select count(*)::int c from coin_transactions where user_id=$1 and reason='item_purchase'", [E.id])).rows[0].c;
    const buyE = await post(`/api/items/${atomicCode}/purchase`, tokenE, { 'Idempotency-Key': `k-atomic-${rid}` });
    check('ขั้นเพิ่ม qty ล้ม → คำขอไม่สำเร็จ (ไม่ใช่ 200)', buyE.status >= 400, JSON.stringify(buyE));
    check('เหรียญไม่ถูกหัก (โรลแบ็กทั้งก้อน)', (await balanceOf(E.id)) === beforeE, `${beforeE} -> ${await balanceOf(E.id)}`);
    check('ไม่มีบรรทัด item_purchase ค้างในสมุดบัญชี', (await query("select count(*)::int c from coin_transactions where user_id=$1 and reason='item_purchase'", [E.id])).rows[0].c === ledgerBeforeE);
    check('qty ไม่ถูกแตะ', (await itemRepository.ownedQty(E.id, atomicCode)) === 2147483647);
    // ปล่อย qty กลับเป็นปกติแล้วซื้อ key เดิม → ต้องซื้อได้จริง (ไม่ติด replay จากการซื้อที่ล้ม)
    await query('update user_items set qty = 0 where user_id = $1 and item_code = $2', [E.id, atomicCode]);
    const buyE2 = await post(`/api/items/${atomicCode}/purchase`, tokenE, { 'Idempotency-Key': `k-atomic-${rid}` });
    check('หลังแก้ต้นเหตุ ซื้อด้วย key เดิมได้จริง (ครั้งที่ล้มไม่ทิ้ง reference ไว้) — หัก 3 · qty = 1', buyE2.status === 200 && buyE2.body.replayed === false && buyE2.body.balance === beforeE - 3 && buyE2.body.ownedQty === 1, JSON.stringify(buyE2.body));

    // ── 2) ของ repeatable — สอง key หักสองครั้ง · เหรียญไม่พอ → 402 ──
    console.log('\n[2] การ์ดเปลี่ยนชื่อ (แถวชั่วคราวราคา 5 — เฉพาะตอนยังไม่มีแถวจริง)');
    // ON CONFLICT DO NOTHING ไม่บอกว่าแถวมีอยู่ก่อนหรือเพิ่งสร้าง — ต้องเช็ค rowCount ก่อนตั้ง tempRenameRow
    // ไม่งั้น cleanup() จะลบแถวราคาจริงที่ผู้ใช้เคาะไปแล้วทิ้งทุกครั้งที่รันเทสต์ (Open Issue #25 — คลาสเดียวกับ #16)
    const renameInsert = await query(
      "insert into item_catalog (code, name_th, price_coins, repeatable) values ('rename_card', 'การ์ดเปลี่ยนชื่อ (qa)', 5, true) on conflict (code) do nothing"
    );
    tempRenameRow = renameInsert.rowCount > 0;
    renamePrice = Number((await query("select price_coins from item_catalog where code = 'rename_card'")).rows[0].price_coins);
    const B = await authService.loginWithGoogle({ googleId: `qa-item-b-${rid}`, email: `qa-item-b-${rid}@example.test`, displayName: 'QA item b' });
    createdUserIds.push(B.id);
    // เติม/ตัดยอดให้ B มีพอดี 2 ใบ ไม่พอ 3 ใบ ไม่ว่าราคาจริงจะเป็นเท่าไหร่ (โบนัสสมัครไม่คงที่ — เคยถูกปรับ 3 → 10)
    const bStart = await balanceOf(B.id);
    const bTarget = renamePrice * 2;
    if (bTarget > bStart) await walletRepository.credit(B.id, bTarget - bStart, 'admin_adjust', `qa-item-b-topup-${rid}`);
    else if (bTarget < bStart) await walletRepository.debit(B.id, bStart - bTarget, 'admin_adjust', `qa-item-b-topup-${rid}`);
    const tokenB = signAuthToken(B); // ยอดตั้งต้น = ราคาการ์ด × 2 พอดี
    const c1 = await post('/api/items/rename_card/purchase', tokenB, { 'Idempotency-Key': `c1-${rid}` });
    const c2 = await post('/api/items/rename_card/purchase', tokenB, { 'Idempotency-Key': `c2-${rid}` });
    check('สอง key ต่างกัน → หักสองครั้ง qty=2', c1.status === 200 && c2.status === 200 && c1.body.price === renamePrice && c2.body.ownedQty === 2 && (await balanceOf(B.id)) === 0, JSON.stringify([c1.body, c2.body]));
    const c3 = await post('/api/items/rename_card/purchase', tokenB, { 'Idempotency-Key': `c3-${rid}` });
    check('เหรียญไม่พอ → 402 และ qty ไม่เพิ่ม', c3.status === 402 && (await itemRepository.ownedQty(B.id, 'rename_card')) === 2, JSON.stringify(c3.body));

    // ── 3) เปลี่ยนชื่อ: ครั้งแรกฟรี · ครั้งถัดไปกินการ์ด · ชื่อซ้ำไม่กินการ์ด (IT-5/IT-6/IT-7) ──
    console.log('\n[3] การ์ดเปลี่ยนชื่อกับ PUT /api/profile/name');
    const n1 = await api(port, 'PUT', '/api/profile/name', { name: `b_first_${rid}` }, tokenB);
    check('ตั้งชื่อครั้งแรกไม่กินการ์ด (qty ยัง 2)', n1.status === 200 && (await itemRepository.ownedQty(B.id, 'rename_card')) === 2, JSON.stringify(n1.body));
    const n2 = await api(port, 'PUT', '/api/profile/name', { name: `b_second_${rid}` }, tokenB);
    check('เปลี่ยนครั้งที่สองกินการ์ด 1 ใบ (qty 1)', n2.status === 200 && (await itemRepository.ownedQty(B.id, 'rename_card')) === 1, JSON.stringify(n2.body));
    const taken = await api(port, 'PUT', '/api/profile/name', { name: `b_second_${rid}`.toUpperCase() }, tokenA); // A ตั้งครั้งแรก (ฟรี) ชนชื่อ B
    check('ชื่อซ้ำ (ต่างตัวพิมพ์) → 409', taken.status === 409, JSON.stringify(taken.body));
    await api(port, 'PUT', '/api/profile/name', { name: `a_first_${rid}` }, tokenA);
    const dupB = await api(port, 'PUT', '/api/profile/name', { name: `a_first_${rid}` }, tokenB);
    check('B เปลี่ยนเป็นชื่อที่ซ้ำ → 409 และการ์ดไม่ถูกกิน (โรลแบ็กทั้งก้อน · IT-7)', dupB.status === 409 && (await itemRepository.ownedQty(B.id, 'rename_card')) === 1, JSON.stringify(dupB.body));
    const n3 = await api(port, 'PUT', '/api/profile/name', { name: `b_third_${rid}` }, tokenB);
    check('ใช้การ์ดใบสุดท้าย (qty 0)', n3.status === 200 && (await itemRepository.ownedQty(B.id, 'rename_card')) === 0);
    const n4 = await api(port, 'PUT', '/api/profile/name', { name: `b_fourth_${rid}` }, tokenB);
    check('ไม่มีการ์ดแล้ว → 402 ชื่อไม่เปลี่ยน', n4.status === 402 && (await query('select public_name from users where id=$1', [B.id])).rows[0].public_name === `b_third_${rid}`, JSON.stringify(n4.body));
    check('ใช้ของแบบมีเงื่อนไข: consumeOne ที่ qty=0 คืน false ไม่ติดลบ', (await itemRepository.consumeOne(B.id, 'rename_card')) === false && (await itemRepository.ownedQty(B.id, 'rename_card')) === 0);

    // ── 3.5) IT-4 · TP-802 ข้อ 1: ใช้ของชิ้นสุดท้ายพร้อมกันสองคำขอ → สำเร็จหนึ่ง ล้มหนึ่ง · qty ไม่ติดลบ · ไม่แตะเหรียญ ──
    console.log('\n[3.5] IT-4 — ใช้ของชิ้นสุดท้ายพร้อมกัน (ลด qty แบบมีเงื่อนไข ไม่ใช่อ่านแล้วเขียน)');
    const F = await authService.loginWithGoogle({ googleId: `qa-item-cc-${rid}`, email: `qa-item-cc-${rid}@example.test`, displayName: 'QA item cc' });
    createdUserIds.push(F.id);
    const tokenF = signAuthToken(F);
    const txCountF = async () => (await query('select count(*)::int c from coin_transactions where user_id=$1', [F.id])).rows[0].c;
    // (ก) ระดับ repository: สอง consumeOne ยิงพร้อมกัน (แต่ละตัวใช้ connection ของตัวเอง ไม่ผ่านทรานแซกชันร่วม) ของเหลือ 1 ชิ้น
    await query('insert into user_items (user_id, item_code, qty) values ($1, $2, 1)', [F.id, 'rename_card']);
    const txBeforeF = await txCountF();
    const racers = await Promise.all([
      itemRepository.consumeOne(F.id, 'rename_card'),
      itemRepository.consumeOne(F.id, 'rename_card'),
    ]);
    check('consumeOne สองตัวพร้อมกัน ของ 1 ชิ้น → สำเร็จ 1 ล้ม 1', racers.filter(Boolean).length === 1 && racers.filter((r) => r === false).length === 1, JSON.stringify(racers));
    check('qty = 0 ไม่ติดลบ', (await itemRepository.ownedQty(F.id, 'rename_card')) === 0);
    check('การใช้ของไม่แตะเหรียญ — ไม่มีแถวใหม่ใน coin_transactions', (await txCountF()) === txBeforeF);
    // ยิงหนักขึ้น: ของ 3 ชิ้น ยิง 12 คำขอพร้อมกัน → สำเร็จพอดี 3 · qty ไม่ติดลบ (ถ้าเป็นอ่านแล้วเขียนจะสำเร็จเกิน)
    await query('update user_items set qty = 3 where user_id = $1 and item_code = $2', [F.id, 'rename_card']);
    const storm = await Promise.all(Array.from({ length: 12 }, () => itemRepository.consumeOne(F.id, 'rename_card')));
    check('ของ 3 ชิ้น ยิง 12 คำขอพร้อมกัน → สำเร็จพอดี 3', storm.filter(Boolean).length === 3, JSON.stringify(storm));
    check('หลังยิงหนัก qty = 0 ไม่ติดลบ', (await itemRepository.ownedQty(F.id, 'rename_card')) === 0);
    // (ข) ระดับ HTTP: เปลี่ยนชื่อ 2 คำขอพร้อมกันด้วยการ์ดใบเดียว (ตั้งชื่อครั้งแรกฟรีก่อน → ครั้งถัดไปกินการ์ด)
    const f0 = await api(port, 'PUT', '/api/profile/name', { name: `f_first_${rid}` }, tokenF);
    check('F ตั้งชื่อครั้งแรกฟรี', f0.status === 200, JSON.stringify(f0.body));
    await query('update user_items set qty = 1 where user_id = $1 and item_code = $2', [F.id, 'rename_card']);
    const [fa, fb] = await Promise.all([
      api(port, 'PUT', '/api/profile/name', { name: `f_a_${rid}` }, tokenF),
      api(port, 'PUT', '/api/profile/name', { name: `f_b_${rid}` }, tokenF),
    ]);
    const statuses = [fa.status, fb.status].sort();
    check('เปลี่ยนชื่อพร้อมกัน 2 คำขอด้วยการ์ดใบเดียว → 200 หนึ่ง · 402 หนึ่ง', statuses[0] === 200 && statuses[1] === 402, JSON.stringify([fa.status, fb.status]));
    check('การ์ดหมด (qty 0) ไม่ติดลบ', (await itemRepository.ownedQty(F.id, 'rename_card')) === 0);
    const winnerName = fa.status === 200 ? `f_a_${rid}` : `f_b_${rid}`;
    check('ชื่อในฐานคือชื่อของคำขอที่สำเร็จ', (await query('select public_name from users where id=$1', [F.id])).rows[0].public_name === winnerName);
    check('การใช้การ์ดไม่แตะเหรียญ — ไม่มีแถวใหม่ใน coin_transactions', (await txCountF()) === txBeforeF);

    // ── 3.6) T-803 · IT-5: ชื่อที่ไม่ผ่านกติกา (400) ต้องไม่กินการ์ด — ตรวจชื่อก่อนเข้าทรานแซกชัน ──
    console.log('\n[3.6] T-803 — คำขอที่ถูกปฏิเสธก่อนเปลี่ยนชื่อ ไม่กินการ์ด');
    await query('update user_items set qty = 2 where user_id = $1 and item_code = $2', [F.id, 'rename_card']);
    const badName = await api(port, 'PUT', '/api/profile/name', { name: 'a b' }, tokenF); // มีช่องว่าง (PN-3) → 400
    const guestLike = await api(port, 'PUT', '/api/profile/name', { name: 'guest42' }, tokenF); // รูป guest<เลข> (PN-5) → 400
    check('ชื่อผิดกติกา (PN-3 · PN-5) → 400 และการ์ดไม่ถูกกิน (qty ยัง 2)', badName.status === 400 && guestLike.status === 400 && (await itemRepository.ownedQty(F.id, 'rename_card')) === 2, JSON.stringify([badName.status, guestLike.status]));
    const okName = await api(port, 'PUT', '/api/profile/name', { name: `f_ok_${rid}` }, tokenF);
    check('ชื่อถูกกติกา → 200 กินการ์ดพอดี 1 ใบ (qty 2 → 1)', okName.status === 200 && (await itemRepository.ownedQty(F.id, 'rename_card')) === 1, JSON.stringify(okName.body));
    const sameName = await api(port, 'PUT', '/api/profile/name', { name: `f_ok_${rid}` }, tokenF);
    check('ตั้งชื่อเดิมของตัวเองซ้ำ → ยังนับเป็นการตั้งชื่อครั้งที่ 2+ กินการ์ด (qty 1 → 0) ไม่มีทางลัดเลี่ยง (IT-5)', sameName.status === 200 && (await itemRepository.ownedQty(F.id, 'rename_card')) === 0, JSON.stringify(sameName.body));

    // ── 4) โหมด hard — หักหัวห้อง 2 ตอนเริ่มเกมจริง · เจ้าของสิทธิ์ถาวรไม่ถูกหัก · เกมล่มไม่คืน ──
    console.log('\n[4] โหมด hard ผ่าน socket');
    const H = await authService.loginWithGoogle({ googleId: `qa-item-h-${rid}`, email: `qa-item-h-${rid}@example.test`, displayName: 'QA item h' });
    createdUserIds.push(H.id);
    const tokenH = signAuthToken(H); // 10 เหรียญ
    const hardPairs = (await query("select count(*)::int n from entity_pairs ep join entities a on a.id=ep.entity_a_id join entities b on b.id=ep.entity_b_id where ep.is_active and (a.difficulty='ยาก' or b.difficulty='ยาก')")).rows[0].n;
    check(`ฐาน dev มีคู่คำชั้นยาก ${hardPairs} คู่ (ต้อง > 0 ถึงจะทดสอบเกมจริงได้)`, hardPairs > 0);

    // เดิมข้อนี้ตรวจว่า "guest (socket ไม่ล็อกอิน) สร้างห้องระดับยากไม่ได้" — ไม่มี socket ไม่ล็อกอินแล้ว (T-1304)
    // และกติกาเปลี่ยนแล้ว: guest จ่ายห้อง Hard ได้ครั้งละ hard_mode_pass (Q-12 · guest_allowed) แต่ซื้อ hard_mode_unlock ไม่ได้ (IT-8)
    // → เคสของ guest ย้ายไปกับ T-1503 / TP-1405 เมื่อมีบัญชี guest (T-1401)
    const hardPass = (await query("select price_coins from item_catalog where code='hard_mode_pass'")).rows[0];
    const hardPrice = Number(hardPass.price_coins); // อ่านจากฐาน — 0002_mobile_app ปรับราคาจาก 2 เป็น 5 (§2.13) เทสต์ห้าม hardcode
    check('ราคา hard_mode_pass อ่านได้จากแคตตาล็อก (ต้อง > 1 ให้เคสเหรียญไม่พอทำงาน)', hardPrice > 1, String(hardPrice));
    const noTokenHard = await connect(port).then((s) => { socks.push(s); return null; }, (e) => e);
    check('socket ไม่มี token สร้างห้องไม่ได้เลย (handshake ถูกปฏิเสธ)', noTokenHard && noTokenHard.message === 'unauthorized', String(noTokenHard && noTokenHard.message));

    const host = await connect(port, tokenH); socks.push(host);
    host.emit('createRoom', { pid: `qa-ih-host-${rid}`, mode: 'blacksheep', clueRounds: 1, difficulty: 'hard' });
    const created = await race(host, ['roomCreated', 'gameError']);
    check('สมาชิกสร้างห้องระดับยากได้ payload.difficulty=hard', created.event === 'roomCreated' && created.payload.difficulty === 'hard', JSON.stringify(created));
    const code = created.payload.code;
    host.emit('startRound');
    const tooFew = await race(host, ['gameStarted', 'gameError']);
    const startBalance = await balanceOf(H.id);
    check('คนไม่ครบ 3 → error ก่อนหัก (ยอดไม่ขยับ)', tooFew.event === 'gameError' && startBalance >= hardPrice * 2, JSON.stringify(tooFew));

    const p2 = await connect(port, await makeFiller('p2')); socks.push(p2);
    const p3 = await connect(port, await makeFiller('p3')); socks.push(p3);
    p2.emit('joinRoom', { code, pid: `qa-ih-p2-${rid}` }); await race(p2, ['roomJoined', 'gameError']);
    p3.emit('joinRoom', { code, pid: `qa-ih-p3-${rid}` }); await race(p3, ['roomJoined', 'gameError']);
    const chargedP = race(host, ['hardModeCharged'], 4000);
    const startedP = race(host, ['gameStarted', 'gameError'], 6000);
    host.emit('startRound');
    const charged = await chargedP;
    const started = await startedP;
    const afterHard = startBalance - hardPrice;
    check('เกมเริ่ม + หัวห้องได้ hardModeCharged ตามราคาในแคตตาล็อก', started.event === 'gameStarted' && charged.event === 'hardModeCharged' && charged.payload.price === hardPrice && charged.payload.balance === afterHard, JSON.stringify([charged, started.event]));
    check('ยอดในฐานลดลงเท่าราคา · มีบรรทัด item_purchase', (await balanceOf(H.id)) === afterHard && (await query("select count(*)::int c from coin_transactions where user_id=$1 and reason='item_purchase'", [H.id])).rows[0].c === 1);
    check('คู่คำที่แจกเป็นชั้นยาก (payload มีคำ)', typeof started.payload?.yourWord === 'string');

    // เกมล่ม: p2 และ p3 ออก → เหลือ 1 คน → roundAborted · ไม่คืนเหรียญ (F-10)
    const abortedP = race(host, ['roundAborted'], 4000);
    p2.emit('leaveRoom'); p3.emit('leaveRoom');
    const aborted = await abortedP;
    await sleep(300);
    check('เกมถูกยกเลิกกลางคัน (roundAborted)', aborted.event === 'roundAborted', JSON.stringify(aborted));
    check('ไม่คืนเหรียญ — ยอดไม่เพิ่ม ไม่มีบรรทัด refund', (await balanceOf(H.id)) === afterHard && (await query("select count(*)::int c from coin_transactions where user_id=$1 and reason='refund'", [H.id])).rows[0].c === 0);
    host.emit('leaveRoom'); await sleep(200);

    // เหรียญไม่พอ → เริ่มไม่ได้ ไม่หัก
    await walletRepository.debit(H.id, afterHard - 1, 'admin_adjust', `qa-ih-drain-${rid}`); // เหลือ 1
    const host2 = await connect(port, tokenH); socks.push(host2);
    host2.emit('createRoom', { pid: `qa-ih-host2-${rid}`, mode: 'blacksheep', clueRounds: 1, difficulty: 'hard' });
    const created2 = await race(host2, ['roomCreated', 'gameError']);
    const q2 = await connect(port, await makeFiller('q2')); socks.push(q2); q2.emit('joinRoom', { code: created2.payload.code, pid: `qa-ih-q2-${rid}` }); await race(q2, ['roomJoined']);
    const q3 = await connect(port, await makeFiller('q3')); socks.push(q3); q3.emit('joinRoom', { code: created2.payload.code, pid: `qa-ih-q3-${rid}` }); await race(q3, ['roomJoined']);
    host2.emit('startRound');
    const poor = await race(host2, ['gameStarted', 'gameError']);
    check('เหรียญไม่พอ (1) → gameError "เหรียญไม่พอ" เกมไม่เริ่ม ยอดไม่ขยับ', poor.event === 'gameError' && /เหรียญไม่พอ/.test(poor.payload?.message || '') && (await balanceOf(H.id)) === 1, JSON.stringify(poor));

    // เจ้าของสิทธิ์ถาวร (A) ไม่ถูกหัก
    const hostA = await connect(port, tokenA); socks.push(hostA);
    hostA.emit('createRoom', { pid: `qa-ih-hostA-${rid}`, mode: 'blacksheep', clueRounds: 1, difficulty: 'hard' });
    const createdA = await race(hostA, ['roomCreated', 'gameError']);
    const r2 = await connect(port, await makeFiller('r2')); socks.push(r2); r2.emit('joinRoom', { code: createdA.payload.code, pid: `qa-ih-r2-${rid}` }); await race(r2, ['roomJoined']);
    const r3 = await connect(port, await makeFiller('r3')); socks.push(r3); r3.emit('joinRoom', { code: createdA.payload.code, pid: `qa-ih-r3-${rid}` }); await race(r3, ['roomJoined']);
    const balA = await balanceOf(A.id);
    const chargedA = race(hostA, ['hardModeCharged'], 1500);
    hostA.emit('startRound');
    const startedA = await race(hostA, ['gameStarted', 'gameError'], 6000);
    check('เจ้าของ hard_mode_unlock เริ่มเกมยากได้โดยไม่ถูกหัก', startedA.event === 'gameStarted' && (await chargedA).event === '__timeout' && (await balanceOf(A.id)) === balA, JSON.stringify(startedA.event));

    // ระดับมาตรฐานยังฟรี — ไม่มีการหักใด ๆ
    const hostS = await connect(port, tokenH); socks.push(hostS);
    hostS.emit('createRoom', { pid: `qa-ih-hostS-${rid}`, mode: 'blacksheep', clueRounds: 1 });
    const createdS = await race(hostS, ['roomCreated', 'gameError']);
    const s2 = await connect(port, await makeFiller('s2')); socks.push(s2); s2.emit('joinRoom', { code: createdS.payload.code, pid: `qa-ih-s2-${rid}` }); await race(s2, ['roomJoined']);
    const s3 = await connect(port, await makeFiller('s3')); socks.push(s3); s3.emit('joinRoom', { code: createdS.payload.code, pid: `qa-ih-s3-${rid}` }); await race(s3, ['roomJoined']);
    hostS.emit('startRound');
    const startedS = await race(hostS, ['gameStarted', 'gameError'], 6000);
    check('ระดับมาตรฐานเริ่มได้ด้วย 1 เหรียญ (ฟรี ไม่กั้นการเล่น)', startedS.event === 'gameStarted' && (await balanceOf(H.id)) === 1, JSON.stringify(startedS.event));

    // ── 5) T-804 · TP-804 (IT-9): ห้อง Hard — หัวห้องจ่ายคนเดียว · ราคามาจากแคตตาล็อกไม่ hard-code · guest หัวห้องจ่ายได้ ──
    console.log('\n[5] T-804 — หัวห้องจ่ายคนเดียว · ราคาจากแคตตาล็อก · guest หัวห้อง');
    // (ก) guest เป็นหัวห้อง Hard: จ่ายได้เพราะ hard_mode_pass.guest_allowed = true (IT-8) · ผู้เล่นอีกสองคนในห้องไม่ถูกหัก (TP-804 ข้อ 1 · 5)
    const guestFlag = (await query("select guest_allowed from item_catalog where code = 'hard_mode_pass'")).rows[0];
    check('fixture: hard_mode_pass.guest_allowed = true ในแคตตาล็อก (ไม่ได้ตั้งเอง — อ่านจากฐาน)', guestFlag?.guest_allowed === true, JSON.stringify(guestFlag));
    const gRow = (await query(
      "INSERT INTO users (account_kind, guest_device_hash, public_name) VALUES ('guest', $1, 'guest' || nextval('guest_name_seq')) RETURNING id",
      [`hash-items-g-${rid}`]
    )).rows[0];
    createdUserIds.push(gRow.id);
    const GU = await authService.resolveUserFromClaims({ sub: String(gRow.id), tv: 0 });
    await walletRepository.credit(GU.id, hardPrice * 2, 'admin_adjust', `qa-item-gu-${rid}`);
    const P2 = await authService.loginWithGoogle({ googleId: `qa-item-p2-${rid}`, email: `qa-item-p2-${rid}@example.test`, displayName: 'QA item p2' });
    const P3 = await authService.loginWithGoogle({ googleId: `qa-item-p3-${rid}`, email: `qa-item-p3-${rid}@example.test`, displayName: 'QA item p3' });
    createdUserIds.push(P2.id, P3.id);
    const gBefore = await balanceOf(GU.id);
    const p2Before = await balanceOf(P2.id);
    const p3Before = await balanceOf(P3.id);
    const gHost = await connect(port, signAuthToken(GU)); socks.push(gHost);
    gHost.emit('createRoom', { pid: `qa-ig-host-${rid}`, mode: 'blacksheep', clueRounds: 1, difficulty: 'hard' });
    const gCreated = await race(gHost, ['roomCreated', 'gameError']);
    check('guest สร้างห้อง Hard ได้ (payload.difficulty=hard)', gCreated.event === 'roomCreated' && gCreated.payload.difficulty === 'hard', JSON.stringify(gCreated));
    const gp2 = await connect(port, signAuthToken(P2)); socks.push(gp2);
    const gp3 = await connect(port, signAuthToken(P3)); socks.push(gp3);
    gp2.emit('joinRoom', { code: gCreated.payload.code, pid: `qa-ig-p2-${rid}` }); await race(gp2, ['roomJoined', 'gameError']);
    gp3.emit('joinRoom', { code: gCreated.payload.code, pid: `qa-ig-p3-${rid}` }); await race(gp3, ['roomJoined', 'gameError']);
    const gCharged = race(gHost, ['hardModeCharged'], 4000);
    const gStarted = race(gHost, ['gameStarted', 'gameError'], 6000);
    gHost.emit('startRound');
    const gc = await gCharged;
    const gs = await gStarted;
    check('guest หัวห้องเริ่มเกม Hard ได้ + ได้ hardModeCharged ตามราคาแคตตาล็อก', gs.event === 'gameStarted' && gc.event === 'hardModeCharged' && gc.payload.price === hardPrice && gc.payload.balance === gBefore - hardPrice, JSON.stringify([gc, gs.event]));
    check('ยอดของ guest หัวห้องลดลงเท่าราคาในแคตตาล็อก', (await balanceOf(GU.id)) === gBefore - hardPrice);
    check('ผู้เล่นอีกสองคนในห้องเล่น Hard ได้โดยไม่ถูกหักเหรียญ (หัวห้องจ่ายคนเดียว)', (await balanceOf(P2.id)) === p2Before && (await balanceOf(P3.id)) === p3Before
      && (await query("select count(*)::int c from coin_transactions where user_id = any($1::bigint[]) and reason = 'item_purchase'", [[P2.id, P3.id]])).rows[0].c === 0);

    // (ข) ราคาต้องมาจากแคตตาล็อก ไม่ hard-code (TP-804 ข้อ 2): ครอบ itemRepository.priceOf ชั่วคราวให้คืน 7 (ไม่แตะแถวจริงในฐานที่ใช้ร่วมกัน)
    // แล้วดูว่ายอดที่หักและ price ที่คืนเปลี่ยนตาม · ถ้า hardMode.js hard-code เลขราคา ข้อนี้จะแดง
    const hardMode = require(ROOT + '/server/src/game/hardMode');
    const PQ = await authService.loginWithGoogle({ googleId: `qa-item-pq-${rid}`, email: `qa-item-pq-${rid}@example.test`, displayName: 'QA item pq' });
    createdUserIds.push(PQ.id);
    await walletRepository.credit(PQ.id, 50, 'admin_adjust', `qa-item-pq-${rid}`);
    const pqBefore = await balanceOf(PQ.id);
    const fakeRoom = { difficulty: 'hard', mode: 'blacksheep', code: `QA${rid}`, playerCount: () => 3 };
    const realPriceOf = itemRepository.priceOf;
    let patched;
    try {
      itemRepository.priceOf = async (code, client) => (code === itemRepository.ITEM.HARD_MODE_PASS ? 7 : realPriceOf(code, client));
      patched = await hardMode.chargeHost(fakeRoom, PQ);
    } finally {
      itemRepository.priceOf = realPriceOf;
    }
    check('ราคาในแคตตาล็อกเปลี่ยน (จำลองเป็น 7) → หักตามนั้น ไม่ใช่เลขที่ฝังในโค้ด', patched.charged === true && patched.price === 7 && (await balanceOf(PQ.id)) === pqBefore - 7, JSON.stringify(patched));
    const normal = await hardMode.chargeHost(fakeRoom, PQ);
    check('ราคาจริงจากแคตตาล็อก (ไม่ครอบ) → หัก hard_mode_pass ตามแถวในฐาน', normal.charged === true && normal.price === hardPrice, JSON.stringify(normal));
    const std = await hardMode.chargeHost({ ...fakeRoom, difficulty: 'standard' }, PQ);
    check('ระดับมาตรฐานไม่หักเลย (3 โหมดและคลังคำเดิมยังฟรี)', std.charged === false);
    const fsx = require('fs');
    const hardSrc = fsx.readFileSync(ROOT + '/server/src/game/hardMode.js', 'utf8').split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
    check('[R] hardMode.js ไม่มีตัวเลขราคาฝังในโค้ด (amount/price เป็นตัวเลขตรง ๆ)', !/(amount|price)\s*[:=]\s*-?\d/.test(hardSrc));
  } finally {
    for (const s of socks) s.close();
    server.close();
    await sleep(300);
    console.log('\n[cleanup]');
    await cleanup();
    check('ลบข้อมูลทดสอบออกหมดแล้ว', (await query('select count(*)::int c from users where id = any($1::bigint[])', [createdUserIds])).rows[0].c === 0);
    if (tempRenameRow) {
      check('แถว rename_card ชั่วคราวถูกลบ', (await query("select count(*)::int c from item_catalog where code='rename_card'")).rows[0].c === 0);
    } else {
      // แถวจริง (ราคาที่ผู้ใช้เคาะแล้ว) ต้องไม่ถูกแตะ — นี่คือด่านกันถอยหลังของ Open Issue #25
      const real = await query("select price_coins from item_catalog where code='rename_card'");
      check('แถว rename_card จริงไม่ถูกลบและราคาไม่เปลี่ยน', real.rowCount === 1 && Number(real.rows[0].price_coins) === renamePrice, JSON.stringify(real.rows));
    }
    await closePool();
  }
  console.log(`\nรวม: ${pass} ผ่าน / ${fail} ไม่ผ่าน`);
  process.exit(fail === 0 ? 0 : 1);
})().catch(async (e) => {
  console.error('ล้มระหว่างเทสต์:', e);
  try { await cleanup(); await closePool(); } catch (_) { /* ไม่มีอะไรทำต่อ */ }
  process.exit(1);
});

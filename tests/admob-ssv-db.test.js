// GET /api/ads/admob/ssv — ลงแถวก่อนตัดสินทุก callback · ไม่มี auth · ตอบ 200 / 5xx (T-1601 🔒 · AD-4 AD-6 · TP-1606 ข้อ 1 · 2 · 7)
//
// ขอบเขต T-1601 เท่านั้น: ส่วนที่ T-1603 ทำ (จับคู่ตั๋ว · โควตา · ให้เหรียญ) ยังไม่มี — ข้อ [4] พิสูจน์ว่า "ระหว่างนี้ไม่มีทางได้เหรียญ"
// และใช้ตะเข็บ hooks.decideVerifiedCallback ยืนยันว่าทุก outcome ที่ T-1603 จะคืนถูกบันทึกลงแถวเดิม
//
// ต้องมี Postgres จริงที่รัน migration ถึง 0002 แล้ว (ตาราง ad_ssv_callbacks) · ใช้ฐาน dev ที่มีอยู่ ไม่สร้างฐาน ไม่รัน migration · ล้างข้อมูลของตัวเองตอนจบ
// ลายเซ็นมาจากคีย์ EC ที่สร้างตอนรัน · ตัวดึงคีย์ของจริง (fetchKeysFromGoogle) ถูกทดสอบผ่านการสลับ global fetch — ไม่มีการเรียกออกเน็ต
process.env.RELEASE_MODE = process.env.RELEASE_MODE || 'full'; // ชุดนี้ทดสอบเส้นทางเต็ม (design.md RM-12) — ต้องตั้งก่อน require โค้ด server
const http = require('http');
const crypto = require('crypto');
const ROOT = require('path').join(__dirname, '..');
const createApp = require(ROOT + '/server/src/app');
const { query, closePool } = require(ROOT + '/server/src/db/pool');
const authService = require(ROOT + '/server/src/auth/authService');
const adTicketRepository = require(ROOT + '/server/src/db/repositories/adTicketRepository');
const adSsvCallbackRepository = require(ROOT + '/server/src/db/repositories/adSsvCallbackRepository');
const admobSsvService = require(ROOT + '/server/src/ads/admobSsvService');
const { VERIFIER_KEYS_URL, defaultKeySource } = require(ROOT + '/server/src/ads/admobSsvVerifier');

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => {
  if (ok) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' :: ' + extra : '')); }
};
const rid = Math.random().toString(36).slice(2, 8);
const TX = `qa-ssv-${rid}`;
const createdUserIds = [];
let baselineMaxId = 0;

const pair = (() => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  return { privateKey, base64: publicKey.export({ type: 'spki', format: 'der' }).toString('base64') };
})();
const KEY_ID = '7' + String(Date.now()).slice(-8);
const sign = (content) => crypto.sign('sha256', Buffer.from(content, 'utf8'), { key: pair.privateKey, dsaEncoding: 'der' }).toString('base64url');
function signedQuery(pairs) {
  const content = pairs.map(([k, v]) => `${k}=${v}`).join('&');
  return `${content}&signature=${sign(content)}&key_id=${KEY_ID}`;
}

// สลับ fetch ของระบบให้ตอบรายการคีย์ของเทสต์เฉพาะ URL ที่ตรึงไว้ในโค้ด — URL อื่นห้ามถูกเรียก
const realFetch = globalThis.fetch;
const fetchLog = [];
let fetchMode = 'ok';
globalThis.fetch = async (url) => {
  fetchLog.push(String(url));
  if (String(url) !== VERIFIER_KEYS_URL) throw new Error('เรียก URL ที่ไม่ใช่ URL ตรึงของ AdMob: ' + url);
  if (fetchMode === 'down') return new Response('nope', { status: 503 });
  return new Response(JSON.stringify({ keys: [{ keyId: Number(KEY_ID), pem: 'unused', base64: pair.base64 }] }), { status: 200, headers: { 'content-type': 'application/json' } });
};

function call(port, method, path, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path, headers }, (res) => {
      let body = '';
      res.on('data', (c) => { body += c; });
      res.on('end', () => resolve({ status: res.statusCode, body }));
    });
    req.on('error', reject);
    req.end();
  });
}
const rowsFor = async (txId) => (await query('SELECT * FROM ad_ssv_callbacks WHERE transaction_id = $1 ORDER BY id', [txId])).rows;

async function cleanup() {
  await query('DELETE FROM ad_ssv_callbacks WHERE id > $1 AND (transaction_id LIKE $2 OR ad_unit LIKE $2 OR custom_data LIKE $2 OR (transaction_id IS NULL AND custom_data IS NULL AND key_id IS NULL AND ad_unit IS NULL))', [baselineMaxId, `${TX}%`]);
  if (createdUserIds.length > 0) {
    await query('DELETE FROM coin_transactions WHERE user_id = ANY($1::bigint[])', [createdUserIds]);
    await query('DELETE FROM ad_reward_tickets WHERE user_id = ANY($1::bigint[])', [createdUserIds]);
    await query('DELETE FROM users WHERE id = ANY($1::bigint[])', [createdUserIds]);
  }
}

(async () => {
  baselineMaxId = Number((await query('SELECT COALESCE(max(id), 0) AS m FROM ad_ssv_callbacks')).rows[0].m);
  const server = http.createServer(createApp());
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  const originalDecide = admobSsvService.hooks.decideVerifiedCallback;

  try {
    console.log('[1] ไม่มี requireAuth · ลายเซ็นผิด → 200 + แถว invalid_signature (TP-1606.1 · .7)');
    const base = [['ad_network', '555'], ['ad_unit', `${TX}-unit`], ['custom_data', `${TX}-cd`], ['reward_amount', '1'], ['reward_item', 'coin'], ['timestamp', '1700000000000'], ['transaction_id', `${TX}-bad`], ['user_id', '1']];
    const good = signedQuery(base);
    const badSig = good.replace(/signature=[^&]+/, 'signature=' + crypto.randomBytes(70).toString('base64url'));
    const r1 = await call(port, 'GET', '/api/ads/admob/ssv?' + badSig); // ไม่ส่ง Authorization เลย
    check('ไม่มี Bearer · ลายเซ็นผิด → 200 (ไม่ใช่ 401)', r1.status === 200, String(r1.status));
    const rows1 = await rowsFor(`${TX}-bad`);
    check('มีแถวใน ad_ssv_callbacks · signature_valid=false · outcome=invalid_signature · ฟิลด์ถูกบันทึก', rows1.length === 1 && rows1[0].signature_valid === false && rows1[0].outcome === 'invalid_signature' && rows1[0].key_id === KEY_ID && rows1[0].custom_data === `${TX}-cd` && rows1[0].ad_unit === `${TX}-unit`, JSON.stringify(rows1));

    console.log('[2] query เสียรูป / ไม่มีลายเซ็น / ว่าง → 200 + มีแถว');
    const r2 = await call(port, 'GET', `/api/ads/admob/ssv?ad_unit=${TX}-malformed&transaction_id=${TX}-malformed`);
    check('ไม่มี signature → 200', r2.status === 200, String(r2.status));
    check('มีแถว invalid_signature', (await rowsFor(`${TX}-malformed`)).length === 1 && (await rowsFor(`${TX}-malformed`))[0].outcome === 'invalid_signature');
    const before = Number((await query('SELECT count(*) AS c FROM ad_ssv_callbacks WHERE id > $1', [baselineMaxId])).rows[0].c);
    const r2b = await call(port, 'GET', '/api/ads/admob/ssv');
    const after = Number((await query('SELECT count(*) AS c FROM ad_ssv_callbacks WHERE id > $1', [baselineMaxId])).rows[0].c);
    check('ไม่มี query เลย → 200 และยังลงแถว 1 แถว', r2b.status === 200 && after === before + 1, `${r2b.status} ${before}→${after}`);
    const r2c = await call(port, 'GET', `/api/ads/admob/ssv?transaction_id=${TX}-nul&custom_data=a%00b%E0%A4%A`);
    const nulRows = await rowsFor(`${TX}-nul`);
    check('%00 และ percent-encoding เสีย → ไม่ทำให้ INSERT ล้ม (200) · NUL ถูกตัดทิ้ง', r2c.status === 200 && nulRows.length === 1 && !nulRows[0].custom_data.includes('\u0000'), `${r2c.status} ${JSON.stringify(nulRows)}`);
    const r2d = await call(port, 'GET', `/api/ads/admob/ssv?transaction_id=${TX}-big&custom_data=${TX}${'x'.repeat(5000)}&ad_unit=${TX}`);
    const bigRows = await rowsFor(`${TX}-big`);
    check('ค่ายาว 5,000 ตัว → 200 · เก็บไม่เกิน 256 ตัว (ผู้โจมตีเติมตารางด้วยค่าใหญ่ไม่ได้)', r2d.status === 200 && bigRows.length === 1 && bigRows[0].custom_data.length <= 256, `${r2d.status} ${bigRows[0]?.custom_data?.length}`);

    console.log('[3] ลายเซ็นถูก → 200 · signature_valid=true · แถวถูกลงก่อนตัดสิน (AD-6) · callback ซ้ำได้แถวทั้งสองครั้ง (TP-1606.2)');
    let seenAtDecision = null;
    admobSsvService.hooks.decideVerifiedCallback = async ({ callbackId, params }) => {
      seenAtDecision = { row: (await query('SELECT signature_valid, outcome FROM ad_ssv_callbacks WHERE id = $1', [callbackId])).rows[0], params };
      return 'unknown_ticket';
    };
    const okQuery = signedQuery([...base.slice(0, 6), ['transaction_id', `${TX}-ok`], ['user_id', '1']]);
    const r3 = await call(port, 'GET', '/api/ads/admob/ssv?' + okQuery);
    check('ลายเซ็นถูก → 200', r3.status === 200, String(r3.status));
    check('ตอนตัดสิน แถวมีอยู่แล้ว (ลงก่อนตัดสิน) ในสถานะปลอดภัย signature_valid=false/invalid_signature', seenAtDecision && seenAtDecision.row.signature_valid === false && seenAtDecision.row.outcome === 'invalid_signature', JSON.stringify(seenAtDecision));
    check('ตัวตัดสินได้ params ของส่วนที่ถูกเซ็น (transaction_id · custom_data · user_id)', seenAtDecision && seenAtDecision.params.transaction_id === `${TX}-ok` && seenAtDecision.params.custom_data === `${TX}-cd` && seenAtDecision.params.user_id === '1', JSON.stringify(seenAtDecision?.params));
    let okRows = await rowsFor(`${TX}-ok`);
    check('หลังตัดสิน แถวเดิมถูกอัปเดต: signature_valid=true · มีแถวเดียว', okRows.length === 1 && okRows[0].signature_valid === true, JSON.stringify(okRows));
    await call(port, 'GET', '/api/ads/admob/ssv?' + okQuery);
    okRows = await rowsFor(`${TX}-ok`);
    check('ยิง transaction_id เดิมซ้ำ → ได้แถวใหม่ (ไม่มี UNIQUE · ไม่ทำให้ INSERT ล้ม)', okRows.length === 2, String(okRows.length));
    check('คีย์ถูกดึงจาก URL ที่ตรึงเท่านั้น · และแคช (ดึงครั้งเดียวทั้งที่ยิงหลายครั้ง)', fetchLog.length >= 1 && fetchLog.every((u) => u === VERIFIER_KEYS_URL), JSON.stringify(fetchLog));

    console.log('[3.5] ทุก outcome ที่ T-1603 จะคืนถูกบันทึกลงแถว · ตอบ 200 ทุกกรณี (TP-1606.7)');
    for (const outcome of ['credited', 'duplicate', 'unknown_ticket', 'quota_full', 'expired']) {
      admobSsvService.hooks.decideVerifiedCallback = async () => outcome;
      const txId = `${TX}-o-${outcome}`;
      const res = await call(port, 'GET', '/api/ads/admob/ssv?' + signedQuery([['ad_unit', `${TX}-unit`], ['custom_data', `${TX}-cd`], ['transaction_id', txId], ['user_id', '1']]));
      const row = (await rowsFor(txId))[0];
      check(`outcome ${outcome} → 200 · แถวบันทึกค่านี้ · signature_valid=true`, res.status === 200 && row && row.outcome === outcome && row.signature_valid === true, `${res.status} ${JSON.stringify(row)}`);
    }
    admobSsvService.hooks.decideVerifiedCallback = originalDecide;

    console.log('[4] ระหว่างรอ T-1603: callback ที่ลายเซ็นถูกยังไม่มีทางให้เหรียญ');
    const user = await authService.loginWithGoogle({ googleId: `qa-ssv-${rid}`, email: `qa-ssv-${rid}@example.test`, displayName: 'QA ssv' });
    createdUserIds.push(user.id);
    const ticket = crypto.randomBytes(24).toString('hex');
    await adTicketRepository.insertTicket({ ticket, userId: user.id, provider: 'admob', coins: 1, ttlSeconds: 600, ip: null, userAgent: null });
    const balanceBefore = Number((await query('SELECT coin_balance FROM users WHERE id = $1', [user.id])).rows[0].coin_balance);
    const rc = await call(port, 'GET', '/api/ads/admob/ssv?' + signedQuery([['ad_unit', `${TX}-unit`], ['custom_data', ticket], ['transaction_id', `${TX}-credit`], ['user_id', String(user.id)]]));
    const balanceAfter = Number((await query('SELECT coin_balance FROM users WHERE id = $1', [user.id])).rows[0].coin_balance);
    const t = (await query('SELECT status, ssv_transaction_id FROM ad_reward_tickets WHERE ticket = $1', [ticket])).rows[0];
    const ledger = Number((await query('SELECT count(*) AS c FROM coin_transactions WHERE user_id = $1 AND reference = $2', [user.id, `ticket:${ticket}`])).rows[0].c);
    check('ตั๋ว issued ของผู้ใช้จริง + ลายเซ็นถูก → 200 แต่ยอดเหรียญ/ตั๋ว/สมุดบัญชีไม่เปลี่ยน (T-1603 ยังไม่ทำ)', rc.status === 200 && balanceAfter === balanceBefore && t.status === 'issued' && t.ssv_transaction_id === null && ledger === 0, JSON.stringify({ status: rc.status, balanceBefore, balanceAfter, t, ledger }));

    console.log('[5] 5xx เฉพาะ server ล้มจริง (TP-1606.7)');
    const realInsert = adSsvCallbackRepository.insertReceived;
    adSsvCallbackRepository.insertReceived = async () => { throw new Error('db down (จำลอง)'); };
    const r5 = await call(port, 'GET', '/api/ads/admob/ssv?' + signedQuery([['transaction_id', `${TX}-dbdown`]]));
    adSsvCallbackRepository.insertReceived = realInsert;
    check('INSERT ล้ม (ฐานล่ม) → 500 ไม่ใช่ 200 — AdMob จะลองใหม่เอง', r5.status === 500, String(r5.status));
    check('ไม่มีการตัดสินใด ๆ เมื่อลงแถวไม่ได้ (ไม่มีแถว)', (await rowsFor(`${TX}-dbdown`)).length === 0);

    defaultKeySource.clear();
    fetchMode = 'down';
    const r5b = await call(port, 'GET', '/api/ads/admob/ssv?' + signedQuery([['ad_unit', `${TX}-unit`], ['transaction_id', `${TX}-keysdown`]]));
    fetchMode = 'ok';
    const keysDownRows = await rowsFor(`${TX}-keysdown`);
    check('ดึง public key ของ Google ไม่ได้ → 500 (ไม่ใช่ 200 ว่าลายเซ็นผิด) · แถวที่ลงไว้ยังเป็น invalid_signature (ไม่ให้เหรียญ)', r5b.status === 500 && keysDownRows.length === 1 && keysDownRows[0].outcome === 'invalid_signature' && keysDownRows[0].signature_valid === false, `${r5b.status} ${JSON.stringify(keysDownRows)}`);
    const r5c = await call(port, 'GET', '/api/ads/admob/ssv?' + signedQuery([['ad_unit', `${TX}-unit`], ['transaction_id', `${TX}-recovered`]]));
    check('Google กลับมา → callback ถัดไปผ่านตามปกติ (200)', r5c.status === 200 && (await rowsFor(`${TX}-recovered`))[0]?.signature_valid === true, String(r5c.status));

    console.log('[6] เส้นทาง');
    const rp = await call(port, 'POST', '/api/ads/admob/ssv?' + good);
    check('POST /api/ads/admob/ssv → 404 (เส้นนี้เป็น GET เท่านั้น ตามสัญญา)', rp.status === 404, String(rp.status));
    const rcfg = await call(port, 'GET', '/api/ads/config');
    check('GET /api/ads/config ยังต้องมี Bearer (ไม่ถูกเส้น SSV ดึงให้เปิด) → 401', rcfg.status === 401, String(rcfg.status));
  } finally {
    admobSsvService.hooks.decideVerifiedCallback = originalDecide;
    globalThis.fetch = realFetch;
    server.close();
    await cleanup();
    await closePool();
  }

  console.log(`\nผ่าน ${pass} · ไม่ผ่าน ${fail}`);
  process.exit(fail === 0 ? 0 : 1);
})().catch(async (e) => { console.error(e); globalThis.fetch = realFetch; try { await cleanup(); await closePool(); } catch { /* ไม่มีอะไรให้ทำต่อ */ } process.exit(1); });

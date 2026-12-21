// Heads Up ในโหมด beta — หมวดที่ยังไม่ซื้อแสดงแบบล็อก เล่นไม่ได้ · deckToken · POST /api/headsup/finish (T-2721 🔒 · T-2724 🔒 · design.md §3.17 RM-19 · RM-3 · RM-4 · RM-17 · U-46 · ขอบบน issuedAt + seconds + 3600 · newlyGranted)
//
// ต้องมี Postgres จริง (migration ถึง 0003 + seed) · รันทั้ง RELEASE_MODE=full และ beta (run.js รันให้ทั้งสองโหมด):
//   beta = หมวดที่ต้องซื้ออยู่ในรายการแบบ owned:false ไม่มีราคา · /finish แจกกรอบ · full = เหมือนกันแต่มีราคา · /finish ตรวจแล้วคืน granted:false
// ข้อมูลทดสอบสร้างเองด้วยรหัสสุ่ม (qa-hf-<สุ่ม>) แล้วล้างตอนจบ — ไม่แตะแถวเดิม
// เวลาเดินหน้าด้วยการเลื่อน Date.now ของ process นี้ (server รันใน process เดียวกัน) — ไม่ต้องรอจริง
process.env.RELEASE_MODE = process.env.RELEASE_MODE || 'full';
const http = require('http');
const ROOT = require('path').join(__dirname, '..');
const createApp = require(ROOT + '/server/src/app');
const { env } = require(ROOT + '/server/src/config/env');
const { releaseMode } = require(ROOT + '/server/src/config/features');
const { query, closePool } = require(ROOT + '/server/src/db/pool');
const authService = require(ROOT + '/server/src/auth/authService');
const { signAuthToken } = require(ROOT + '/server/src/auth/tokens');
const frameRepository = require(ROOT + '/server/src/db/repositories/frameRepository');
const statsRepository = require(ROOT + '/server/src/db/repositories/statsRepository');


const beta = releaseMode === 'beta';
let pass = 0, fail = 0;
const check = (name, ok, extra = '') => {
  if (ok) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' :: ' + extra : '')); }
};
const section = (t) => console.log('\n' + t);
const rid = Math.random().toString(36).slice(2, 8);
if (!env.adminKey) env.adminKey = ['changeme', 'test', 'admin', rid, 'x'.repeat(12)].join('-'); // ค่าทดสอบสร้างตอนรัน
const ADMIN = { 'x-admin-key': env.adminKey };
const createdUserIds = [];
const createdEntityIds = [];
const createdCodes = [];

const realNow = Date.now;
let skewSec = 0;
Date.now = () => realNow() + skewSec * 1000; // เลื่อนนาฬิกาของ process นี้ (server + เทสต์ใช้ร่วมกัน)
const sec = () => Math.floor(Date.now() / 1000);

async function api(port, method, p, body, token, headers = {}) {
  const res = await fetch(`http://127.0.0.1:${port}${p}`, {
    method, headers: { 'content-type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}

async function cleanup() {
  skewSec = 0;
  for (const code of createdCodes) await query('DELETE FROM user_items WHERE item_code = $1', [`headsup_cat_${code}`]);
  if (createdCodes.length) {
    await query('DELETE FROM headsup_categories WHERE code = ANY($1::text[])', [createdCodes]);
    await query('DELETE FROM item_catalog WHERE code = ANY($1::text[])', [createdCodes.map((c) => `headsup_cat_${c}`)]);
  }
  if (createdUserIds.length) {
    await query('DELETE FROM user_frames WHERE user_id = ANY($1::bigint[])', [createdUserIds]);
    await query('DELETE FROM coin_transactions WHERE user_id = ANY($1::bigint[])', [createdUserIds]);
    await query('DELETE FROM users WHERE id = ANY($1::bigint[])', [createdUserIds]);
  }
  if (createdEntityIds.length) await query('DELETE FROM entities WHERE id = ANY($1::int[])', [createdEntityIds]);
}

(async () => {
  const server = http.createServer(createApp());
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const call = (method, p, body, token, headers) => api(port, method, p, body, token, headers);
  const framesOf = async (id) => (await query('SELECT frame_code, source FROM user_frames WHERE user_id = $1 ORDER BY frame_code', [id])).rows;
  const equippedOf = async (id) => (await query('SELECT equipped_frame_code FROM users WHERE id = $1', [id])).rows[0].equipped_frame_code;
  const gamesCount = async () => (await query('SELECT count(*)::int c FROM games')).rows[0].c;
  const member = async (tag) => {
    const u = await authService.loginWithGoogle({ googleId: `qa-hf-${tag}-${rid}`, email: `qa-hf-${tag}-${rid}@example.test`, displayName: `QA hf ${tag}` });
    createdUserIds.push(u.id);
    return { id: u.id, token: signAuthToken(u) };
  };
  const guest = async (tag) => {
    const { rows } = await query("INSERT INTO users (account_kind, guest_device_hash, public_name) VALUES ('guest', $1, 'guest' || nextval('guest_name_seq')) RETURNING id", [`hash-hf-${tag}-${rid}`]);
    createdUserIds.push(rows[0].id);
    const u = await authService.resolveUserFromClaims({ sub: String(rows[0].id), tv: 0 });
    return { id: rows[0].id, token: signAuthToken(u) };
  };
  try {
    // นักเตะทดสอบ 3 คน · หมวดฟรี 2 คน (ไม่พอ count เริ่มต้น 40) · หมวดที่ต้องซื้อ 3 คน
    for (let i = 1; i <= 3; i++) {
      const r = await query("INSERT INTO entities (entity_type, name_en, name_th, category) VALUES ('player', $1, $2, 'qa') RETURNING id", [`QA HF ${rid} ${i}`, `คิวเอเอชเอฟ ${rid} ${i}`]);
      createdEntityIds.push(r.rows[0].id);
    }
    const freeCode = `qahff${rid}`;
    const paidCode = `qahfp${rid}`;
    createdCodes.push(freeCode, paidCode);
    const mkFree = await call('POST', '/api/headsup/admin/categories', { code: freeCode, nameTh: 'หมวดฟรี HF', isFree: true, entityIds: createdEntityIds.slice(0, 2) }, undefined, ADMIN);
    const mkPaid = await call('POST', '/api/headsup/admin/categories', { code: paidCode, nameTh: 'หมวดซื้อ HF', isFree: false, priceCoins: 50, entityIds: createdEntityIds }, undefined, ADMIN);
    check('เตรียมข้อมูล: แอดมินสร้างหมวดฟรี + หมวดที่ต้องซื้อได้ (ใช้ได้ทั้งสองโหมด)', mkFree.status === 201 && mkPaid.status === 201, JSON.stringify([mkFree.body, mkPaid.body]));

    const G = await guest('g');
    const M = await member('m');

    section(`1. หมวดและชุดการ์ด (โหมด ${releaseMode})`);
    const noTok = await call('GET', '/api/headsup/categories');
    check('ไม่มี token → /categories · /deck · /finish ได้ 401', noTok.status === 401 && (await call('POST', '/api/headsup/deck', { categories: [freeCode], seconds: 30 })).status === 401 && (await call('POST', '/api/headsup/finish', { deckToken: 'x' })).status === 401);
    const gList = await call('GET', '/api/headsup/categories', undefined, G.token);
    check('guest เรียก /categories ได้ 200 และเห็นหมวดฟรี owned=true ไม่มีราคา', gList.status === 200 && gList.body.categories.find((c) => c.code === freeCode)?.owned === true && gList.body.categories.find((c) => c.code === freeCode)?.priceCoins === null, JSON.stringify(gList.body));
    const paidInList = gList.body.categories.find((c) => c.code === paidCode);
    if (beta) {
      check('beta: หมวดที่ต้องซื้ออยู่ในรายการแบบล็อก (owned=false) และไม่มีราคา', paidInList?.owned === false && paidInList?.priceCoins === null, JSON.stringify(paidInList));
      const d = await call('POST', '/api/headsup/deck', { categories: [paidCode], count: 10, seconds: 30 }, G.token);
      check('beta: guest ขอชุดของหมวดที่ล็อก → 403 ไม่มีการ์ด ไม่มี deckToken', d.status === 403 && !d.body.players && !d.body.deckToken, JSON.stringify(d.body));
      await query("INSERT INTO user_items (user_id, item_code, qty) VALUES ($1, $2, 1)", [M.id, `headsup_cat_${paidCode}`]);
      const mList = await call('GET', '/api/headsup/categories', undefined, M.token);
      const own = await call('POST', '/api/headsup/deck', { categories: [paidCode], count: 10, seconds: 30 }, M.token);
      check('beta: คนที่ถือสิทธิ์อยู่แล้วเห็น owned=true และเล่นได้ · guest คนอื่นยังล็อก', mList.body.categories.find((c) => c.code === paidCode)?.owned === true && own.status === 200 && own.body.players.length > 0, JSON.stringify(own.body));
    } else {
      check('full: หมวดที่ต้องซื้อยังเห็นพร้อมราคา (ไม่เปลี่ยนจากเดิม)', paidInList?.priceCoins === 50 && paidInList?.owned === false, JSON.stringify(paidInList));
      const d = await call('POST', '/api/headsup/deck', { categories: [paidCode], seconds: 30 }, G.token);
      check('full: guest ขอชุดของหมวดที่ยังไม่ปลดล็อค → 403 ตามเดิม', d.status === 403 && !d.body.players);
    }
    const two = await call('POST', '/api/headsup/deck', { categories: [freeCode, paidCode], seconds: 30 }, G.token);
    check('ส่งมาเกิน 1 หมวด → 400 ไม่มีการ์ด (เล่นได้ครั้งละหมวดเดียว)', two.status === 400 && !two.body.players && !two.body.deckToken, JSON.stringify(two.body));
    const gDeck = await call('POST', '/api/headsup/deck', { categories: [freeCode], count: 10, seconds: 30 }, G.token);
    check('guest ขอชุดจากหมวดฟรีได้ 200 (ได้ 2 ใบตามที่มี) พร้อม deckToken', gDeck.status === 200 && gDeck.body.players.length === 2 && typeof gDeck.body.deckToken === 'string', JSON.stringify(gDeck.body));
    for (const bad of [{ seconds: 45 }, {}, { seconds: '30' }, { seconds: null }, { seconds: 0 }]) {
      const r = await call('POST', '/api/headsup/deck', { categories: [freeCode], ...bad }, G.token);
      check(`seconds = ${JSON.stringify(bad.seconds)} (${'seconds' in bad ? 'ค่าที่ไม่ใช่ 30/60/90' : 'ไม่ส่ง'}) → 400 ไม่มีการ์ด`, r.status === 400 && !r.body.players && !r.body.deckToken);
    }
    const tp = gDeck.body.deckToken.split('.');
    check('deckToken = hd1.<userId>.<issuedAt>.<seconds>.<minSec>.<mac> ของผู้เรียก · minSec คำนวณฝั่ง server', tp.length === 6 && tp[0] === 'hd1' && tp[1] === String(G.id) && Number(tp[3]) === 30 && Math.abs(Number(tp[2]) - sec()) <= 2, gDeck.body.deckToken);
    check('ชุดสั้นเพราะหมวดมีรายชื่อไม่พอ (ได้ 2 จาก 10) → minSec = 5 (พื้น)', Number(tp[4]) === 5, tp[4]);
    const one = await call('POST', '/api/headsup/deck', { categories: [freeCode], count: 1, seconds: 60 }, G.token);
    check('ขอ count: 1 (ผู้เรียกขอน้อยเอง) → minSec = seconds เต็ม ไม่ใช่เวลาสั้น (U-46)', one.status === 200 && one.body.players.length === 1 && one.body.deckToken.split('.')[4] === '60', JSON.stringify(one.body));
    const full2 = await call('POST', '/api/headsup/deck', { categories: [freeCode], count: 2, seconds: 90 }, G.token);
    check('ขอ count เท่าที่ได้ครบ (2 จาก 2) → minSec = seconds', full2.body.deckToken.split('.')[4] === '90');

    section(`2. POST /finish — ไม่ผ่าน → 400 ข้อความกลาง ไม่แจก (โหมด ${releaseMode})`);
    const U = await member('u'); // บัญชีสำหรับเคสไม่ผ่าน — ต้องไม่มีแถว user_frames เลยตลอดหมวดนี้
    const U2 = await member('u2');
    const gamesBefore = await gamesCount();
    const issued = async (who, count, seconds) => (await call('POST', '/api/headsup/deck', { categories: [freeCode], count, seconds }, who.token)).body.deckToken;
    const verdicts = [];
    const finishBad = async (name, t, who = U) => {
      const r = await call('POST', '/api/headsup/finish', { deckToken: t }, who.token);
      verdicts.push(JSON.stringify(r.body));
      check(`${name} → 400 ไม่แจกกรอบ`, r.status === 400 && r.body.granted === undefined && (await framesOf(U.id)).length === 0 && (await framesOf(U2.id)).length === 0, `${r.status} ${JSON.stringify(r.body)}`);
    };
    const tEarly = await issued(U, 1, 30); // count: 1 → minSec = 30
    await finishBad('ขอ count: 1 แล้วเรียก /finish ทันที (ช่องโหว่ U-46)', tEarly);
    skewSec = 10;
    await finishBad('/finish ก่อนครบ minSec (ผ่านไป 10 จาก 30 วินาที)', tEarly);
    skewSec = 0;
    const tShort = await issued(U, 40, 60); // หมวดมีแค่ 2 ใบ → minSec = 5
    await finishBad('หมวดสั้น (minSec = 5) แต่เรียกทันที (< 5 − 3 วินาที)', tShort);
    skewSec = 30 + 3600 + 5;
    await finishBad('หลังขอบบน (seconds + 3600 ผ่านไปแล้ว · T-2724)', tEarly);
    skewSec = 30 + 3600 + 1;
    await finishBad('เกินขอบบนแค่ 1 วินาที (seconds + 3601) → 400 ไม่มีแถว user_frames', tEarly);
    skewSec = 0;
    const tGood = await issued(U, 1, 30);
    skewSec = 40;
    const flipped = tGood.slice(0, -1) + (tGood.endsWith('A') ? 'B' : 'A');
    await finishBad('mac ผิด', flipped);
    await finishBad('token ของบัญชีอื่น (ผู้เรียกไม่ใช่เจ้าของ token)', tGood, U2);
    const p = tGood.split('.');
    p[4] = '5';
    await finishBad('แก้ minSec ให้สั้นลงโดยไม่มี mac ใหม่', p.join('.'));
    await finishBad('deckToken ไม่ส่ง / ไม่ใช่ข้อความ / ขยะ', undefined);
    await finishBad('deckToken เป็นตัวเลข', 12345, U);
    await finishBad('deckToken ขยะ', 'hd1.x', U);
    const noBody = await call('POST', '/api/headsup/finish', undefined, U.token);
    check('ไม่ส่ง body → 400', noBody.status === 400 && (await framesOf(U.id)).length === 0);
    check('ทุกเคสไม่ผ่านตอบข้อความเดียวกัน ไม่บอกว่าตกข้อไหน', new Set(verdicts).size === 1 && !/mac|minSec|หมดเวลา|เร็ว|บัญชี/i.test(verdicts[0]), verdicts[0]);
    check('ไม่มีแถวใหม่ใน games · ตัวเลขของ dashboard (เกมต่อวัน · รวม) ไม่ขยับ', (await gamesCount()) === gamesBefore);
    skewSec = 0;

    section(`3. POST /finish — ผ่าน (โหมด ${releaseMode})`);
    const stats0 = JSON.stringify([await statsRepository.gamesPerDay(7), await statsRepository.gameTotals()]);
    const coins0 = (await query('SELECT coin_balance FROM users WHERE id = $1', [G.id])).rows[0].coin_balance;
    const tG = await issued(G, 10, 30); // ได้ 2 ใบจาก 10 → minSec = 5
    skewSec = 6;
    const okG = await call('POST', '/api/headsup/finish', { deckToken: tG }, G.token);
    if (beta) {
      check('beta: guest เล่นจบครั้งแรก → 200 { granted: true, newlyGranted: true } และได้กรอบ beta_tester (source event)', okG.status === 200 && okG.body.granted === true && okG.body.newlyGranted === true && JSON.stringify(await framesOf(G.id)) === JSON.stringify([{ frame_code: 'beta_tester', source: 'event' }]), JSON.stringify([okG.body, await framesOf(G.id)]));
      check('beta: guest ถูกใส่กรอบให้อัตโนมัติ (equipped_frame_code = beta_tester)', (await equippedOf(G.id)) === 'beta_tester');
      const again = await call('POST', '/api/headsup/finish', { deckToken: tG }, G.token);
      check('ส่งซ้ำด้วย token เดิม → 200 { granted: true, newlyGranted: false } ไม่มีแถวเพิ่ม (PK ของ user_frames)', again.status === 200 && again.body.granted === true && again.body.newlyGranted === false && (await framesOf(G.id)).length === 1, JSON.stringify(again.body));
      const tG2 = await issued(G, 1, 30);
      skewSec = 40;
      const second = await call('POST', '/api/headsup/finish', { deckToken: tG2 }, G.token);
      check('เกมที่สอง (ขอชุดใหม่ ได้ token ใหม่) → newlyGranted: false (ได้แล้วครั้งก่อน) ไม่มีแถวเพิ่ม', second.status === 200 && second.body.granted === true && second.body.newlyGranted === false && (await framesOf(G.id)).length === 1, JSON.stringify(second.body));
      skewSec = 6;
      const tM = await issued(M, 1, 30);
      skewSec = 40;
      const okM = await call('POST', '/api/headsup/finish', { deckToken: tM }, M.token);
      check('beta: สมาชิกเล่นจบ → ได้กรอบ (newlyGranted: true) แต่ไม่ถูกใส่ให้อัตโนมัติ (สมาชิกเลือกเอง)', okM.status === 200 && okM.body.granted === true && okM.body.newlyGranted === true && (await framesOf(M.id)).length === 1 && (await equippedOf(M.id)) === null, JSON.stringify(okM.body));
      skewSec = 0;
      const tL = await issued(U, 1, 30);
      skewSec = 30 + 600 + 5;
      const late = await call('POST', '/api/headsup/finish', { deckToken: tL }, U.token);
      check('จบหลังเกิน 10 นาทีแต่ไม่เกิน 3600 (seconds + 605) → ได้กรอบ newlyGranted: true (T-2724 · ขอบเดิม 600 ไม่ใช่ขอบแล้ว)', late.status === 200 && late.body.granted === true && late.body.newlyGranted === true && (await framesOf(U.id)).length === 1, JSON.stringify(late.body));
      skewSec = 0;
      const X = await member('x');
      const tX = await issued(X, 1, 30);
      skewSec = 30 + 3600;
      const edge = await call('POST', '/api/headsup/finish', { deckToken: tX }, X.token);
      check('ขอบบนพอดี (seconds + 3600) → ยังผ่าน ได้กรอบ', edge.status === 200 && edge.body.granted === true && edge.body.newlyGranted === true && (await framesOf(X.id)).length === 1, JSON.stringify(edge.body));
      skewSec = 0;
      const Y = await member('y');
      const tY = await issued(Y, 1, 30);
      skewSec = 30 + 3600 + 1;
      const over = await call('POST', '/api/headsup/finish', { deckToken: tY }, Y.token);
      check('เกินขอบบน 1 วินาที (seconds + 3601) → 400 ข้อความกลาง ไม่มีแถว user_frames', over.status === 400 && over.body.granted === undefined && over.body.newlyGranted === undefined && (await framesOf(Y.id)).length === 0, JSON.stringify(over.body));
      skewSec = 0;
      const eventRows = (await query("SELECT count(*)::int c FROM user_frames WHERE user_id = ANY($1::bigint[]) AND source <> 'event'", [createdUserIds])).rows[0].c;
      check('กรอบที่แจกเป็น source = event ทั้งหมด (ไม่แตะเหรียญ ไม่มีแถว purchase)', eventRows === 0 && (await query('SELECT coin_balance FROM users WHERE id = $1', [G.id])).rows[0].coin_balance === coins0);
    } else {
      check('full: เล่นจบ → 200 { granted: false, newlyGranted: false } (betaFrame ปิด) ไม่มีแถว user_frames', okG.status === 200 && okG.body.granted === false && okG.body.newlyGranted === false && (await framesOf(G.id)).length === 0, JSON.stringify(okG.body));
      const badFull = await call('POST', '/api/headsup/finish', { deckToken: tEarly }, U.token);
      check('full: token ที่ไม่ผ่านยังได้ 400 (ตรวจก่อน แล้วค่อยดู betaFrame)', badFull.status === 400);
    }
    skewSec = 0;
    check('ไม่มีแถวใหม่ใน games · dashboard ไม่ขยับ · เหรียญไม่ขยับ (ไม่บันทึกผลเกม · ไม่มีคะแนน)', (await gamesCount()) === gamesBefore && JSON.stringify([await statsRepository.gamesPerDay(7), await statsRepository.gameTotals()]) === stats0 && (await query('SELECT coin_balance FROM users WHERE id = $1', [G.id])).rows[0].coin_balance === coins0);

    if (beta) {
      section('4. แจกล้ม → 500 ข้อความกลาง · ลองซ้ำด้วย token เดิมได้ · ไม่ทำให้ server ล้ม');
      const R = await guest('r');
      const tR = await issued(R, 1, 30);
      skewSec = 40;
      const real = frameRepository.grantEventFrame;
      let calls = 0;
      frameRepository.grantEventFrame = async () => { calls += 1; throw new Error('db down: leak-marker-xyz'); };
      const failed = await call('POST', '/api/headsup/finish', { deckToken: tR }, R.token);
      frameRepository.grantEventFrame = real;
      check('ตรวจผ่านแต่แจกล้ม → 500 "บันทึกกรอบไม่สำเร็จ ลองใหม่" ไม่ใช่ 400 · ไม่รั่วรายละเอียดข้อผิดพลาด', failed.status === 500 && failed.body.error === 'บันทึกกรอบไม่สำเร็จ ลองใหม่' && !JSON.stringify(failed.body).includes('leak-marker') && calls === 1, JSON.stringify(failed.body));
      check('แจกล้ม → ไม่มี granted/newlyGranted ในคำตอบ', failed.body.granted === undefined && failed.body.newlyGranted === undefined);
      check('ล้มแล้วไม่มีแถวกรอบ · server ยังตอบได้', (await framesOf(R.id)).length === 0 && (await call('GET', '/api/headsup/categories', undefined, R.token)).status === 200);
      const retry = await call('POST', '/api/headsup/finish', { deckToken: tR }, R.token);
      check('ลองซ้ำด้วย token เดิม (ฐานกลับมา) → 200 ได้กรอบ · newlyGranted: true (ครั้งแรกจริงเพราะรอบก่อนล้ม)', retry.status === 200 && retry.body.granted === true && retry.body.newlyGranted === true && (await framesOf(R.id)).length === 1);
      skewSec = 0;
    }

    section('5. เส้นแอดมิน /api/headsup/admin/* ใช้ได้ทั้งสองโหมด · ไม่มี/ผิด ADMIN_KEY → ปฏิเสธ');
    for (const [method, p, body] of [['GET', '/api/headsup/admin/categories'], ['POST', '/api/headsup/admin/categories', { code: `qahfz${rid}`, nameTh: 'x', isFree: true }], ['PUT', `/api/headsup/admin/categories/${mkFree.body.id}`, { nameTh: 'x', isFree: true }], ['DELETE', `/api/headsup/admin/categories/${mkFree.body.id}`]]) {
      const none = await call(method, p, body);
      const wrong = await call(method, p, body, undefined, { 'x-admin-key': 'changeme-wrong-key' });
      const withBearer = await call(method, p, body, G.token);
      check(`${method} ${p.replace(/\d+$/, ':id')}: ไม่มีคีย์/คีย์ผิด/Bearer แทนคีย์ → 401`, none.status === 401 && wrong.status === 401 && withBearer.status === 401, `${none.status}/${wrong.status}/${withBearer.status}`);
    }
    const adminList = await call('GET', '/api/headsup/admin/categories', undefined, undefined, ADMIN);
    check('คีย์ถูก → 200 · แอดมินเห็นหมวดที่ต้องซื้อด้วย (ฝั่งผู้เล่นเห็นแบบล็อก)', adminList.status === 200 && adminList.body.categories.some((c) => c.code === paidCode && c.isFree === false) && adminList.body.categories.some((c) => c.code === freeCode));
    const stillThere = (await query('SELECT count(*)::int c FROM headsup_categories WHERE code = ANY($1::text[])', [[freeCode, paidCode]])).rows[0].c;
    check('เคสไม่มีคีย์ไม่ได้ลบ/แก้อะไร (หมวดทดสอบอยู่ครบ)', stillThere === 2);

    section('6. ตรวจรูปทรงของโค้ด');
    const fs = require('fs');
    const src = fs.readFileSync(ROOT + '/server/src/game/headsupDeckToken.js', 'utf8');
    check('กุญแจมาจาก config (env.jwtSecret) ไม่ฝังค่าในโค้ด · ไม่มีสตริงยาวหน้าตาเป็นความลับ', /env\.jwtSecret/.test(src) && !/['"`][A-Za-z0-9+/_-]{32,}['"`]/.test(src));
    check('/finish ผูก writeLimiter และ requireAuth (ไม่ใช่ requireMember)', (() => {
      const r = fs.readFileSync(ROOT + '/server/src/api/routes/headsupRoutes.js', 'utf8');
      return /router\.post\('\/finish', requireAuth, writeLimiter,/.test(r) && !/requireMember/.test(r.replace(/\/\/.*$/gm, ''));
    })());
    check('ขอบบนของ deckToken = 3600 วินาที (WINDOW_AFTER_SEC) ไม่ใช่ 600', require(ROOT + '/server/src/game/headsupDeckToken').WINDOW_AFTER_SEC === 3600);
    check('ตัวสร้างผลของ dashboard ไม่อ้าง headsup (Heads Up ไม่นับในเกมต่อวัน — ไม่มีห้อง ไม่มีแถว games)', !/headsup/i.test(fs.readFileSync(ROOT + '/server/src/db/repositories/statsRepository.js', 'utf8').replace(/\/\/.*$/gm, '')));
  } catch (err) {
    fail++;
    console.log('  FAIL ข้อยกเว้นระหว่างรัน :: ' + err.stack);
  } finally {
    Date.now = realNow;
    await cleanup().catch((e) => console.log('  (cleanup ล้มเหลว: ' + e.message + ')'));
    await new Promise((r) => server.close(r));
    await closePool();
  }
  console.log(`\nผล: ผ่าน ${pass} · ไม่ผ่าน ${fail}`);
  process.exit(fail ? 1 : 0);
})();

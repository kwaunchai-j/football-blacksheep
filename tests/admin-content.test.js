// หน้า dashboard แอดมิน (ฝั่ง API) — GET /api/admin/stats · GET /api/admin/content-summary · จัดการคลังคำถาม/คู่คำ/ตัวตน (T-2404 · MA-15)
//
// ต้องมี Postgres จริง (ฐาน dev ตาม .env) · ข้อมูลทดสอบขึ้นต้นด้วย qa-adm-<สุ่ม> และล้างตัวเองตอนจบ · ไม่แตะแถวเดิมของฐาน
process.env.RELEASE_MODE = process.env.RELEASE_MODE || 'full'; // run.js ตั้ง full ให้ · รันเดี่ยวด้วย RELEASE_MODE=beta ได้ — เส้นเหล่านี้เปิดทั้งสองโหมด

const http = require('http');
const { isDeepStrictEqual } = require('util');
const ROOT = require('path').join(__dirname, '..');
const { io: ioClient } = require('socket.io-client');
const createApp = require(ROOT + '/server/src/app');
const createRealtimeServer = require(ROOT + '/server/src/realtime');
const { query, closePool } = require(ROOT + '/server/src/db/pool');
const authService = require(ROOT + '/server/src/auth/authService');
const { signAuthToken } = require(ROOT + '/server/src/auth/tokens');
const { env } = require(ROOT + '/server/src/config/env');
const { features, releaseMode } = require(ROOT + '/server/src/config/features');

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => {
  if (ok) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' :: ' + extra : '')); }
};
const rid = Math.random().toString(36).slice(2, 8);
const P = `qa-adm-${rid}`;
const createdUserIds = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
if (!env.adminKey) env.adminKey = ['changeme', 'test', 'admin', rid, 'x'.repeat(12)].join('-'); // ค่าทดสอบสร้างตอนรัน ไม่ใช่ความลับจริง
const KEY = { 'x-admin-key': env.adminKey };

async function cleanup() {
  await query('DELETE FROM game_rounds WHERE game_id IN (SELECT id FROM games WHERE room_code = $1)', [P]);
  await query('DELETE FROM games WHERE room_code = $1', [P]);
  await query('DELETE FROM entity_pairs WHERE entity_a_id IN (SELECT id FROM entities WHERE name_en LIKE $1) OR entity_b_id IN (SELECT id FROM entities WHERE name_en LIKE $1)', [`${P}%`]);
  await query('DELETE FROM entities WHERE name_en LIKE $1', [`${P}%`]);
  await query('DELETE FROM quiz_questions WHERE question_th LIKE $1', [`${P}%`]);
  if (createdUserIds.length > 0) {
    await query('DELETE FROM coin_transactions WHERE user_id = ANY($1::bigint[])', [createdUserIds]);
    await query('DELETE FROM users WHERE id = ANY($1::bigint[])', [createdUserIds]);
  }
}

(async () => {
  const server = http.createServer(createApp());
  createRealtimeServer(server);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const api = async (method, p, body, headers = KEY) => {
    const res = await fetch(`http://127.0.0.1:${port}${p}`, { method, headers: { 'content-type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, body: await res.json().catch(() => null) };
  };
  const socks = [];
  try {
    // ── 1) สถิติ dashboard ──
    console.log('\n[1] GET /api/admin/stats');
    const denied = [(await api('GET', '/api/admin/stats', undefined, {})).status, (await api('GET', '/api/admin/stats', undefined, { 'x-admin-key': 'changeme-wrong' })).status, (await api('GET', '/api/admin/content-summary', undefined, {})).status];
    check('ไม่มีคีย์/คีย์ผิด → 401 ทั้ง stats และ content-summary', denied.every((s) => s === 401), JSON.stringify(denied));

    const dayBefore = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
    const before = await api('GET', '/api/admin/stats', undefined);
    const b = before.body;
    check('200 · มีส่วน live / accounts / games / newAccountsPerDay / gamesPerDay / metrics', before.status === 200 && b.live && b.accounts && b.games && Array.isArray(b.newAccountsPerDay) && Array.isArray(b.gamesPerDay) && b.metrics, JSON.stringify(b).slice(0, 200));
    const db = (await query(`SELECT count(*)::int total, count(*) FILTER (WHERE account_kind = 'guest')::int guests, count(*) FILTER (WHERE account_kind = 'member')::int members FROM users WHERE merged_into_user_id IS NULL`)).rows[0];
    check('accounts.total/members/guests ตรงกับตาราง users และ members + guests = total', b.accounts.total === db.total && b.accounts.guests === db.guests && b.accounts.members === db.members && db.guests + db.members === db.total, JSON.stringify([b.accounts, db]));
    check('days ตั้งต้น 30 · newAccountsPerDay/gamesPerDay ยาว 30 วันเรียงเก่า→ใหม่ · วันสุดท้ายคือวันนี้ (Asia/Bangkok)',
      b.days === 30 && b.newAccountsPerDay.length === 30 && b.gamesPerDay.length === 30
      && b.newAccountsPerDay.every((d, i, a) => i === 0 || a[i - 1].day < d.day) && b.gamesPerDay[29].day === b.newAccountsPerDay[29].day);
    // วันนี้เวลาไทยคำนวณใน JS (UTC+7 ตายตัว — ไทยไม่มี DST) ไม่ใช้นิพจน์ SQL เดียวกับโค้ด · เทียบทั้งก่อนและหลังเรียก กันข้ามเที่ยงคืนไทยพอดี
    // เคสตัดวันด้วยเวลาคงที่ข้ามเที่ยงคืนไทยอยู่ใน admin-stats.test.js
    const thaiDay = () => new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
    check('วันสุดท้ายของกราฟ = วันนี้เวลาไทย (คำนวณใน JS)', [dayBefore, thaiDay()].includes(b.gamesPerDay[29].day), `${b.gamesPerDay[29].day} vs ${dayBefore}/${thaiDay()}`);

    const member = await authService.loginWithGoogle({ googleId: `${P}-m`, email: `${P}-m@example.test`, displayName: 'QA adm m' });
    createdUserIds.push(member.id);
    await query(`INSERT INTO games (room_code) VALUES ($1), ($1)`, [P]);
    const after = (await api('GET', '/api/admin/stats?days=7', undefined)).body;
    check('บัญชีใหม่นับเพิ่ม: accounts.total +1 · members +1 · newToday +1 · วันนี้ใน newAccountsPerDay +1', after.accounts.total === b.accounts.total + 1 && after.accounts.members === b.accounts.members + 1 && after.accounts.newToday === b.accounts.newToday + 1 && after.newAccountsPerDay[6].members === b.newAccountsPerDay[29].members + 1, JSON.stringify([after.accounts, b.accounts]));
    check('เกมสองเกมในห้องเดียวกัน: games.total +2 · today +2 · gamesPerDay วันนี้ games +2 แต่ rooms +1 · days=7 ได้ 7 วัน',
      after.games.total === b.games.total + 2 && after.games.today === b.games.today + 2 && after.gamesPerDay.length === 7
      && after.gamesPerDay[6].games === b.gamesPerDay[29].games + 2 && after.gamesPerDay[6].rooms === b.gamesPerDay[29].rooms + 1, JSON.stringify([after.games, b.games]));
    const sum = (await api('GET', '/api/admin/stats?days=365', undefined)).body;
    check('ผลรวม gamesPerDay (365 วัน) ไม่เกิน games.total และผลรวม newAccountsPerDay ไม่เกิน accounts.total', sum.gamesPerDay.reduce((n, d) => n + d.games, 0) <= sum.games.total && sum.newAccountsPerDay.reduce((n, d) => n + d.members + d.guests, 0) <= sum.accounts.total);
    const badDays = [];
    for (const v of ['0', '366', 'abc', '-1', '1.5']) badDays.push((await api('GET', `/api/admin/stats?days=${v}`, undefined)).status);
    check('days ไม่อยู่ใน 1–365 หรือไม่ใช่จำนวนเต็ม → 400', badDays.every((s) => s === 400), JSON.stringify(badDays));

    const liveBefore = b.live;
    const sock = ioClient(`http://127.0.0.1:${port}`, { transports: ['websocket'], reconnection: false, auth: { token: signAuthToken(member) } });
    socks.push(sock);
    await new Promise((resolve, reject) => { sock.on('connect', resolve); sock.on('connect_error', reject); });
    await sleep(200);
    const liveAfter = (await api('GET', '/api/admin/stats', undefined)).body.live;
    check('live: socket ที่ต่อเพิ่ม onlineSockets +1 · onlineAccounts +1', liveAfter.onlineSockets === liveBefore.onlineSockets + 1 && liveAfter.onlineAccounts === liveBefore.onlineAccounts + 1, JSON.stringify([liveBefore, liveAfter]));
    // โพรเซสนี้ยังไม่มีใครสร้างห้อง และ socket ที่ต่อยังไม่ได้เข้าห้อง → ตัวเลขห้องต้องเป็นศูนย์จริง (ไม่ใช่แค่ชนิดตัวเลข) · เคสห้องจริงอยู่ใน admin-stats.test.js
    check('live.rooms = {total:0, lobby:0, inGame:0, byMode:{}} · playersInRooms = 0 (ยังไม่มีห้องในทะเบียน)', isDeepStrictEqual(liveAfter.rooms, { total: 0, lobby: 0, inGame: 0, byMode: {} }) && liveAfter.playersInRooms === 0, JSON.stringify(liveAfter));
    sock.close();
    await sleep(300);
    const liveGone = (await api('GET', '/api/admin/stats', undefined)).body.live;
    check('live: socket ปิดแล้วตัวเลขกลับลง', liveGone.onlineSockets === liveBefore.onlineSockets && liveGone.onlineAccounts === liveBefore.onlineAccounts, JSON.stringify(liveGone));

    // ── 2) ตัวตน (entities) ──
    console.log('\n[2] /api/entities');
    const ent = (suffix, extra = {}) => ({ entityType: 'player', nameEn: `${P} ${suffix}`, nameTh: `${P} ไทย ${suffix}`, category: `${P}-cat`, difficulty: 'ง่าย', ...extra }); // §2.16: คลังคำรับแค่ ง่าย/ยาก
    const e1 = await api('POST', '/api/entities', ent('a'));
    check('สร้างได้ 201 + entity', e1.status === 201 && e1.body.entity.id && e1.body.entity.is_active === true, JSON.stringify(e1.body));
    const dupCase = await api('POST', '/api/entities', ent('A', { nameTh: 'อื่นทั้งหมด' }));
    check('ชื่อ EN ซ้ำ (ต่างตัวพิมพ์) ชนิดเดียวกัน → 409 บอกว่าซ้ำกับ #id', dupCase.status === 409 && dupCase.body.error.includes(`#${e1.body.entity.id}`), JSON.stringify(dupCase));
    const dupTh = await api('POST', '/api/entities', ent('zz', { nameTh: ` ${e1.body.entity.name_th} ` }));
    check('ชื่อ TH ซ้ำ (มีช่องว่างหัวท้าย) → 409', dupTh.status === 409, String(dupTh.status));
    const otherType = await api('POST', '/api/entities', ent('a', { entityType: 'club', nameTh: `${P} ไทย club` }));
    check('ชื่อเดียวกันแต่ต่างชนิด → สร้างได้', otherType.status === 201, JSON.stringify(otherType));
    const longs = [await api('POST', '/api/entities', ent('x', { nameEn: 'a'.repeat(81) })), await api('POST', '/api/entities', ent('x', { category: 'c'.repeat(61) })), await api('POST', '/api/entities', ent('x', { entityType: 'nope' })), await api('POST', '/api/entities', ent('x', { difficulty: 'โหด' })), await api('POST', '/api/entities', ent('x', { difficulty: 'กลาง' })), await api('POST', '/api/entities', {})];
    check('ชื่อ > 80 · หมวด > 60 · ชนิด/ความยากผิด · ความยาก "กลาง" (§2.16) · body ว่าง → 400', longs.every((r) => r.status === 400), JSON.stringify(longs.map((r) => r.status)));
    for (const s of ['b', 'c', 'd']) await api('POST', '/api/entities', ent(s, { difficulty: s === 'd' ? 'ยาก' : 'ง่าย' }));
    const all = await api('GET', `/api/entities?q=${encodeURIComponent(P)}`);
    check('ค้นหา q → total ตรงจำนวนจริง (5) · ไม่ส่ง limit = ได้ครบ · limit=null', all.status === 200 && all.body.total === 5 && all.body.entities.length === 5 && all.body.limit === null && all.body.offset === 0, JSON.stringify([all.status, all.body.total, all.body.limit]));
    const page = await api('GET', `/api/entities?q=${encodeURIComponent(P)}&limit=2&offset=4`);
    check('แบ่งหน้า limit=2 offset=4 → เหลือ 1 รายการ แต่ total ยัง 5', page.body.entities.length === 1 && page.body.total === 5 && page.body.limit === 2 && page.body.offset === 4);
    const hard = await api('GET', `/api/entities?q=${encodeURIComponent(P)}&difficulty=${encodeURIComponent('ยาก')}`);
    const clubs = await api('GET', `/api/entities?q=${encodeURIComponent(P)}&entityType=club`);
    const byCat = await api('GET', `/api/entities?category=${encodeURIComponent(P + '-cat')}`);
    check('กรอง difficulty=ยาก → 1 · entityType=club → 1 · category ตรงตัว → 5', hard.body.total === 1 && clubs.body.total === 1 && byCat.body.total === 5, JSON.stringify([hard.body.total, clubs.body.total, byCat.body.total]));
    const wild = await api('GET', '/api/entities?q=' + encodeURIComponent('%'));
    check('q เป็น % ถือเป็นตัวอักษรธรรมดา ไม่ใช่ wildcard (ไม่ได้ทุกแถว)', wild.status === 200 && wild.body.total < (await api('GET', '/api/entities')).body.total);
    const badQ = [];
    for (const qs of ['limit=0', 'limit=501', 'limit=abc', 'offset=-1', 'active=maybe', 'entityType=nope', 'difficulty=x']) badQ.push((await api('GET', `/api/entities?${qs}`)).status);
    check('limit/offset/active/entityType/difficulty ผิดรูป → 400', badQ.every((s) => s === 400), JSON.stringify(badQ));
    // review.md #120 (ชนิดเดียวกับ #65): ค่าที่ express/qs แปลงเป็น object/array ต้องได้ 400 ไม่ใช่ 500 — ทุกพารามิเตอร์ที่ผ่าน asTrimmedString
    const shapeQ = [];
    for (const qs of ['limit[toString]=1', 'limit[valueOf]=1', 'limit[]=5&limit[]=6', 'offset[toString]=1', 'q[toString]=1', 'active[toString]=1', 'entityType[toString]=1', 'difficulty[toString]=1', 'category[toString]=1']) {
      for (const base of ['/api/entities', '/api/entity-pairs', '/api/quiz-questions']) shapeQ.push([`${base}?${qs}`, (await api('GET', `${base}?${qs}`)).status]);
    }
    check('#120: limit/offset/q/active/… เป็น object หรือ array (3 เส้นรายการ × 9 รูปแบบ) → ไม่มี 5xx', shapeQ.every(([, s]) => s < 500), JSON.stringify(shapeQ.filter(([, s]) => s >= 500)));
    check('#120: object ที่ toString ผิดรูปบน limit → 400 (ไม่ใช่ถูกมองเป็นไม่ส่ง limit)', (await api('GET', '/api/entities?limit[toString]=1')).status === 400);
    // review.md #124: อักขระ NUL ในพารามิเตอร์ → ฐานข้อมูลปฏิเสธ (22021) = 500 · ต้องไม่ถึงฐาน · และตัวเลขใน body ที่เป็น object ผิดรูปต้องได้ 400
    const nulQ = [];
    for (const qs of ['q=%00', 'q=ab%00cd', 'category=%00', 'entityType=%00', 'difficulty=%00']) {
      for (const base of ['/api/entities', '/api/entity-pairs', '/api/quiz-questions']) nulQ.push([`${base}?${qs}`, (await api('GET', `${base}?${qs}`)).status]);
    }
    check('#124: NUL ใน q/category/entityType/difficulty (3 เส้นรายการ × 5 รูปแบบ) → ไม่มี 5xx', nulQ.every(([, s]) => s < 500), JSON.stringify(nulQ.filter(([, s]) => s >= 500)));
    const nulQ2 = await api('GET', `/api/entities?q=${encodeURIComponent(P)}%00`);
    check('#124: NUL ท้ายคำค้น = ตัดทิ้ง ค้นเหมือนไม่มี NUL (ไม่ใช่ error)', nulQ2.status === 200 && nulQ2.body.total === 5, JSON.stringify([nulQ2.status, nulQ2.body?.total]));
    const hsBad = [];
    for (const body of [
      { code: 'nulprice', nameTh: 'ทดสอบ', isFree: false, priceCoins: { valueOf: 1, toString: 1 } }, // ทั้งสองเมธอดเรียกไม่ได้ → Number() โยน TypeError
      { code: 'nulshirt', nameTh: 'ทดสอบ', isFree: true, shirtNo: { valueOf: 1, toString: 1 } },
      { code: 'nulsort', nameTh: 'ทดสอบ', isFree: true, sortOrder: { valueOf: 1, toString: 1 } },
    ]) hsBad.push((await api('POST', '/api/headsup/admin/categories', body)).status);
    check('#124: priceCoins/shirtNo/sortOrder เป็น object/array ผิดรูป → 400 (ไม่ใช่ 500)', hsBad.every((s) => s === 400), JSON.stringify(hsBad));
    const meta = await api('GET', '/api/entities/meta');
    check('meta: entityTypes · difficulties · categories (มีหมวดทดสอบ นับ 5)', meta.status === 200 && meta.body.entityTypes.includes('player') && meta.body.difficulties.join() === 'ง่าย,ยาก' && meta.body.categories.find((c) => c.category === `${P}-cat`)?.count === 5, JSON.stringify(meta.body).slice(0, 200));

    const id1 = e1.body.entity.id;
    const upd = await api('PUT', `/api/entities/${id1}`, ent('a', { nameTh: `${P} ไทย แก้`, difficulty: 'ง่าย' }));
    check('แก้ไขได้ 200 · isActive ไม่ส่ง = คงเดิม (true)', upd.status === 200 && upd.body.entity.name_th.endsWith('แก้') && upd.body.entity.difficulty === 'ง่าย' && upd.body.entity.is_active === true, JSON.stringify(upd.body));
    const off = await api('PUT', `/api/entities/${id1}`, { ...ent('a', { nameTh: `${P} ไทย แก้` }), isActive: false });
    const keep = await api('PUT', `/api/entities/${id1}`, ent('a', { nameTh: `${P} ไทย แก้` }));
    check('isActive:false ปิดได้ · แก้โดยไม่ส่ง isActive ไม่เปิดกลับ', off.body.entity.is_active === false && keep.body.entity.is_active === false);
    const badActive = await api('PUT', `/api/entities/${id1}`, { ...ent('a'), isActive: 'no' });
    check('isActive ไม่ใช่ boolean → 400', badActive.status === 400);
    const toDup = await api('PUT', `/api/entities/${id1}`, ent('b'));
    check('แก้ชื่อไปซ้ำกับรายการอื่น → 409', toDup.status === 409, JSON.stringify(toDup));
    check('แก้ id ที่ไม่มี → 404 · id ผิดรูป → 400', (await api('PUT', '/api/entities/2147483647', ent('q'))).status === 404 && (await api('PUT', '/api/entities/12abc', ent('q'))).status === 400);

    // bulk
    const bulkItems = [ent('bulk1'), ent('bulk2'), ent('a'), ent('bulk1', { nameTh: 'ซ้ำในชุด' })];
    const dry = await api('POST', '/api/entities/bulk', { items: bulkItems, dryRun: true });
    const afterDry = (await api('GET', `/api/entities?q=${encodeURIComponent(P + ' bulk')}`)).body.total;
    check('bulk dryRun: บอกผล (สร้าง 2 · ข้าม 2) แต่ไม่เขียนลงฐาน', dry.status === 200 && dry.body.dryRun === true && dry.body.createdCount === 2 && dry.body.skippedCount === 2 && afterDry === 0, JSON.stringify(dry.body).slice(0, 300));
    const bulk = await api('POST', '/api/entities/bulk', { items: bulkItems });
    check('bulk จริง 201: สร้าง 2 · ข้าม 2 (ซ้ำของเดิม + ซ้ำกันเองในชุด) พร้อมเหตุผลและลำดับ', bulk.status === 201 && bulk.body.createdCount === 2 && bulk.body.skipped.map((s) => s.index).join() === '2,3' && bulk.body.skipped[0].existingId === id1 && bulk.body.skipped.every((s) => s.reason), JSON.stringify(bulk.body).slice(0, 400));
    const badBulk = await api('POST', '/api/entities/bulk', { items: [ent('ok1'), { ...ent('bad'), nameEn: '' }, ent('ok2', { entityType: 'x' })] });
    const afterBad = (await api('GET', `/api/entities?q=${encodeURIComponent(P + ' ok')}`)).body.total;
    check('bulk มีรายการผิด → 400 บอกลำดับที่ผิด · ไม่เขียนอะไรเลย', badBulk.status === 400 && badBulk.body.error.includes('รายการที่ 2') && badBulk.body.error.includes('รายการที่ 3') && afterBad === 0, JSON.stringify(badBulk));
    const emptyBulk = [await api('POST', '/api/entities/bulk', { items: [] }), await api('POST', '/api/entities/bulk', {}), await api('POST', '/api/entities/bulk', { items: Array.from({ length: 201 }, (_, i) => ent(`n${i}`)) })];
    check('bulk ว่าง · ไม่มี items · เกิน 200 → 400', emptyBulk.every((r) => r.status === 400), JSON.stringify(emptyBulk.map((r) => r.status)));

    // ── 3) คู่คำ ──
    console.log('\n[3] /api/entity-pairs');
    const ids = {};
    for (const s of ['b', 'c', 'd']) ids[s] = (await api('GET', `/api/entities?q=${encodeURIComponent(`${P} ${s}`)}&entityType=player`)).body.entities.find((e) => e.name_en === `${P} ${s}`).id;
    const p1 = await api('POST', '/api/entity-pairs', { entityAId: ids.c, entityBId: ids.b });
    check('สร้างคู่ได้ 201 · id เรียงต่ำ→สูง', p1.status === 201 && p1.body.entityPair.entity_a_id === ids.b && p1.body.entityPair.entity_b_id === ids.c, JSON.stringify(p1.body));
    const rev = await api('POST', '/api/entity-pairs', { entityAId: ids.b, entityBId: ids.c });
    check('คู่เดิมสลับข้าง → 409 บอกว่าซ้ำกับ #id', rev.status === 409 && rev.body.error.includes(`#${p1.body.entityPair.id}`), JSON.stringify(rev));
    const bads = [await api('POST', '/api/entity-pairs', { entityAId: ids.b, entityBId: ids.b }), await api('POST', '/api/entity-pairs', { entityAId: ids.b, entityBId: 2147483647 }), await api('POST', '/api/entity-pairs', { entityAId: -1, entityBId: ids.b }), await api('POST', '/api/entity-pairs', { entityAId: 1e100, entityBId: ids.b }), await api('POST', '/api/entity-pairs', {})];
    check('ตัวเดียวกัน · entity ที่ไม่มีจริง (ไม่ใช่ 500) · id ติดลบ/ใหญ่เกิน · body ว่าง → 400', bads.every((r) => r.status === 400), JSON.stringify(bads.map((r) => r.status)));
    const pl = await api('GET', `/api/entity-pairs?entityId=${ids.b}`);
    check('list: entityId กรองคู่ที่มี entity นั้น · มี total · has_rounds=false · มีสถานะ/ความยากของทั้งสองฝั่ง', pl.status === 200 && pl.body.total === 1 && pl.body.entityPairs[0].has_rounds === false && pl.body.entityPairs[0].entity_a_is_active === true && pl.body.entityPairs[0].entity_b_difficulty, JSON.stringify(pl.body).slice(0, 300));
    check('list: ค้นชื่อ (ฝั่งใดฝั่งหนึ่ง) + กรอง active', (await api('GET', `/api/entity-pairs?q=${encodeURIComponent(P + ' ไทย c')}`)).body.total === 1 && (await api('GET', `/api/entity-pairs?q=${encodeURIComponent(P)}&active=false`)).body.total === 0);
    const pairId = p1.body.entityPair.id;
    const pOff = await api('PUT', `/api/entity-pairs/${pairId}`, { isActive: false });
    check('ปิดคู่ด้วย PUT { isActive:false }', pOff.status === 200 && pOff.body.entityPair.is_active === false, JSON.stringify(pOff.body));
    const pSwap = await api('PUT', `/api/entity-pairs/${pairId}`, { entityAId: ids.b, entityBId: ids.d });
    check('เปลี่ยนตัวคู่ได้เมื่อยังไม่ถูกเล่น (คงสถานะปิด)', pSwap.status === 200 && pSwap.body.entityPair.entity_b_id === ids.d && pSwap.body.entityPair.is_active === false, JSON.stringify(pSwap.body));
    const pBad = [await api('PUT', `/api/entity-pairs/${pairId}`, {}), await api('PUT', `/api/entity-pairs/${pairId}`, { entityAId: ids.b }), await api('PUT', `/api/entity-pairs/${pairId}`, { isActive: 'x' }), await api('PUT', `/api/entity-pairs/${pairId}`, { entityAId: ids.b, entityBId: ids.b })];
    check('PUT ว่าง · ส่งแค่ฝั่งเดียว · isActive ไม่ใช่ boolean · ตัวเดียวกัน → 400', pBad.every((r) => r.status === 400), JSON.stringify(pBad.map((r) => r.status)));
    check('PUT id ที่ไม่มี → 404', (await api('PUT', '/api/entity-pairs/2147483647', { isActive: true })).status === 404);
    const p2 = await api('POST', '/api/entity-pairs', { entityAId: ids.c, entityBId: ids.d });
    const pToDup = await api('PUT', `/api/entity-pairs/${pairId}`, { entityAId: ids.c, entityBId: ids.d });
    check('เปลี่ยนตัวคู่ไปซ้ำคู่อื่น → 409', pToDup.status === 409, JSON.stringify(pToDup));
    const entityWithPairs = (await api('GET', `/api/entities?q=${encodeURIComponent(P + ' d')}&entityType=player`)).body.entities[0];
    check('entity list: pair_count นับคู่ที่ใช้ตัวนี้ (d อยู่ 2 คู่)', entityWithPairs.pair_count === 2, String(entityWithPairs.pair_count));

    // คู่ที่ถูกเล่นแล้ว (game_rounds อ้างอยู่)
    const game = (await query('INSERT INTO games (room_code) VALUES ($1) RETURNING id', [P])).rows[0].id;
    await query(`INSERT INTO game_rounds (game_id, round_number, entity_pair_id, player_count, blacksheep_nickname, outcome) VALUES ($1, 1, $2, 3, 'qa', 'villagers_win')`, [game, pairId]);
    const used = (await api('GET', `/api/entity-pairs?entityId=${ids.b}`)).body.entityPairs.find((p) => p.id === pairId);
    check('has_rounds=true เมื่อคู่ถูกนำไปเล่นแล้ว', used?.has_rounds === true);
    const usedDel = await api('DELETE', `/api/entity-pairs/${pairId}`);
    const usedSwap = await api('PUT', `/api/entity-pairs/${pairId}`, { entityAId: ids.c, entityBId: ids.b });
    const usedToggle = await api('PUT', `/api/entity-pairs/${pairId}`, { isActive: true });
    check('คู่ที่ถูกเล่นแล้ว: ลบ → 409 · เปลี่ยนตัวคู่ → 409 · เปิด/ปิดได้', usedDel.status === 409 && usedSwap.status === 409 && usedToggle.status === 200, JSON.stringify([usedDel.status, usedSwap.status, usedToggle.status]));
    const usedEntityDel = await api('DELETE', `/api/entities/${ids.b}`);
    check('ลบ entity ที่มีคู่ถูกเล่นแล้ว → 409 (ไม่ใช่ 500) และ entity ยังอยู่', usedEntityDel.status === 409 && (await api('GET', `/api/entities?q=${encodeURIComponent(P + ' b')}`)).body.total >= 1, JSON.stringify(usedEntityDel));
    await query('DELETE FROM game_rounds WHERE game_id = $1', [game]);
    check('ลบคู่ 204 → ลบซ้ำ 404', (await api('DELETE', `/api/entity-pairs/${pairId}`)).status === 204 && (await api('DELETE', `/api/entity-pairs/${pairId}`)).status === 404);
    const cascade = await api('DELETE', `/api/entities/${ids.d}`);
    check('ลบ entity → 204 และคู่ที่ใช้มันหายตาม (p2)', cascade.status === 204 && (await query('SELECT 1 FROM entity_pairs WHERE id = $1', [p2.body.entityPair.id])).rowCount === 0);
    check('ลบ entity ซ้ำ → 404 · id ผิดรูป → 400', (await api('DELETE', `/api/entities/${ids.d}`)).status === 404 && (await api('DELETE', '/api/entities/abc')).status === 400);

    // ── 4) คำถาม ──
    console.log('\n[4] /api/quiz-questions');
    const quiz = (suffix, extra = {}) => ({ questionTh: `${P} คำถาม ${suffix}`, choiceA: 'ก', choiceB: 'ข', choiceC: 'ค', choiceD: 'ง', correctChoice: 'b', category: `${P}-quiz`, difficulty: 'กลาง', ...extra });
    const q1 = await api('POST', '/api/quiz-questions', quiz('1'));
    check('สร้างคำถาม 201', q1.status === 201 && q1.body.question.id && q1.body.question.is_active === true, JSON.stringify(q1.body));
    const qDup = await api('POST', '/api/quiz-questions', quiz('1', { questionTh: ` ${P} คำถาม 1 ` }));
    check('คำถามซ้ำ (เว้นวรรคหัวท้าย) → 409 บอก #id', qDup.status === 409 && qDup.body.error.includes(`#${q1.body.question.id}`), JSON.stringify(qDup));
    const qBad = [await api('POST', '/api/quiz-questions', quiz('x', { questionTh: P + 'ก'.repeat(200) })), await api('POST', '/api/quiz-questions', quiz('x', { choiceA: 'ก'.repeat(101) })), await api('POST', '/api/quiz-questions', quiz('x', { category: 'c'.repeat(61) })), await api('POST', '/api/quiz-questions', quiz('x', { correctChoice: 'e' })), await api('POST', '/api/quiz-questions', quiz('x', { choiceD: '' })), await api('POST', '/api/quiz-questions', quiz('x', { difficulty: 'x' }))];
    check('คำถาม > 200 · ตัวเลือก > 100 · หมวด > 60 · เฉลยผิด · ตัวเลือกว่าง · ความยากผิด → 400', qBad.every((r) => r.status === 400), JSON.stringify(qBad.map((r) => r.status)));
    await api('POST', '/api/quiz-questions', quiz('2', { difficulty: 'ยาก', category: `${P}-quiz2` }));
    const ql = await api('GET', `/api/quiz-questions?q=${encodeURIComponent(P)}&limit=1`);
    check('list: ค้นหา + แบ่งหน้า · total=2 · ได้ 1 แถว', ql.status === 200 && ql.body.total === 2 && ql.body.questions.length === 1 && ql.body.limit === 1);
    const qHard = await api('GET', `/api/quiz-questions?q=${encodeURIComponent(P)}&difficulty=${encodeURIComponent('ยาก')}`);
    const qCat = await api('GET', `/api/quiz-questions?category=${encodeURIComponent(P + '-quiz')}`);
    const qChoice = await api('GET', `/api/quiz-questions?q=${encodeURIComponent('ค้นช้อยส์-' + rid)}`);
    check('กรอง difficulty · category ตรงตัว · ค้นถึงข้อความตัวเลือกได้', qHard.body.total === 1 && qCat.body.total === 1 && qChoice.body.total === 0);
    const qid = q1.body.question.id;
    const qUp = await api('PUT', `/api/quiz-questions/${qid}`, quiz('1', { choiceA: `ค้นช้อยส์-${rid}`, correctChoice: 'c' }));
    check('แก้ไข 200 · isActive ไม่ส่ง = คงเดิม · ค้นด้วยข้อความตัวเลือกเจอ', qUp.status === 200 && qUp.body.question.correct_choice === 'c' && qUp.body.question.is_active === true && (await api('GET', `/api/quiz-questions?q=${encodeURIComponent('ค้นช้อยส์-' + rid)}`)).body.total === 1);
    const qOff = await api('PUT', `/api/quiz-questions/${qid}`, { ...quiz('1'), isActive: false });
    const qKeep = await api('PUT', `/api/quiz-questions/${qid}`, quiz('1'));
    check('isActive:false ปิดได้ · แก้โดยไม่ส่งไม่เปิดกลับ · ส่งไม่ใช่ boolean → 400', qOff.body.question.is_active === false && qKeep.body.question.is_active === false && (await api('PUT', `/api/quiz-questions/${qid}`, { ...quiz('1'), isActive: 1 })).status === 400);
    check('แก้ไปซ้ำข้ออื่น → 409 · id ไม่มี → 404 · id ผิดรูป → 400', (await api('PUT', `/api/quiz-questions/${qid}`, quiz('2'))).status === 409 && (await api('PUT', '/api/quiz-questions/2147483647', quiz('q'))).status === 404 && (await api('PUT', '/api/quiz-questions/1x', quiz('q'))).status === 400);
    const qBulk = await api('POST', '/api/quiz-questions/bulk', { items: [quiz('b1'), quiz('b2'), quiz('1'), quiz('b1', { choiceA: 'x' })] });
    check('bulk: สร้าง 2 · ข้าม 2 (ซ้ำของเดิม · ซ้ำในชุด)', qBulk.status === 201 && qBulk.body.createdCount === 2 && qBulk.body.skipped.map((s) => s.index).join() === '2,3', JSON.stringify(qBulk.body).slice(0, 300));
    const qBulkBad = await api('POST', '/api/quiz-questions/bulk', { items: [quiz('ok'), quiz('bad', { correctChoice: 'z' })] });
    check('bulk มีข้อผิด → 400 ระบุลำดับ · ไม่เขียนอะไร', qBulkBad.status === 400 && qBulkBad.body.error.includes('รายการที่ 2') && (await api('GET', `/api/quiz-questions?q=${encodeURIComponent(P + ' คำถาม ok')}`)).body.total === 0, JSON.stringify(qBulkBad));
    const qMeta = await api('GET', '/api/quiz-questions/meta');
    check('meta: difficulties · categories พร้อมจำนวน', qMeta.status === 200 && qMeta.body.categories.find((c) => c.category === `${P}-quiz`)?.count === 3, JSON.stringify(qMeta.body).slice(0, 200));
    check('ลบคำถาม 204 → ลบซ้ำ 404', (await api('DELETE', `/api/quiz-questions/${qid}`)).status === 204 && (await api('DELETE', `/api/quiz-questions/${qid}`)).status === 404);

    // ── 5) สรุปเนื้อหาต่อโหมด/หมวด ──
    console.log('\n[5] GET /api/admin/content-summary');
    const cs = await api('GET', '/api/admin/content-summary');
    const wq = cs.body.quiz.filter((r) => r.category === `${P}-quiz`);
    const ww = cs.body.whoami.filter((r) => r.category === `${P}-cat`);
    check('มี whoami / blacksheep / quiz · quiz หมวดทดสอบนับถูก (2 ข้อ: 1 ปิดไปแล้วลบแล้ว → เหลือ b1 b2)', cs.status === 200 && Array.isArray(cs.body.whoami) && Array.isArray(cs.body.blacksheep) && wq.reduce((n, r) => n + r.total, 0) === 2 && wq.reduce((n, r) => n + r.active, 0) === 2, JSON.stringify(wq));
    const modes = cs.body.modes || {};
    check('content-summary: releaseMode = โหมดที่รันอยู่ · modes {blacksheep · quiz = true · whoami · headsup = ค่า features ของ server} · ไม่มีค่าลับ (AS-1 · T-2413)',
      cs.body.releaseMode === releaseMode && Object.keys(modes).sort().join() === 'blacksheep,headsup,quiz,whoami' && modes.blacksheep === true && modes.quiz === true && modes.whoami === (features.whoami || features.whoamiWeb) && modes.headsup === features.headsup && JSON.stringify(cs.body).indexOf(env.adminKey) === -1,
      JSON.stringify([cs.body.releaseMode, modes]));
    check('whoami หมวดทดสอบนับ total และ active ต่างกันเมื่อมีรายการปิด', ww.reduce((n, r) => n + r.total, 0) >= 3 && ww.reduce((n, r) => n + r.active, 0) === ww.reduce((n, r) => n + r.total, 0) - 1, JSON.stringify(ww));

    // ── 6) ด่านกันเดาคีย์ (adminLimiter) — ต้องอยู่ท้ายสุด เพราะทำให้ IP นี้ถูกล็อก ──
    console.log('\n[6] adminLimiter — นับเฉพาะคีย์ผิด');
    let limited = 0;
    for (let i = 0; i < 80; i++) if ((await api('GET', '/api/entities/meta')).status === 429) limited++;
    check('คีย์ถูก 80 ครั้งติด ๆ ไม่โดน 429 (dashboard ใช้งานได้)', limited === 0, String(limited));
    let first429 = null;
    for (let i = 1; i <= 70 && first429 === null; i++) if ((await api('GET', '/api/entities/meta', undefined, { 'x-admin-key': 'changeme-wrong' })).status === 429) first429 = i;
    check('คีย์ผิดยังถูกจำกัด: โดน 429 ภายใน 61 ครั้ง', first429 !== null && first429 <= 61, String(first429));
    check('ล็อกแล้ว คีย์ถูกจาก IP เดิมก็ยังโดน 429 จนกว่าจะพ้นหน้าต่างเวลา (ไม่ใช่ช่องเลี่ยงด่าน)', (await api('GET', '/api/entities/meta')).status === 429);
  } finally {
    for (const s of socks) s.close();
    server.close();
    await sleep(300);
    await cleanup();
    const left = (await query('SELECT (SELECT count(*) FROM entities WHERE name_en LIKE $1) + (SELECT count(*) FROM quiz_questions WHERE question_th LIKE $1) + (SELECT count(*) FROM games WHERE room_code = $2) AS n', [`${P}%`, P])).rows[0].n;
    check('\n[cleanup] ลบข้อมูลทดสอบหมดแล้ว', Number(left) === 0, String(left));
    await closePool();
  }
  console.log(`\nรวม: ${pass} ผ่าน / ${fail} ไม่ผ่าน`);
  process.exit(fail === 0 ? 0 : 1);
})().catch(async (e) => {
  console.error('ล้มระหว่างเทสต์:', e);
  try { await cleanup(); await closePool(); } catch (_) { /* ไม่มีอะไรทำต่อ */ }
  process.exit(1);
});

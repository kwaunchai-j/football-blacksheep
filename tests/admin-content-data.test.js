// จัดการคลังคำ/คู่คำ/คำถามผ่าน API แอดมิน — ส่วนที่ TP-2408 ต้องพิสูจน์ด้วยการรัน (T-2408 · TP-2408 ข้อ 1 · 3 · 6 · MA-11 · MA-15)
//
// ต้องมี Postgres จริง · รันได้ทั้ง RELEASE_MODE=full และ beta (run.js รันให้ทั้งสองโหมด — เส้นเหล่านี้เปิดทั้งสองโหมด)
// ข้อมูลทดสอบขึ้นต้นด้วย qa-cnt-<สุ่ม> และล้างตัวเองตอนจบ · ไม่แก้/ไม่ลบแถวเดิมของฐาน (คลังเดิมของฐานไม่ถูกแตะ — ตรวจแค่ว่าของใหม่เข้า/ออกชุดที่สุ่ม)
//
// แยกจาก admin-content.test.js โดยเจตนา: ไฟล์นั้นปิดท้ายด้วยการทดสอบ adminLimiter ที่ทำให้ IP ถูกล็อก และไฟล์นี้ยิงคำขอที่ถูกปฏิเสธ 401 ราว 32 ครั้ง
// (โควตา 60/15 นาทีต่อ IP ของ adminLimiter นับเฉพาะ 401 ในโพรเซสเดียว) — คนละโพรเซสจึงไม่แย่งโควตากัน
//
//   [1] ข้อ 1  Bearer ของสมาชิก/guest ใช้เส้นคลังคำไม่ได้ (ทุกเส้น ทุก method — วนจาก router จริง) · ข้อมูลไม่เปลี่ยนหลังถูกปฏิเสธ
//   [2] ข้อ 3  อักขระ HTML ในค่าที่เก็บ ไป-กลับผ่าน API เป็นข้อความล้วน (ฝั่ง server: ไม่ escape/ไม่ตัด/ไม่ตีความ · ฝั่งหน้าจอเป็นของ admin-page.test.js)
//   [3] ข้อ 6  แก้ผ่าน API แล้ว "การสุ่มของเกมถัดไป" ใช้ค่าใหม่ทันทีทั้ง 3 โหมด โดยไม่ต้องรีสตาร์ต
//              ระดับที่เทสต์ = ฟังก์ชันสุ่มที่ startRound ของโหมดเรียกจริง (quizMode.js:20 · whoamiMode.js:25 · blacksheepMode.js:22)
process.env.RELEASE_MODE = process.env.RELEASE_MODE || 'full';

const http = require('http');
const { isDeepStrictEqual } = require('util');
const ROOT = require('path').join(__dirname, '..');
const createApp = require(ROOT + '/server/src/app');
const apiRouter = require(ROOT + '/server/src/api/routes');
const { listRoutes } = require('./lib/list-routes');
const { query, closePool } = require(ROOT + '/server/src/db/pool');
const authService = require(ROOT + '/server/src/auth/authService');
const { signAuthToken } = require(ROOT + '/server/src/auth/tokens');
const { env } = require(ROOT + '/server/src/config/env');
const { releaseMode } = require(ROOT + '/server/src/config/features');
const entityRepository = require(ROOT + '/server/src/db/repositories/entityRepository');
const entityPairRepository = require(ROOT + '/server/src/db/repositories/entityPairRepository');
const quizQuestionRepository = require(ROOT + '/server/src/db/repositories/quizQuestionRepository');
const Room = require(ROOT + '/server/src/game/Room');
const { quizMode, whoamiMode } = require(ROOT + '/server/src/game/modes');
const { WHOAMI_ENTITY_TYPES } = require(ROOT + '/server/src/game/constants');

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => {
  if (ok) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' :: ' + extra : '')); }
};
const rid = Math.random().toString(36).slice(2, 8);
const P = `qa-cnt-${rid}`;
const createdUserIds = [];
if (!env.adminKey) env.adminKey = ['changeme', 'test', 'admin', rid, 'x'.repeat(12)].join('-'); // ค่าทดสอบสร้างตอนรัน ไม่ใช่ความลับจริง
const KEY = { 'x-admin-key': env.adminKey };
const ALL = 100000; // มากกว่าจำนวนแถวทั้งตาราง → findRandomMany คืนทุกแถวที่เปิดอยู่ (ผลแน่นอน ไม่ขึ้นกับการสุ่ม)

async function cleanup() {
  await query('DELETE FROM game_rounds WHERE game_id IN (SELECT id FROM games WHERE room_code LIKE $1)', [`${P}%`]);
  await query('DELETE FROM games WHERE room_code LIKE $1', [`${P}%`]);
  await query('DELETE FROM entity_pairs WHERE entity_a_id IN (SELECT id FROM entities WHERE name_en LIKE $1) OR entity_b_id IN (SELECT id FROM entities WHERE name_en LIKE $1)', [`${P}%`]);
  await query('DELETE FROM entities WHERE name_en LIKE $1', [`${P}%`]);
  await query('DELETE FROM quiz_questions WHERE question_th LIKE $1', [`${P}%`]);
  if (createdUserIds.length > 0) {
    await query('DELETE FROM coin_transactions WHERE user_id = ANY($1::bigint[])', [createdUserIds]);
    await query('DELETE FROM users WHERE id = ANY($1::bigint[])', [createdUserIds]);
  }
}

// จำนวนแถว + md5 ของเนื้อหาทุกแถวของสามตารางที่หน้าแอดมินจัดการ
async function contentFingerprint() {
  const out = {};
  for (const t of ['entities', 'entity_pairs', 'quiz_questions']) {
    const r = (await query(`SELECT count(*)::int AS n, md5(coalesce(string_agg(x::text, '|' ORDER BY x::text), '')) AS h FROM ${t} x`)).rows[0];
    out[t] = `${r.n}:${r.h}`;
  }
  return out;
}

// Room ปลอมที่มีผู้เล่น n คน — เรียก startRound ของโหมดได้ตรง ๆ โดยไม่ต้องมี socket
function fakeRoom(code, mode, players = 1) {
  const room = new Room({ code, hostId: 'p0', hostNickname: 'p0', hostSocketId: null, hostRejoinToken: 't0', hostUserId: null, hostAvatar: null, mode, initialClueRounds: 1 });
  for (let i = 1; i < players; i++) room.players.set(`p${i}`, { nickname: `p${i}`, rejoinToken: `t${i}`, userId: null, avatar: null });
  return room;
}

(async () => {
  const server = http.createServer(createApp());
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const raw = async (method, p, body, headers = KEY) => {
    const res = await fetch(`http://127.0.0.1:${port}${p}`, { method, headers: { 'content-type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch (_) { /* ไม่ใช่ JSON */ }
    return { status: res.status, body: json, text, headers: res.headers };
  };
  const api = (method, p, body, headers) => raw(method, p, body, headers);
  const ent = (suffix, extra = {}) => ({ entityType: 'player', nameEn: `${P} ${suffix}`, nameTh: `${P} ไทย ${suffix}`, category: `${P}-cat`, difficulty: 'ยาก', ...extra }); // §2.16: คลังคำรับแค่ ง่าย/ยาก — 'กลาง' ได้ 400 (ส่วนคำถาม quiz ยังรับ 'กลาง')
  const quiz = (suffix, extra = {}) => ({ questionTh: `${P} คำถาม ${suffix}`, choiceA: 'ก', choiceB: 'ข', choiceC: 'ค', choiceD: 'ง', correctChoice: 'b', category: `${P}-quiz`, difficulty: 'กลาง', ...extra });
  const activeEntityIds = async (difficulty = null) => (await entityRepository.findRandomMany(ALL, difficulty)).map((e) => e.id);
  const activeQuestionIds = async () => (await quizQuestionRepository.findRandomMany(ALL)).map((q) => q.id);

  try {
    // ── 1) Bearer ของผู้เล่นใช้เส้นคลังคำไม่ได้ · ข้อมูลไม่เปลี่ยนหลังถูกปฏิเสธ ──
    console.log(`\n[1] TP-2408 ข้อ 1 — Bearer สมาชิก/guest ใช้เส้นจัดการคลังคำไม่ได้ (โหมด ${releaseMode})`);
    const member = await authService.loginWithGoogle({ googleId: `${P}-m`, email: `${P}-m@example.test`, displayName: 'QA cnt m' });
    createdUserIds.push(member.id);
    const guestRow = (await query("INSERT INTO users (account_kind, guest_device_hash, public_name) VALUES ('guest', $1, 'guest' || nextval('guest_name_seq')) RETURNING id", [`${P}-gh`])).rows[0];
    createdUserIds.push(guestRow.id);
    const bearer = {
      'สมาชิก': { authorization: `Bearer ${signAuthToken(member)}` },
      guest: { authorization: `Bearer ${signAuthToken(await authService.resolveUserFromClaims({ sub: String(guestRow.id), tv: 0 }))}` },
    };

    const e1 = (await api('POST', '/api/entities', ent('g1'))).body.entity;
    const e2 = (await api('POST', '/api/entities', ent('g2'))).body.entity;
    const pr = (await api('POST', '/api/entity-pairs', { entityAId: e1.id, entityBId: e2.id })).body.entityPair;
    const q1 = (await api('POST', '/api/quiz-questions', quiz('g1'))).body.question;
    check('เตรียมข้อมูลด้วย ADMIN_KEY ได้ (entity 2 · คู่ 1 · คำถาม 1)', Boolean(e1?.id && e2?.id && pr?.id && q1?.id), JSON.stringify([e1, e2, pr, q1]).slice(0, 200));

    const routes = listRoutes(apiRouter).filter((r) => /^\/(entities|entity-pairs|quiz-questions)(\/|$)/.test(r.path));
    const groups = ['/entities', '/entity-pairs', '/quiz-questions'];
    const methodsOf = (g) => routes.filter((r) => r.path === g || r.path.startsWith(g + '/')).map((r) => r.method);
    check('วนเส้นจาก router จริง: ทั้ง 3 กลุ่มมี GET · POST · PUT · DELETE (รวม 16 เส้น ณ วันที่เขียน — เส้นใหม่ถูกวนอัตโนมัติ)',
      routes.length >= 16 && groups.every((g) => ['GET', 'POST', 'PUT', 'DELETE'].every((m) => methodsOf(g).includes(m))), routes.map((r) => `${r.method} ${r.path}`).join(' | '));

    const idFor = (path) => (path.startsWith('/entity-pairs') ? pr.id : path.startsWith('/entities') ? e1.id : q1.id);
    // body ที่ "ถูกต้อง" ทุกเส้น — ถ้าด่านพลาด คำขอจะสำเร็จจริงและข้อมูลเปลี่ยน (เทสต์จึงจับได้)
    const bodyFor = (r) => {
      if (r.method !== 'POST' && r.method !== 'PUT') return undefined;
      const bulk = r.path.endsWith('/bulk');
      if (r.path.startsWith('/entity-pairs')) return r.method === 'PUT' ? { isActive: false } : { entityAId: e1.id, entityBId: e2.id };
      if (r.path.startsWith('/entities')) return bulk ? { items: [ent('hijack-bulk')] } : ent('hijack', r.method === 'PUT' ? { isActive: false } : {});
      return bulk ? { items: [quiz('hijack-bulk')] } : quiz('hijack', r.method === 'PUT' ? { isActive: false } : {});
    };
    const before = await contentFingerprint();
    const results = [];
    for (const [kind, headers] of Object.entries(bearer)) {
      for (const r of routes) {
        const path = '/api' + r.path.replace(/:[A-Za-z]+/g, String(idFor(r.path)));
        results.push({ kind, route: `${r.method} ${r.path}`, status: (await api(r.method, path, bodyFor(r), headers)).status });
      }
    }
    const notDenied = results.filter((x) => x.status !== 401);
    check(`Bearer สมาชิกและ guest (ไม่มี ADMIN_KEY) → 401 ทุกเส้นทุก method (${results.length} คำขอ)`, results.length === routes.length * 2 && notDenied.length === 0, JSON.stringify(notDenied));
    const afterFp = await contentFingerprint();
    check('หลังถูกปฏิเสธ: จำนวนแถวและเนื้อหาของ entities · entity_pairs · quiz_questions เท่าเดิมทุกไบต์ (ไม่มีการเขียน/แก้/ลบหลุดผ่านด่าน)', isDeepStrictEqual(before, afterFp), JSON.stringify([before, afterFp]));
    const stillThere = [(await api('GET', `/api/entities?q=${encodeURIComponent(P + ' g')}`)).body.total, (await api('GET', `/api/quiz-questions?q=${encodeURIComponent(P + ' คำถาม g')}`)).body.total, (await api('GET', `/api/entity-pairs?entityId=${e1.id}`)).body.total];
    check('ข้อมูลที่เตรียมไว้ยังอยู่ครบด้วย ADMIN_KEY (entity 2 · คำถาม 1 · คู่ 1) · ไม่มีแถว hijack', isDeepStrictEqual(stillThere, [2, 1, 1]) && (await api('GET', `/api/entities?q=hijack`)).body.total === 0, JSON.stringify(stillThere));
    await api('POST', '/api/quiz-questions', quiz('control'));
    check('ตัวควบคุม: เขียนด้วย ADMIN_KEY แล้วตัวตรวจข้อมูลเห็นการเปลี่ยนแปลง (กันตัวตรวจที่ผ่านเสมอ)', !isDeepStrictEqual(before, await contentFingerprint()));

    // ── 2) อักขระ HTML ไป-กลับเป็นข้อความล้วน (ฝั่ง server) ──
    console.log('\n[2] TP-2408 ข้อ 3 (ฝั่ง API) — อักขระ HTML ไป-กลับเป็นข้อความล้วน');
    const nasty = {
      nameEn: `${P}<img src=x onerror=alert(1)> & "q" 'z'`,
      nameTh: `${P} <b>ไทย</b> &amp; &lt;script&gt;alert(1)&lt;/script&gt; "ฉ"`,
      category: `${P}-<i>cat</i>&"`,
    };
    const eh = await api('POST', '/api/entities', { entityType: 'club', ...nasty, difficulty: 'ยาก' });
    check('สร้าง entity ที่มี <img onerror> · & · " · \' · &amp; · &lt; ได้ 201 และค่าที่ตอบกลับตรงตัวอักษรที่ส่ง (ไม่ escape ซ้ำ ไม่ตัดแท็ก ไม่ decode)',
      eh.status === 201 && eh.body.entity.name_en === nasty.nameEn && eh.body.entity.name_th === nasty.nameTh && eh.body.entity.category === nasty.category, JSON.stringify(eh.body));
    const ehList = await api('GET', `/api/entities?q=${encodeURIComponent('<img src=x')}`);
    const got = ehList.body.entities?.find((e) => e.id === eh.body.entity.id);
    check('อ่านกลับจากรายการ (ค้นด้วยตัวอักษร <img) ได้ค่าเดิมทุกตัวอักษร', Boolean(got) && got.name_en === nasty.nameEn && got.name_th === nasty.nameTh && got.category === nasty.category, JSON.stringify(ehList.body).slice(0, 300));
    check('response เป็น application/json + nosniff (เบราว์เซอร์ไม่ตีความเป็น HTML) และตัวอักษรอยู่ในตัว JSON ตามเดิม',
      String(ehList.headers.get('content-type')).startsWith('application/json') && ehList.headers.get('x-content-type-options') === 'nosniff' && ehList.text.includes('<img src=x onerror=alert(1)>'), String(ehList.headers.get('content-type')));
    const metaCats = (await api('GET', '/api/entities/meta')).body.categories;
    check('meta: หมวดที่มีอักขระ HTML คืนตามตัวอักษร', metaCats.some((c) => c.category === nasty.category));

    const nastyQ = { questionTh: `${P}<script>alert("x")</script> & ?`, choiceA: '<b>ก</b>', choiceB: 'a & b', choiceC: '"ค"', choiceD: "'ง' <img src=x onerror=alert(2)>", correctChoice: 'c', category: `${P}-<u>q</u>`, difficulty: 'กลาง' };
    const qh = await api('POST', '/api/quiz-questions', nastyQ);
    const qRow = qh.body?.question;
    check('สร้างคำถามที่มี <script> ในคำถาม และ HTML/&/"/\' ในตัวเลือกได้ 201 ค่าตรงตัวอักษร',
      qh.status === 201 && qRow.question_th === nastyQ.questionTh && qRow.choice_a === nastyQ.choiceA && qRow.choice_b === nastyQ.choiceB && qRow.choice_c === nastyQ.choiceC && qRow.choice_d === nastyQ.choiceD && qRow.category === nastyQ.category, JSON.stringify(qh.body));
    const qList = (await api('GET', `/api/quiz-questions?q=${encodeURIComponent('<script>alert')}`)).body.questions?.find((q) => q.id === qRow.id);
    check('อ่านกลับจากรายการได้ค่าเดิมทุกช่อง', Boolean(qList) && qList.question_th === nastyQ.questionTh && qList.choice_d === nastyQ.choiceD);
    const picked = (await quizQuestionRepository.findRandomMany(ALL)).find((q) => q.id === qRow.id);
    check('ชุดที่เกมสุ่มส่งให้ผู้เล่นมีค่าเดิม (ข้อความล้วน — ให้ client แสดงเป็นข้อความ)', Boolean(picked) && picked.question_th === nastyQ.questionTh && picked.choice_a === nastyQ.choiceA && picked.choice_d === nastyQ.choiceD);

    const eh2 = await api('POST', '/api/entities', { entityType: 'club', nameEn: `${P}<x> 2`, nameTh: `${P} <x> ไทย 2`, difficulty: 'ยาก' });
    const hp = await api('POST', '/api/entity-pairs', { entityAId: eh.body.entity.id, entityBId: eh2.body.entity.id });
    const hpRow = (await api('GET', `/api/entity-pairs?entityId=${eh.body.entity.id}`)).body.entityPairs?.[0];
    check('รายการคู่คำคืนชื่อทั้งสองฝั่งที่มี HTML ตามตัวอักษร', hp.status === 201 && hpRow?.entity_a_name_en?.length > 0 && [hpRow.entity_a_name_th, hpRow.entity_b_name_th].includes(nasty.nameTh) && [hpRow.entity_a_name_en, hpRow.entity_b_name_en].includes(nasty.nameEn), JSON.stringify(hpRow));

    // ── 3) แก้ผ่าน API แล้วเกมถัดไปใช้ค่าใหม่ ──
    console.log('\n[3] TP-2408 ข้อ 6 — แก้ผ่าน API แล้วการสุ่มของเกมถัดไปใช้ค่าใหม่ (3 โหมด · ไม่ต้องรีสตาร์ต)');

    // 3a) ใครคือใคร — entity เดี่ยว · startRound ใส่ผู้เล่นเท่าจำนวน entity ที่เปิดอยู่ = ได้ครบทุกตัว (ผลแน่นอน)
    const w1 = (await api('POST', '/api/entities', ent('w1', { difficulty: 'ง่าย' }))).body.entity;
    const w2 = (await api('POST', '/api/entities', ent('w2', { difficulty: 'ง่าย' }))).body.entity;
    const idsA = await activeEntityIds();
    check('[ใครคือใคร] เพิ่ม entity 2 ตัวผ่าน API → ตัวสุ่มของเกมเลือกได้ทั้งสองทันที', idsA.includes(w1.id) && idsA.includes(w2.id));
    const startWhoami = async (tag) => {
      const n = (await entityRepository.findRandomMany(ALL, null, WHOAMI_ENTITY_TYPES)).length; // เกมสุ่มเฉพาะนักเตะ/โค้ช
      const room = fakeRoom(`${P}-w-${tag}`, 'whoami', n);
      await whoamiMode.startRound(room);
      return room;
    };
    const dealt = (room, name) => [...room.assignments.values()].includes(name);
    const roomA = await startWhoami('a');
    check('[ใครคือใคร] startRound จริงของโหมด (ผู้เล่น = จำนวนนักเตะ/โค้ชที่เปิด) แจกตัวที่เพิ่งเพิ่มอยู่ในชุด', dealt(roomA, `${P} ไทย w1`) && dealt(roomA, `${P} ไทย w2`));
    check('[ใครคือใคร] ตัวกรองความยาก: w2 (ง่าย) ไม่อยู่ในชุด "ยาก"', !(await activeEntityIds('ยาก')).includes(w2.id));
    const renamed = await api('PUT', `/api/entities/${w1.id}`, ent('w1', { nameTh: `${P} ไทย w1 <แก้แล้ว>`, difficulty: 'ยาก' }));
    const rowAfterEdit = (await entityRepository.findRandomMany(ALL)).find((e) => e.id === w1.id);
    check('[ใครคือใคร] แก้ชื่อ + ความยากผ่าน API → ตัวสุ่มคืนชื่อใหม่ · เข้าชุด "ยาก" ทันที', renamed.status === 200 && rowAfterEdit.name_th === `${P} ไทย w1 <แก้แล้ว>` && (await activeEntityIds('ยาก')).includes(w1.id), JSON.stringify(rowAfterEdit));
    const roomB = await startWhoami('b');
    check('[ใครคือใคร] startRound ถัดไปแจกชื่อใหม่ (ไม่ใช่ชื่อเก่า)', dealt(roomB, `${P} ไทย w1 <แก้แล้ว>`) && !dealt(roomB, `${P} ไทย w1`));
    await api('PUT', `/api/entities/${w1.id}`, { ...ent('w1', { nameTh: `${P} ไทย w1 <แก้แล้ว>`, difficulty: 'ยาก' }), isActive: false });
    const roomC = await startWhoami('c');
    check('[ใครคือใคร] ปิด w1 ผ่าน API → ไม่ถูกเลือกอีก (ตัวสุ่ม + startRound) · w2 ที่ยังเปิดอยู่ยังถูกเลือก', !(await activeEntityIds()).includes(w1.id) && !dealt(roomC, `${P} ไทย w1 <แก้แล้ว>`) && dealt(roomC, `${P} ไทย w2`));
    check('[ใครคือใคร] ลบ w2 ผ่าน API → ไม่ถูกเลือกอีก', (await api('DELETE', `/api/entities/${w2.id}`)).status === 204 && !(await activeEntityIds()).includes(w2.id));
    await api('PUT', `/api/entities/${w1.id}`, { ...ent('w1', { nameTh: `${P} ไทย w1 <แก้แล้ว>`, difficulty: 'ยาก' }), isActive: true });
    check('[ใครคือใคร] เปิด w1 กลับ → ถูกเลือกได้อีกทันที', (await activeEntityIds()).includes(w1.id));

    // 3b) ทายคำถาม
    const bulkQ = await api('POST', '/api/quiz-questions/bulk', { items: [quiz('bulk-new', { difficulty: 'ยาก' })] });
    const qa = (await api('POST', '/api/quiz-questions', quiz('sel'))).body.question;
    const qIds = await activeQuestionIds();
    check('[ทายคำถาม] เพิ่มผ่าน API (ทีละข้อ + bulk) → ตัวสุ่มของเกมเลือกได้ทันที', bulkQ.status === 201 && qIds.includes(qa.id) && (await quizQuestionRepository.findRandomMany(ALL)).some((q) => q.question_th === quiz('bulk-new').questionTh));
    check('[ทายคำถาม] ตัวกรองความยาก: ข้อ bulk (ยาก) อยู่ในชุด "ยาก" · ข้อปกติ (กลาง) ไม่อยู่', (await quizQuestionRepository.findRandomMany(ALL, 'ยาก')).some((q) => q.question_th === quiz('bulk-new').questionTh) && !(await quizQuestionRepository.findRandomMany(ALL, 'ยาก')).some((q) => q.id === qa.id));
    const qEdit = await api('PUT', `/api/quiz-questions/${qa.id}`, quiz('sel', { questionTh: `${P} คำถาม sel แก้แล้ว`, choiceA: 'ใหม่ A', correctChoice: 'd' }));
    const qRowNew = (await quizQuestionRepository.findRandomMany(ALL)).find((q) => q.id === qa.id);
    check('[ทายคำถาม] แก้ข้อความ ตัวเลือก และเฉลยผ่าน API → ตัวสุ่มคืนค่าใหม่ทั้งหมด', qEdit.status === 200 && qRowNew.question_th === `${P} คำถาม sel แก้แล้ว` && qRowNew.choice_a === 'ใหม่ A' && qRowNew.correct_choice === 'd', JSON.stringify(qRowNew));
    // startRound สุ่ม 8 ข้อจากทั้งหมด — ถ้าคลังใหญ่กว่า 8 เป็นการสุ่ม จึงลองซ้ำจนเจอ (เจอแน่ในไม่กี่ครั้ง) ส่วน "ไม่เจอ" ลองจำนวนครั้งตามขนาดคลัง
    const shownChoices = (q) => ['a', 'b', 'c', 'd'].map((c) => q[`choice_${c}`]).sort().join();
    const startsSeeing = async (code, qid, maxTries) => {
      const room = fakeRoom(code, 'quiz', 1);
      for (let i = 1; i <= maxTries; i++) {
        await quizMode.startRound(room);
        const q = room.quizQuestions.find((x) => x.id === qid);
        if (q) return { tries: i, q };
      }
      return null;
    };
    const nActive = (await activeQuestionIds()).length;
    const tries = Math.min(600, 40 * Math.ceil(nActive / 8) + 40);
    const seen = await startsSeeing(`${P}-qz1`, qa.id, tries);
    check('[ทายคำถาม] startRound จริงของโหมดแจกข้อที่เพิ่งแก้ พร้อมค่าใหม่ (ข้อความ · ตัวเลือก · เฉลย)', Boolean(seen) && seen.q.question_th === `${P} คำถาม sel แก้แล้ว` && shownChoices(seen.q) === ['ใหม่ A', 'ข', 'ค', 'ง'].sort().join() && seen.q[`choice_${seen.q.correct_choice}`] === 'ง', `ลอง ${tries} ครั้ง`); // server สลับตำแหน่งตัวเลือกตอนเริ่มเกม (GP-3)
    await api('PUT', `/api/quiz-questions/${qa.id}`, { ...quiz('sel', { questionTh: `${P} คำถาม sel แก้แล้ว`, choiceA: 'ใหม่ A', correctChoice: 'd' }), isActive: false });
    check('[ทายคำถาม] ปิดข้อนี้ผ่าน API → ตัวสุ่มไม่คืน · startRound ซ้ำหลายรอบไม่แจกข้อนี้อีก', !(await activeQuestionIds()).includes(qa.id) && (await startsSeeing(`${P}-qz2`, qa.id, tries)) === null);
    await api('PUT', `/api/quiz-questions/${qa.id}`, { ...quiz('sel', { questionTh: `${P} คำถาม sel แก้แล้ว`, choiceA: 'ใหม่ A', correctChoice: 'd' }), isActive: true });
    check('[ทายคำถาม] เปิดกลับ → ถูกเลือกได้อีก', (await activeQuestionIds()).includes(qa.id));
    check('[ทายคำถาม] ลบผ่าน API → ไม่ถูกเลือกอีก', (await api('DELETE', `/api/quiz-questions/${qa.id}`)).status === 204 && !(await activeQuestionIds()).includes(qa.id));

    // 3c) แกะดำ — findRandomPair คืนคู่เดียวแบบสุ่ม จึงสุ่มซ้ำจนเจอ (ขอบเขตแน่นอนตามขนาดคลัง) · "ไม่เจอ" = สุ่มซ้ำจำนวนมาก
    const bsA = (await api('POST', '/api/entities', ent('bsA', { entityType: 'club' }))).body.entity;
    const bsB = (await api('POST', '/api/entities', ent('bsB', { entityType: 'club' }))).body.entity;
    const bsPair = (await api('POST', '/api/entity-pairs', { entityAId: bsA.id, entityBId: bsB.id })).body.entityPair;
    const playable = async () => (await api('GET', '/api/admin/content-summary')).body.blacksheep.reduce((n, r) => n + r.playable, 0);
    let N = await playable();
    const draw = async (maxTries) => {
      for (let i = 1; i <= maxTries; i++) {
        const r = await entityPairRepository.findRandomPair();
        if (r && r.id === bsPair.id) return r;
      }
      return null;
    };
    const budgetSee = () => Math.min(3000, 40 * N + 200);
    const budgetNever = () => Math.min(1500, 8 * N + 100);
    const got1 = await draw(budgetSee());
    check(`[แกะดำ] เพิ่มคู่ใหม่ผ่าน API → ตัวสุ่มของเกมเลือกคู่นั้นได้ทันที (คู่ที่เล่นได้ทั้งคลัง ${N})`, got1 !== null && [got1.majorityWord, got1.blacksheepWord].sort().join('|') === [bsA.name_th, bsB.name_th].sort().join('|'), JSON.stringify(got1));
    await api('PUT', `/api/entities/${bsA.id}`, ent('bsA', { entityType: 'club', nameTh: `${P} ไทย bsA เปลี่ยนชื่อ` }));
    const got2 = await draw(budgetSee());
    check('[แกะดำ] แก้ชื่อ entity ฝั่งหนึ่งผ่าน API → คู่ที่สุ่มได้ใช้ชื่อใหม่ (ไม่มีแคชชื่อเก่า)', got2 !== null && [got2.majorityWord, got2.blacksheepWord].includes(`${P} ไทย bsA เปลี่ยนชื่อ`) && ![got2.majorityWord, got2.blacksheepWord].includes(bsA.name_th), JSON.stringify(got2));
    await api('PUT', `/api/entity-pairs/${bsPair.id}`, { isActive: false });
    N = await playable();
    check(`[แกะดำ] ปิดคู่ผ่าน API → สุ่มซ้ำ ${budgetNever()} ครั้งไม่เจอคู่นั้นอีก`, (await draw(budgetNever())) === null);
    await api('PUT', `/api/entity-pairs/${bsPair.id}`, { isActive: true });
    N = await playable();
    check('[แกะดำ] เปิดคู่กลับ → ถูกสุ่มได้อีก', (await draw(budgetSee())) !== null);
    const nWithPair = N;
    await api('PUT', `/api/entities/${bsB.id}`, { ...ent('bsB', { entityType: 'club' }), isActive: false });
    N = await playable();
    check(`[แกะดำ] ปิด entity ฝั่งหนึ่งของคู่ (คู่ยังเปิด) → คู่ไม่ถูกสุ่ม (สุ่มซ้ำ ${budgetNever()} ครั้ง) · content-summary นับคู่เล่นได้ลดลง 1`, N === nWithPair - 1 && (await draw(budgetNever())) === null, `${nWithPair} -> ${N}`);
    await api('PUT', `/api/entities/${bsB.id}`, { ...ent('bsB', { entityType: 'club' }), isActive: true });
    N = await playable();
    check('[แกะดำ] เปิด entity กลับ → ถูกสุ่มได้อีก', (await draw(budgetSee())) !== null);
    check('[แกะดำ] ลบคู่ผ่าน API → ไม่ถูกสุ่มอีก', (await api('DELETE', `/api/entity-pairs/${bsPair.id}`)).status === 204 && (await draw(budgetNever())) === null);
  } finally {
    server.close();
    await cleanup();
    const left = (await query('SELECT (SELECT count(*) FROM entities WHERE name_en LIKE $1) + (SELECT count(*) FROM quiz_questions WHERE question_th LIKE $1) + (SELECT count(*) FROM games WHERE room_code LIKE $1) + (SELECT count(*) FROM users WHERE google_id LIKE $1 OR guest_device_hash LIKE $1) AS n', [`${P}%`])).rows[0].n;
    check('[cleanup] ลบข้อมูลทดสอบหมดแล้ว', Number(left) === 0, String(left));
    await closePool();
  }
  console.log(`\nรวม: ${pass} ผ่าน / ${fail} ไม่ผ่าน (โหมด ${releaseMode})`);
  process.exit(fail === 0 ? 0 : 1);
})().catch(async (e) => {
  console.error('ล้มระหว่างเทสต์:', e);
  try { await cleanup(); await closePool(); } catch (_) { /* ไม่มีอะไรทำต่อ */ }
  process.exit(1);
});

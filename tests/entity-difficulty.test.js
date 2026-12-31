// คลังคำสองระดับ ง่าย / ยาก บนฐานที่มีแถว 'กลาง' จริง (T-2904 · T-2902 · design.md §2.16 (ข) · R-26 · test-plan.md TP-2.16 ข้อ 1–7)
//
// ไม่มี migration: ฐานยังรับ 'กลาง' (CHECK ยังอยู่ · DEFAULT ยังเป็น 'กลาง') และแถวเดิมที่เป็น 'กลาง' ไม่ถูกแปลง →
// ฐานมี "ยาก" สองรูป — เทสต์นี้ต้องใส่แถว 'กลาง' ลงฐานจริง (INSERT ตรง ๆ เพราะ API ปฏิเสธการเขียน 'กลาง' แล้ว) ไม่งั้นทุกเคสผ่านโดยไม่ได้พิสูจน์อะไร
//
// ใช้ **ฐานชั่วคราว** fbs_edtest_* ที่สร้าง/migrate/seed/ลบเอง — ไม่แตะฐาน dev (ต้องมี role ที่ CREATEDB: ตั้ง MIGTEST_ADMIN_URL ให้ชี้ localhost)
// รันได้ทั้ง RELEASE_MODE=full และ beta (เส้นคลังคำของแอดมินเปิดทั้งสองโหมด · run.js รันให้ทั้งสองโหมด)
//
//   [1] ข้อ 7  สภาพฐานไม่เปลี่ยน (CHECK/DEFAULT) · seed ผ่านและไม่แทรกแถว 'กลาง' (ข้อ 5) · ใส่แถวทดสอบ 'กลาง' จริง
//   [2] ข้อ 1  สแกนทุก response ของคลังคำ — ไม่มีค่า 'กลาง' (รายการ · คู่ · summary · meta · ชุดที่ส่งให้เกม)
//   [3] ข้อ 2·3 กรอง · สุ่ม · นับ: 'ยาก' รวมแถว 'กลาง' · 'ง่าย' ได้เฉพาะ 'ง่าย' · ระดับของคู่
//   [4] ข้อ 4  POST/PUT/bulk/query ที่ส่ง 'กลาง' → 400 ข้อมูลไม่เปลี่ยน · ไม่ส่งระดับ → เก็บ 'ยาก' · แก้แถวกลางเดิม = เก็บค่าที่เลือก
//   [5] ข้อ 6  quiz_questions ยัง 3 ระดับ ไม่แปลง
//   [6] ข้อ 7  แหล่งที่มา: enums แยกรายการ · ไม่มีคิวรีของคลังคำอ่านคอลัมน์ดิบ
process.env.RELEASE_MODE = process.env.RELEASE_MODE || 'full';
process.env.JWT_SECRET = require('crypto').randomBytes(36).toString('base64url');

const path = require('path');
const fs = require('fs');
const http = require('http');
const { spawnSync } = require('child_process');
const { Client } = require('pg');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const ROOT = path.join(__dirname, '..');
const rid = Math.random().toString(36).slice(2, 8);
const DB_NAME = `fbs_edtest_${rid}`;
const adminUrl = new URL(process.env.MIGTEST_ADMIN_URL || process.env.DATABASE_URL);
adminUrl.pathname = '/postgres';
const tempUrl = new URL(adminUrl);
tempUrl.pathname = '/' + DB_NAME;
process.env.DATABASE_URL = tempUrl.toString(); // ต้องตั้งก่อน require โค้ด server

let pass = 0;
let fail = 0;
const check = (name, ok, extra = '') => {
  if (ok) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' :: ' + extra : '')); }
};
const section = (t) => console.log(`\n[${t}]`);
const MID = 'กลาง';
const HARD = 'ยาก';
const EASY = 'ง่าย';
// มีค่า 'กลาง' เป็นค่าของฟิลด์ใดก็ตามในโครงสร้างนี้ไหม (เทียบทั้งค่า ไม่ใช่ substring — ชื่อคำอาจมีพยางค์ "กลาง")
const hasMid = (v) => v === MID || (Array.isArray(v) ? v.some(hasMid) : v !== null && typeof v === 'object' ? Object.values(v).some(hasMid) : false);

async function admin(sql) {
  const c = new Client({ connectionString: adminUrl.toString() });
  await c.connect();
  try { return await c.query(sql); } finally { await c.end(); }
}
function script(name) {
  const r = spawnSync(process.execPath, [path.join(ROOT, 'server', 'scripts', name)], { env: { ...process.env }, encoding: 'utf8', cwd: ROOT, timeout: 120000 });
  return { status: r.status, out: `${r.stdout || ''}${r.stderr || ''}` };
}
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

(async () => {
  if (!['localhost', '127.0.0.1', '::1'].includes(adminUrl.hostname)) throw new Error('MIGTEST_ADMIN_URL / DATABASE_URL ต้องชี้ localhost');
  try {
    await admin(`CREATE DATABASE ${DB_NAME}`);
  } catch (err) {
    check('สร้างฐานชั่วคราวได้ (role ต้องมี CREATEDB — ตั้ง MIGTEST_ADMIN_URL)', false, err.message);
    console.log(`\nรวม: ${pass} ผ่าน / ${fail} ไม่ผ่าน`);
    process.exit(1);
  }

  let server;
  let closePool;
  try {
    const mig = script('db-migrate.js');
    check('migration ผ่าน runner บนฐานว่าง', mig.status === 0, mig.out.slice(-300));
    const seed = script('db-seed.js');
    const seedAgain = script('db-seed.js');
    check('db:seed ผ่าน (รันซ้ำได้)', seed.status === 0 && seedAgain.status === 0, seed.out.slice(-200) + seedAgain.out.slice(-200));

    const createApp = require(ROOT + '/server/src/app');
    const pool = require(ROOT + '/server/src/db/pool');
    closePool = pool.closePool;
    const { query } = pool;
    const { env } = require(ROOT + '/server/src/config/env');
    const { releaseMode } = require(ROOT + '/server/src/config/features');
    const entityRepository = require(ROOT + '/server/src/db/repositories/entityRepository');
    const entityPairRepository = require(ROOT + '/server/src/db/repositories/entityPairRepository');
    const quizQuestionRepository = require(ROOT + '/server/src/db/repositories/quizQuestionRepository');
    const Room = require(ROOT + '/server/src/game/Room');
    if (!env.adminKey) env.adminKey = ['changeme', 'test', 'admin', rid, 'x'.repeat(12)].join('-'); // ค่าทดสอบสร้างตอนรัน ไม่ใช่ความลับจริง
    const KEY = { 'x-admin-key': env.adminKey };

    server = http.createServer(createApp());
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const port = server.address().port;
    const api = async (method, p, body) => {
      const res = await fetch(`http://127.0.0.1:${port}${p}`, { method, headers: { 'content-type': 'application/json', ...KEY }, body: body === undefined ? undefined : JSON.stringify(body) });
      return { status: res.status, body: await res.json().catch(() => null) };
    };
    const P = `qa-ed-${rid}`;
    const ALL = 100000; // มากกว่าจำนวนแถวทั้งตาราง → findRandomMany คืนทุกแถวที่เปิดอยู่ (ผลแน่นอน ไม่ขึ้นกับการสุ่ม)
    const rawDifficulty = async (id) => (await query('SELECT difficulty FROM entities WHERE id = $1', [id])).rows[0]?.difficulty;
    const enc = encodeURIComponent;

    // ── 1) สภาพฐานไม่เปลี่ยน · seed · ใส่แถว 'กลาง' จริง ──
    section(`1. สภาพฐาน · seed · แถวทดสอบ (โหมด ${releaseMode})`);
    const checkDef = (await query("SELECT pg_get_constraintdef(oid) AS d FROM pg_constraint WHERE conrelid = 'entities'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%difficulty%'")).rows.map((r) => r.d).join(' ');
    const colDefault = (await query("SELECT column_default AS d FROM information_schema.columns WHERE table_name = 'entities' AND column_name = 'difficulty'")).rows[0].d;
    check('ไม่แตะฐาน: CHECK ของ entities.difficulty ยังรับ 3 ค่า · DEFAULT ยังเป็น \'กลาง\' (ข้อ 7 · ไม่มี migration)', [EASY, MID, HARD].every((v) => checkDef.includes(v)) && colDefault.includes(MID), `${checkDef} | ${colDefault}`);
    const seeded = (await query('SELECT count(*)::int AS n, count(*) FILTER (WHERE difficulty = $1)::int AS mid, count(*) FILTER (WHERE difficulty = $2)::int AS hard FROM entities', [MID, HARD])).rows[0];
    check('ข้อ 5: db:seed ลงคลังได้และไม่แทรกแถว \'กลาง\' ใหม่ (ทั้ง seed.sql และ headsup-seed.sql) · มีแถว \'ยาก\' แทน', seeded.n > 0 && seeded.mid === 0 && seeded.hard > 0, JSON.stringify(seeded));
    const seededPairs = (await query('SELECT count(*)::int AS n FROM entity_pairs')).rows[0].n;
    check('db:seed ลงคู่คำด้วย (>0)', seededPairs > 0, String(seededPairs));

    const base = {
      entHard: await entityRepository.countByDifficulty(HARD), entEasy: await entityRepository.countByDifficulty(EASY),
      pairHard: await entityPairRepository.countByDifficulty(HARD), pairEasy: await entityPairRepository.countByDifficulty(EASY),
      quizHard: await quizQuestionRepository.countByDifficulty(HARD), quizMid: await quizQuestionRepository.countByDifficulty(MID),
    };

    // E1 กลาง · E2 ยาก · E3 ง่าย · E4 กลาง (club) · E5 ง่าย (club) · E6 กลางที่ปิดใช้งาน
    const spec = [['E1', 'player', MID, true], ['E2', 'player', HARD, true], ['E3', 'player', EASY, true], ['E4', 'club', MID, true], ['E5', 'club', EASY, true], ['E6', 'player', MID, false]];
    const E = {};
    for (const [tag, type, difficulty, active] of spec) {
      const r = await query('INSERT INTO entities (entity_type, name_en, name_th, category, difficulty, is_active) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id', [type, `${P} ${tag}`, `${P} ไทย ${tag}`, `${P}-cat`, difficulty, active]);
      E[tag] = r.rows[0].id;
    }
    const pairIds = {};
    for (const [tag, a, b] of [['PA', 'E1', 'E3'], ['PB', 'E3', 'E5'], ['PC', 'E2', 'E3'], ['PD', 'E1', 'E4'], ['PE', 'E6', 'E3']]) {
      pairIds[tag] = (await query('INSERT INTO entity_pairs (entity_a_id, entity_b_id) VALUES ($1, $2) RETURNING id', [E[a], E[b]])).rows[0].id;
    }
    const quizIns = async (suffix, difficulty) => (await query(
      "INSERT INTO quiz_questions (question_th, choice_a, choice_b, choice_c, choice_d, correct_choice, category, difficulty) VALUES ($1, 'ก', 'ข', 'ค', 'ง', 'a', $2, $3) RETURNING id", [`${P} คำถาม ${suffix}`, `${P}-quiz`, difficulty])).rows[0].id;
    const Q = { mid: await quizIns('mid', MID), hard: await quizIns('hard', HARD), easy: await quizIns('easy', EASY) };
    const raws = await Promise.all([E.E1, E.E4, E.E6, E.E2, E.E3].map(rawDifficulty));
    check('แถวทดสอบอยู่ในฐานเป็นค่าดิบจริง: E1 E4 E6 = \'กลาง\' · E2 = \'ยาก\' · E3 = \'ง่าย\' (ไม่งั้นทุกเคสด้านล่างไม่พิสูจน์อะไร)', raws.join() === [MID, MID, MID, HARD, EASY].join(), raws.join());
    const mine = new Set(Object.values(E));

    // ── 2) ข้อ 1: ไม่มี response ใดของคลังคำที่มี 'กลาง' ──
    section('2. ข้อ 1 / R-26 — แถว \'กลาง\' ออกมาเป็น \'ยาก\' ในทุก response');
    const listMine = await api('GET', `/api/entities?q=${enc(P)}`);
    const byName = (rows) => Object.fromEntries(rows.map((r) => [r.name_en.slice(P.length + 1), r.difficulty]));
    check('รายการแอดมิน (q) 200 · total 6 · ไม่มี \'กลาง\' ในค่าใดเลย', listMine.status === 200 && listMine.body.total === 6 && !hasMid(listMine.body) && !JSON.stringify(listMine.body).includes(`"${MID}"`), JSON.stringify(listMine.body).slice(0, 200));
    check('แถวที่ฐานเก็บ \'กลาง\' (E1 E4 E6) แสดงเป็น \'ยาก\' · E2 \'ยาก\' · E3 E5 \'ง่าย\'', JSON.stringify(byName(listMine.body.entities)) === JSON.stringify({ E6: HARD, E5: EASY, E4: HARD, E3: EASY, E2: HARD, E1: HARD }), JSON.stringify(byName(listMine.body.entities)));
    const listAll = await api('GET', '/api/entities');
    check('รายการแอดมินทั้งคลัง (ไม่กรอง · รวมคลัง seed) ไม่มี \'กลาง\' · ครบทุกแถว', listAll.status === 200 && listAll.body.total === listAll.body.entities.length && !hasMid(listAll.body), `${listAll.status} ${listAll.body?.total}`);
    const meta = await api('GET', '/api/entities/meta');
    check('meta ของคลังคำ: difficulties = [ง่าย, ยาก] (2 ค่า) · ไม่มี \'กลาง\'', meta.status === 200 && meta.body.difficulties.join() === `${EASY},${HARD}` && !hasMid(meta.body), JSON.stringify(meta.body.difficulties));
    const pairsMine = await api('GET', `/api/entity-pairs?q=${enc(P)}`);
    const pairRow = (id) => pairsMine.body.entityPairs.find((p) => p.id === id);
    check('ระดับของคำในคู่ (entity_a/b_difficulty) ไม่มี \'กลาง\' · 5 คู่ครบ', pairsMine.status === 200 && pairsMine.body.total === 5 && !hasMid(pairsMine.body), JSON.stringify(pairsMine.body).slice(0, 200));
    const lv = (id) => [pairRow(id).entity_a_difficulty, pairRow(id).entity_b_difficulty].sort().join();
    check('PA (กลาง+ง่าย) → ยาก,ง่าย · PD (กลาง+กลาง) → ยาก,ยาก · PB (ง่าย+ง่าย) → ง่าย,ง่าย', lv(pairIds.PA) === [HARD, EASY].sort().join() && lv(pairIds.PD) === [HARD, HARD].join() && lv(pairIds.PB) === [EASY, EASY].join(), JSON.stringify([lv(pairIds.PA), lv(pairIds.PD), lv(pairIds.PB)]));
    const pairsAll = await api('GET', '/api/entity-pairs');
    check('รายการคู่ทั้งคลังไม่มี \'กลาง\'', pairsAll.status === 200 && !hasMid(pairsAll.body));
    const cs = await api('GET', '/api/admin/content-summary');
    const wRows = cs.body.whoami.filter((r) => r.category === `${P}-cat`);
    const cell = (type, d) => wRows.filter((r) => r.entityType === type && r.difficulty === d);
    check('content-summary (whoami) ไม่มี \'กลาง\' · ตัวเลขรวมแถว กลาง+ยาก เป็นกลุ่มเดียว: player ยาก = total 3 active 2 (E1 E2 E6) · player ง่าย 1/1 · club ยาก 1/1 · club ง่าย 1/1 · ไม่มีกลุ่มซ้ำ',
      cs.status === 200 && !hasMid(cs.body.whoami) && wRows.length === 4 && cell('player', HARD).length === 1 && cell('player', HARD)[0].total === 3 && cell('player', HARD)[0].active === 2
      && cell('player', EASY)[0].total === 1 && cell('club', HARD)[0].total === 1 && cell('club', EASY)[0].total === 1, JSON.stringify(wRows));
    check('content-summary (blacksheep) ไม่มี \'กลาง\' และยังนับคู่ได้ (5 คู่ · เล่นได้ 4 — PE มี E6 ที่ปิดอยู่)', !hasMid(cs.body.blacksheep) && cs.body.blacksheep.filter((r) => r.category === `${P}-cat`).reduce((n, r) => n + r.total, 0) === 5 && cs.body.blacksheep.filter((r) => r.category === `${P}-cat`).reduce((n, r) => n + r.playable, 0) === 4, JSON.stringify(cs.body.blacksheep.filter((r) => r.category === `${P}-cat`)));
    const dealt = await entityRepository.findRandomMany(ALL);
    const dealtHard = await entityRepository.findRandomMany(ALL, HARD);
    check('ชุดคำที่ส่งให้เกม (findRandomMany ทั้งสองแบบ) ไม่มี \'กลาง\' · E1 อยู่ในชุดเป็น \'ยาก\'', !hasMid(dealt) && !hasMid(dealtHard) && dealt.find((e) => e.id === E.E1)?.difficulty === HARD && dealtHard.find((e) => e.id === E.E1)?.difficulty === HARD);

    // ── 3) ข้อ 2 · 3: กรอง · สุ่ม · นับ ──
    section('3. ข้อ 2 · 3 — \'ยาก\' รวมแถว \'กลาง\' · \'ง่าย\' ได้เฉพาะ \'ง่าย\' · ระดับของคู่');
    const idsOf = (rows) => rows.map((r) => r.id).filter((id) => mine.has(id)).sort((x, y) => x - y).join();
    const want = (...tags) => tags.map((t) => E[t]).sort((x, y) => x - y).join();
    const fHard = await api('GET', `/api/entities?q=${enc(P)}&difficulty=${enc(HARD)}`);
    const fEasy = await api('GET', `/api/entities?q=${enc(P)}&difficulty=${enc(EASY)}`);
    const fHardOn = await api('GET', `/api/entities?q=${enc(P)}&difficulty=${enc(HARD)}&active=true`);
    check('ตัวกรองแอดมิน difficulty=ยาก → E1 E2 E4 E6 (รวมแถวกลาง) · ง่าย → E3 E5 เท่านั้น', idsOf(fHard.body.entities) === want('E1', 'E2', 'E4', 'E6') && fHard.body.total === 4 && idsOf(fEasy.body.entities) === want('E3', 'E5') && fEasy.body.total === 2, JSON.stringify([fHard.body.total, fEasy.body.total]));
    check('ตัวกรอง ยาก + active=true → E1 E2 E4 (ไม่มี E6 ที่ปิด) · ทุกแถวในผลแสดง \'ยาก\'', idsOf(fHardOn.body.entities) === want('E1', 'E2', 'E4') && fHard.body.entities.every((e) => e.difficulty === HARD) && !hasMid(fHard.body));
    check('findRandomMany(null) = E1…E5 (ปิดไม่ถูกสุ่ม) · (ยาก) = E1 E2 E4 · (ง่าย) = E3 E5', idsOf(dealt) === want('E1', 'E2', 'E3', 'E4', 'E5') && idsOf(dealtHard) === want('E1', 'E2', 'E4') && idsOf(await entityRepository.findRandomMany(ALL, EASY)) === want('E3', 'E5'));
    const hardRoom = new Room({ code: `${P}-r`, hostId: 'p0', hostNickname: 'p0', hostSocketId: null, hostRejoinToken: 't0', hostUserId: null, hostAvatar: null, mode: 'whoami', initialClueRounds: 1, difficulty: 'hard' });
    check('ห้อง Hard (room.contentDifficulty) สุ่มคำได้จากแถวที่ฐานเก็บ \'กลาง\' ด้วย: E1 E2 E4', hardRoom.contentDifficulty() === HARD && idsOf(await entityRepository.findRandomMany(ALL, hardRoom.contentDifficulty())) === want('E1', 'E2', 'E4'));
    const TYPES = ['player', 'coach'];
    const typed = await entityRepository.findRandomMany(ALL, null, TYPES);
    const typedHard = await entityRepository.findRandomMany(ALL, HARD, TYPES);
    check('กรองชนิด (ใครคือใคร): ได้เฉพาะนักเตะ/โค้ช · countByDifficulty นับชุดเดียวกับที่สุ่ม', typed.length > 0 && typed.every((e) => TYPES.includes(e.entity_type)) && await entityRepository.countByDifficulty(HARD, TYPES) === typedHard.length && typedHard.every((e) => TYPES.includes(e.entity_type)), JSON.stringify([typed.length, typedHard.length]));
    const entHard = await entityRepository.countByDifficulty(HARD);
    const entEasy = await entityRepository.countByDifficulty(EASY);
    check('entityRepository.countByDifficulty: ยาก +3 (E1 E2 E4 — ไม่นับ E6 ที่ปิด) · ง่าย +2', entHard === base.entHard + 3 && entEasy === base.entEasy + 2, JSON.stringify([entHard - base.entHard, entEasy - base.entEasy]));

    // คู่: PA(กลาง,ง่าย) PB(ง่าย,ง่าย) PC(ยาก,ง่าย) PD(กลาง,กลาง) PE(E6 ปิด) — ปิดคู่อื่นของฐานชั่วคราวเพื่อให้ผลสุ่มแน่นอน
    check('ระดับของคู่: นับเฉพาะคู่ที่เล่นได้ — ยาก +3 (PA PC PD) · ง่าย +1 (PB) · PE ไม่นับ (มี entity ปิด)', await entityPairRepository.countByDifficulty(HARD) === base.pairHard + 3 && await entityPairRepository.countByDifficulty(EASY) === base.pairEasy + 1,
      JSON.stringify([await entityPairRepository.countByDifficulty(HARD) - base.pairHard, await entityPairRepository.countByDifficulty(EASY) - base.pairEasy]));
    await query('UPDATE entity_pairs SET is_active = false WHERE id <> ALL($1::int[])', [Object.values(pairIds)]);
    const hardDraws = new Set();
    const easyDraws = new Set();
    const anyDraws = new Set();
    for (let i = 0; i < 80; i += 1) {
      hardDraws.add((await entityPairRepository.findRandomPair(HARD))?.id);
      easyDraws.add((await entityPairRepository.findRandomPair(EASY))?.id);
      anyDraws.add((await entityPairRepository.findRandomPair())?.id);
    }
    const sortedIds = (set) => [...set].sort((x, y) => x - y).join();
    const wantPairs = (...tags) => tags.map((t) => pairIds[t]).sort((x, y) => x - y).join();
    check('findRandomPair(ยาก) สุ่มได้เฉพาะ PA PC PD (คู่ที่มีคำกลาง/ยาก) · ไม่เคยได้ PB (ง่ายล้วน) หรือ PE', sortedIds(hardDraws) === wantPairs('PA', 'PC', 'PD'), sortedIds(hardDraws));
    check('findRandomPair(ง่าย) ได้เฉพาะ PB (คู่ที่ทั้งสองฝั่งง่าย — PA ที่มีคำกลางเป็นคู่ยากจึงไม่ใช่)', sortedIds(easyDraws) === wantPairs('PB'), sortedIds(easyDraws));
    check('findRandomPair() ไม่กรอง → ได้ทุกคู่ที่เล่นได้ (PA PB PC PD) ไม่รวม PE', sortedIds(anyDraws) === wantPairs('PA', 'PB', 'PC', 'PD'), sortedIds(anyDraws));
    const pairDraw = await entityPairRepository.findRandomPair(HARD);
    check('คู่ที่สุ่มได้ไม่มี \'กลาง\' ในค่าใด (ฟิลด์ที่ส่งให้เกม)', !hasMid(pairDraw) && Boolean(pairDraw.majorityWord && pairDraw.blacksheepWord));

    // ── 4) ข้อ 4: การเขียน ──
    section('4. ข้อ 4 — เขียน \'กลาง\' → 400 · ไม่ส่งระดับ → \'ยาก\' · แก้แถวกลางเดิม');
    const body = (tag, extra = {}) => ({ entityType: 'player', nameEn: `${P} ${tag}`, nameTh: `${P} ไทย ${tag}`, category: `${P}-cat`, ...extra });
    const rowsNamed = async (like) => (await query('SELECT count(*)::int AS n FROM entities WHERE name_en LIKE $1', [like])).rows[0].n;
    const badPost = await api('POST', '/api/entities', body('NEW1', { difficulty: MID }));
    check('POST difficulty=กลาง → 400 ไม่มีแถวใหม่', badPost.status === 400 && await rowsNamed(`${P} NEW1`) === 0, JSON.stringify(badPost));
    const badPut = await api('PUT', `/api/entities/${E.E2}`, body('E2', { difficulty: MID }));
    check('PUT difficulty=กลาง (แถว \'ยาก\') → 400 · แถวไม่เปลี่ยน', badPut.status === 400 && await rawDifficulty(E.E2) === HARD, JSON.stringify(badPut));
    const badPutMid = await api('PUT', `/api/entities/${E.E6}`, { ...body('E6', { difficulty: MID }), isActive: true });
    check('PUT difficulty=กลาง ใส่แถวที่ฐานเก็บ \'กลาง\' อยู่แล้ว → 400 · แถวยังเดิม (ไม่ถูกเขียนทับ · ยังปิดอยู่)', badPutMid.status === 400 && await rawDifficulty(E.E6) === MID && (await query('SELECT is_active FROM entities WHERE id = $1', [E.E6])).rows[0].is_active === false);
    const badBulk = await api('POST', '/api/entities/bulk', { items: [body('B1', { difficulty: HARD }), body('B2', { difficulty: MID })] });
    check('POST /bulk ที่มีรายการ \'กลาง\' → 400 ทั้งชุด · ไม่มีแถวใดถูกเพิ่ม (รวมรายการที่ถูกต้อง)', badBulk.status === 400 && await rowsNamed(`${P} B_`) === 0, JSON.stringify(badBulk));
    const badFilter = await api('GET', `/api/entities?difficulty=${enc(MID)}`);
    check('GET ?difficulty=กลาง → 400 (ตัวกรองมีแค่ ง่าย/ยาก)', badFilter.status === 400);
    const noLevel = await api('POST', '/api/entities', body('NEW2'));
    check('POST ไม่ส่งระดับ → 201 เก็บ \'ยาก\' ตรง ๆ (ค่าดิบในฐาน = ยาก ไม่ใช่ DEFAULT \'กลาง\' ของฐาน) · response \'ยาก\'', noLevel.status === 201 && noLevel.body.entity.difficulty === HARD && await rawDifficulty(noLevel.body.entity.id) === HARD, JSON.stringify(noLevel.body));
    const okEasy = await api('POST', '/api/entities', body('NEW3', { difficulty: EASY }));
    const okHard = await api('POST', '/api/entities', body('NEW4', { difficulty: HARD }));
    check('POST ง่าย / ยาก → 201 · response ตรงที่ส่ง · ค่าดิบตรง', okEasy.status === 201 && okEasy.body.entity.difficulty === EASY && okHard.status === 201 && okHard.body.entity.difficulty === HARD && await rawDifficulty(okEasy.body.entity.id) === EASY && await rawDifficulty(okHard.body.entity.id) === HARD);
    const dry = await api('POST', '/api/entities/bulk', { dryRun: true, items: [body('D1')] });
    const bulkOk = await api('POST', '/api/entities/bulk', { items: [body('B3'), body('B4', { difficulty: EASY })] });
    check('bulk ไม่ส่งระดับ → \'ยาก\' (dryRun และเขียนจริง) · response ไม่มี \'กลาง\'', dry.status === 200 && dry.body.entities[0].difficulty === HARD && bulkOk.status === 201 && bulkOk.body.entities.map((e) => e.difficulty).join() === `${HARD},${EASY}` && !hasMid([dry.body, bulkOk.body]) && await rowsNamed(`${P} D1`) === 0, JSON.stringify([dry.body, bulkOk.body]).slice(0, 240));
    const edit = await api('PUT', `/api/entities/${E.E1}`, { ...body('E1', { difficulty: EASY }), isActive: true });
    check('แก้แถวกลางเดิม (E1) แล้วบันทึกเป็น \'ง่าย\' → เก็บ \'ง่าย\' จริง (ค่อย ๆ หายไปเอง) · response ไม่มี \'กลาง\'', edit.status === 200 && edit.body.entity.difficulty === EASY && await rawDifficulty(E.E1) === EASY && !hasMid(edit.body));
    const editHard = await api('PUT', `/api/entities/${E.E4}`, { ...body('E4', { entityType: 'club', difficulty: HARD }), isActive: true });
    check('แก้แถวกลางเดิม (E4) เป็น \'ยาก\' → ฐานเก็บ \'ยาก\' แล้ว (ไม่เหลือ \'กลาง\') · response \'ยาก\'', editHard.status === 200 && editHard.body.entity.difficulty === HARD && await rawDifficulty(E.E4) === HARD);
    const editNone = await api('PUT', `/api/entities/${E.E6}`, body('E6'));
    check('แก้แถวกลางเดิม (E6) โดยไม่ส่งระดับ → \'ยาก\' (ค่าตั้งต้นใหม่ ไม่ใช่ \'กลาง\')', editNone.status === 200 && editNone.body.entity.difficulty === HARD && await rawDifficulty(E.E6) === HARD);

    // ── 5) ข้อ 6: quiz ยัง 3 ระดับ ──
    section('5. ข้อ 6 — quiz_questions ยัง 3 ระดับ ไม่แปลง');
    const qBody = (suffix, extra = {}) => ({ questionTh: `${P} คำถาม ${suffix}`, choiceA: 'ก', choiceB: 'ข', choiceC: 'ค', choiceD: 'ง', correctChoice: 'b', category: `${P}-quiz`, ...extra });
    const qMid = await api('POST', '/api/quiz-questions', qBody('api-mid', { difficulty: MID }));
    const qNone = await api('POST', '/api/quiz-questions', qBody('api-none'));
    const qBad = await api('POST', '/api/quiz-questions', qBody('api-bad', { difficulty: 'โหด' }));
    check('POST quiz difficulty=กลาง → 201 คืน \'กลาง\' (ไม่แปลง) · ไม่ส่ง → ค่าตั้งต้น \'กลาง\' · ค่านอกรายการ → 400', qMid.status === 201 && qMid.body.question.difficulty === MID && qNone.status === 201 && qNone.body.question.difficulty === MID && qBad.status === 400, JSON.stringify([qMid.status, qNone.status, qBad.status]));
    const qMeta = await api('GET', '/api/quiz-questions/meta');
    check('meta ของคำถาม: difficulties = [ง่าย, กลาง, ยาก]', qMeta.status === 200 && qMeta.body.difficulties.join() === `${EASY},${MID},${HARD}`, JSON.stringify(qMeta.body.difficulties));
    const qList = await api('GET', `/api/quiz-questions?q=${enc(P)}`);
    const qMidList = await api('GET', `/api/quiz-questions?q=${enc(P)}&difficulty=${enc(MID)}`);
    check('รายการคำถามคืน \'กลาง\' ตามที่เก็บ (ไม่แปลงเป็นยาก) · กรอง กลาง ได้ 3 ข้อ (ฐาน 1 + API 2) · กรอง ยาก ได้เฉพาะ \'ยาก\' 1 ข้อ',
      qList.body.questions.filter((q) => q.difficulty === MID).length === 3 && qMidList.status === 200 && qMidList.body.total === 3 && (await api('GET', `/api/quiz-questions?q=${enc(P)}&difficulty=${enc(HARD)}`)).body.total === 1);
    const qHardDraw = await quizQuestionRepository.findRandomMany(ALL, HARD);
    const qAllDraw = await quizQuestionRepository.findRandomMany(ALL);
    check('คำถามโหมด Hard (findRandomMany ยาก) ไม่รวมข้อ \'กลาง\' · ไม่กรองได้ครบทุกระดับ · countByDifficulty(ยาก) +1 (ข้อ \'ยาก\' ข้อเดียว) · (กลาง) +3',
      qHardDraw.some((q) => q.id === Q.hard) && !qHardDraw.some((q) => q.id === Q.mid) && qAllDraw.some((q) => q.id === Q.mid) && qAllDraw.some((q) => q.id === Q.easy) && await quizQuestionRepository.countByDifficulty(HARD) === base.quizHard + 1 && await quizQuestionRepository.countByDifficulty(MID) === base.quizMid + 3,
      JSON.stringify([qHardDraw.some((q) => q.id === Q.hard), qHardDraw.some((q) => q.id === Q.mid), await quizQuestionRepository.countByDifficulty(HARD) - base.quizHard, await quizQuestionRepository.countByDifficulty(MID) - base.quizMid]));
    const cs2 = await api('GET', '/api/admin/content-summary');
    check('content-summary (quiz) ยังแยก 3 ระดับ: หมวดทดสอบมีแถว \'กลาง\' · \'ยาก\' · \'ง่าย\'', cs2.body.quiz.filter((r) => r.category === `${P}-quiz` && r.difficulty === MID).length === 1 && cs2.body.quiz.filter((r) => r.category === `${P}-quiz`).map((r) => r.difficulty).sort().join() === [EASY, MID, HARD].sort().join());

    // ── 6) ข้อ 7: แหล่งที่มา ──
    section('6. ข้อ 7 — แหล่งที่มา');
    const enums = require(ROOT + '/server/src/db/enums');
    check('enums.js แยกรายการ: ENTITY_DIFFICULTIES = [ง่าย, ยาก] (ตั้งต้น ยาก) · QUIZ_DIFFICULTIES = 3 ค่า (ตั้งต้น กลาง) · ไม่เหลือรายการร่วม DIFFICULTIES',
      enums.ENTITY_DIFFICULTIES.join() === `${EASY},${HARD}` && enums.DEFAULT_ENTITY_DIFFICULTY === HARD && enums.QUIZ_DIFFICULTIES.join() === `${EASY},${MID},${HARD}` && enums.DEFAULT_QUIZ_DIFFICULTY === MID && enums.DIFFICULTIES === undefined && enums.DEFAULT_DIFFICULTY === undefined);
    const entV = read('server/src/api/validators/entityValidator.js');
    const quizV = read('server/src/api/validators/quizQuestionValidator.js');
    check('validator คลังคำใช้ ENTITY_DIFFICULTIES เท่านั้น · validator คำถามใช้ QUIZ_DIFFICULTIES เท่านั้น (ไม่ปนกัน)', entV.includes('ENTITY_DIFFICULTIES') && !entV.includes('QUIZ_DIFFICULTIES') && quizV.includes('QUIZ_DIFFICULTIES') && !quizV.includes('ENTITY_DIFFICULTIES'));
    // นิพจน์ที่อ่านระดับของ entities ดิบ = คอลัมน์ difficulty ที่นำหน้าด้วย alias ของ entities (e. a. b.) นอก readDifficulty(...)/pairDifficulty(...)
    const stripHelpers = (src) => src.replace(/(?:readDifficulty|pairDifficulty)\([^)]*\)/g, '');
    const repos = ['entityRepository', 'entityPairRepository', 'statsRepository'].map((n) => [n, stripHelpers(read(`server/src/db/repositories/${n}.js`))]);
    const rawReads = repos.flatMap(([n, src]) => (src.match(/\b[eab]\.difficulty\b/g) || []).map(() => n));
    check('ไม่มีคิวรีของคลังคำอ่าน e./a./b.difficulty ดิบ — ทุกจุดผ่าน readDifficulty/pairDifficulty ที่เดียว (entityDifficulty.js)', rawReads.length === 0, rawReads.join());
    const helperUses = ['entityRepository', 'entityPairRepository', 'statsRepository'].map((n) => (read(`server/src/db/repositories/${n}.js`).match(/readDifficulty|pairDifficulty/g) || []).length);
    check('ทุก repository ที่ส่ง/กรองระดับของคลังคำเรียกตัวแปลงที่เดียว (entity · pair · stats ใช้ตัวช่วยครบ)', helperUses.every((n) => n >= 3), helperUses.join());
    const entityDifficultySrc = read('server/src/db/entityDifficulty.js');
    check('การแปลง \'กลาง\' → \'ยาก\' อยู่ในไฟล์เดียว (entityDifficulty.js) — repository อื่นไม่มี CASE WHEN … \'กลาง\' ของตัวเอง', entityDifficultySrc.includes(`'${MID}'`) && repos.every(([, src]) => !src.split(String.fromCharCode(10)).filter((l) => !l.trim().startsWith('//')).join(String.fromCharCode(10)).includes(`'${MID}'`)));
  } finally {
    if (server) server.close();
    if (closePool) await closePool();
    await admin(`DROP DATABASE IF EXISTS ${DB_NAME} WITH (FORCE)`);
    console.log('\n[cleanup]');
    check('ลบฐานชั่วคราวแล้ว', (await admin(`SELECT count(*)::int c FROM pg_database WHERE datname = '${DB_NAME}'`)).rows[0].c === 0);
  }
  console.log(`\nรวม: ${pass} ผ่าน / ${fail} ไม่ผ่าน`);
  process.exit(fail === 0 ? 0 : 1);
})().catch(async (e) => {
  console.error('ล้มระหว่างเทสต์:', e);
  try { await admin(`DROP DATABASE IF EXISTS ${DB_NAME} WITH (FORCE)`); } catch { /* ไม่มีอะไรทำต่อ */ }
  process.exit(1);
});

// T-1010 🔒 · TP-1010 (design.md MD-12 · MD-8 · `security.md` #17) — สคริปต์ server/scripts/reports-purge-context.js
//
// สคริปต์นี้ลบข้อมูลจริง (UPDATE context_text = NULL) → **ทุกเคสรันบนฐานชั่วคราว fbs_migtest_* ที่สร้างเองแล้ว DROP ตอนจบ (แม้เคสล้ม)**
// ไม่แตะฐาน dev (5432) เลย: สคริปต์ถูกรันเป็น child process ที่ถูกบังคับ DATABASE_URL ให้ชี้ฐานชั่วคราวเท่านั้น
// และเคสที่เรียก repository ในโปรเซสนี้ก็ตรวจ current_database() ก่อนเขียนทุกครั้ง
// ต้องมี Postgres จริง + role ที่สร้างฐานได้ (CREATEDB — ตั้ง MIGTEST_ADMIN_URL ได้ เหมือน tests/mobile-schema.test.js) · ไม่ต้องมี pg_dump
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { Client } = require('pg');

const ROOT = path.join(__dirname, '..');
const SCRIPT = path.join(ROOT, 'server', 'scripts', 'reports-purge-context.js');
const { env } = require(ROOT + '/server/src/config/env');
const { migrate, isProductionTarget } = require(ROOT + '/server/src/db/migrate');

let pass = 0;
let fail = 0;
const check = (name, ok, extra = '') => {
  if (ok) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' :: ' + extra : '')); }
};
const section = (t) => console.log(`\n[${t}]`);

const rid = crypto.randomBytes(4).toString('hex');
const createdDbs = [];
const tmp = [];

function adminUrl() {
  const url = new URL(process.env.MIGTEST_ADMIN_URL || env.databaseUrl);
  url.pathname = '/postgres';
  return url;
}
function dbUrl(name) {
  const url = adminUrl();
  url.pathname = '/' + name;
  return url.toString();
}
async function adminQuery(sql) {
  const client = new Client({ connectionString: adminUrl().toString() });
  await client.connect();
  try { return await client.query(sql); } finally { await client.end(); }
}
async function dropAll() {
  for (const name of createdDbs.splice(0)) {
    try { await adminQuery(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`); } catch (e) { console.log(`  (ลบฐานชั่วคราว ${name} ไม่สำเร็จ: ${e.message})`); }
  }
  for (const p of tmp.splice(0)) fs.rmSync(p, { recursive: true, force: true });
}
async function q(db, sql, params) {
  const client = new Client({ connectionString: dbUrl(db) });
  await client.connect();
  try { return await client.query(sql, params); } finally { await client.end(); }
}

// รันสคริปต์จริงเป็น child process — DATABASE_URL ถูกบังคับเป็นฐานชั่วคราวเสมอ (dotenv ไม่ทับค่าที่มีอยู่แล้ว)
function runScript(db, { args = [], days, mode = 'full' } = {}) {
  const childEnv = { ...process.env, DATABASE_URL: dbUrl(db), RELEASE_MODE: mode };
  delete childEnv.MIGTEST_ADMIN_URL;
  if (days === undefined) delete childEnv.REPORT_CONTEXT_RETENTION_DAYS;
  else childEnv.REPORT_CONTEXT_RETENTION_DAYS = days;
  const out = spawnSync(process.execPath, [SCRIPT, ...args], { env: childEnv, encoding: 'utf8', timeout: 60000 });
  return { code: out.status, text: `${out.stdout || ''}${out.stderr || ''}` };
}

// ภาพรวมทั้งตาราง (ทุกคอลัมน์ รวม context_text) — ใช้เทียบ "ไม่เขียนอะไร" แบบไม่ต้องเชื่อ log
async function snapshot(db) {
  return (await q(db, 'SELECT * FROM player_reports ORDER BY id')).rows;
}
const withoutContext = (rows) => rows.map(({ context_text: _context, ...rest }) => rest);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

async function main() {
  console.log('TP-1010 — reports-purge-context.js (ฐานชั่วคราว)');

  section('0. เงื่อนไข: ฐานชั่วคราว');
  if (isProductionTarget({ nodeEnv: 'development', databaseUrl: adminUrl().toString() })) {
    check('ฐานที่ใช้สร้างฐานชั่วคราวเป็นเครื่องตัวเองเท่านั้น', false, 'MIGTEST_ADMIN_URL / DATABASE_URL ต้องชี้ localhost');
    return;
  }
  const db = `fbs_migtest_${rid}_purge`;
  try {
    await adminQuery(`CREATE DATABASE ${db}`);
    createdDbs.push(db);
    check('สร้างฐานชั่วคราวได้ (role ต้องมี CREATEDB)', (await q(db, 'SELECT 1 AS ok')).rows[0].ok === 1);
  } catch (err) {
    check('สร้างฐานชั่วคราวได้ (role ต้องมี CREATEDB)', false, `${err.message} — ตั้ง MIGTEST_ADMIN_URL ให้ชี้ role ที่สร้างฐานได้`);
    return;
  }
  const backupDir = fs.mkdtempSync(path.join(os.tmpdir(), `fbs-purge-${rid}-`));
  tmp.push(backupDir);
  const quiet = { info() {}, warn() {}, error() {} };
  const migrated = await migrate({ connectionString: dbUrl(db), nodeEnv: 'development', log: quiet, backupDir });
  check('migrate ฐานชั่วคราวผ่าน (ตาราง player_reports จริงจาก 0001_baseline)', migrated.exitCode === 0, JSON.stringify([migrated.exitCode, migrated.problems]));

  // ชี้ pool ของโปรเซสนี้ไปฐานชั่วคราวก่อน require repository — แล้วตรวจชื่อฐานซ้ำก่อนเขียนอะไรทุกครั้ง
  env.databaseUrl = dbUrl(db);
  const reportRepository = require(ROOT + '/server/src/db/repositories/reportRepository');
  const { query, closePool } = require(ROOT + '/server/src/db/pool');
  const onTempDb = async () => (await query('SELECT current_database() AS d')).rows[0].d === db;
  check('fixture: pool ในเทสต์ชี้ฐานชั่วคราว ไม่ใช่ฐาน dev', await onTempDb());
  if (!(await onTempDb())) return;

  try {
    // ── fixture ──
    section('1. fixture: รายงานหลายอายุ + สถานะ review ต่างกัน');
    const userIds = [];
    for (const tag of ['t1', 't2', 'r1', 'r2']) {
      const r = await q(db, "INSERT INTO users (account_kind, guest_device_hash, public_name) VALUES ('guest', $1, 'guest' || nextval('guest_name_seq')) RETURNING id", [`hash-purge-${tag}-${rid}`]);
      userIds.push(r.rows[0].id);
    }
    const [target1, target2, rep1, rep2] = userIds;
    const add = async (label, { daysAgo, reporter, target, context, reviewedDaysAgo = null, note = null }) => {
      const r = await q(db,
        `INSERT INTO player_reports (reporter_user_id, reporter_pid, reported_user_id, reported_pid, reported_name, room_code, context_text, created_at, reviewed_at, reviewed_note)
         VALUES ($1, $2, $3, $4, $5, $6, $7, now() - make_interval(days => $8::int), CASE WHEN $9::int IS NULL THEN NULL ELSE now() - make_interval(days => $9::int) END, $10)
         RETURNING id`,
        [reporter, `p-${label}`, target, `tp-${label}`, `qa-${label}`, `QA-P-${rid}`, context, daysAgo, reviewedDaysAgo, note]
      );
      return r.rows[0].id;
    };
    const ids = {
      // พ้น 90 วัน: ยังไม่ review / เพิ่ง review (reviewed_at ต้องไม่ช่วยให้รอด · MD-12 / Q-28 ข)
      old91: await add('old91', { daysAgo: 91, reporter: rep1, target: target1, context: 'ข้อความดิบเก่า 91 วัน' }),
      oldReviewedNow: await add('oldrev', { daysAgo: 200, reporter: rep2, target: target1, context: 'ข้อความเก่ามากแต่เพิ่ง review', reviewedDaysAgo: 0, note: 'ตรวจแล้ว ไม่ผิด' }),
      // ยังไม่ถึงกำหนด: ใหม่ / review ไว้แล้ว (reviewed_at ต้องไม่ทำให้ถูกล้างก่อนเวลา)
      new10: await add('new10', { daysAgo: 10, reporter: rep1, target: target2, context: 'ข้อความใหม่ 10 วัน' }),
      new30Reviewed: await add('new30rev', { daysAgo: 30, reporter: rep2, target: target2, context: 'ข้อความ 30 วัน ตรวจแล้ว', reviewedDaysAgo: 29, note: 'ตรวจแล้ว รอดูต่อ' }),
      // context ว่างอยู่แล้ว — ต้องไม่ถูกแตะ ไม่ถูกนับ (TP-1010 ข้อ 7)
      oldNull: await add('oldnull', { daysAgo: 120, reporter: rep1, target: target2, context: null, reviewedDaysAgo: 100, note: 'ล้างไปก่อนหน้านี้' }),
    };
    const before = await snapshot(db);
    check('fixture: 5 แถว · 4 แถวมีข้อความ 1 แถว NULL', before.length === 5 && before.filter((r) => r.context_text !== null).length === 4);
    const numbers = async () => {
      const list = await reportRepository.list({ status: 'all', limit: 500 });
      return list.map((r) => [String(r.id), r.reportedTotal, r.reportedDistinctReporters]).sort();
    };
    const numbersBefore = await numbers();
    const raw = async (sql) => Number((await q(db, sql)).rows[0].n);
    const distinctBefore = await raw("SELECT count(DISTINCT COALESCE('u:' || reporter_user_id::text, 'p:' || reporter_pid)) AS n FROM player_reports");

    section('2. --dry-run (ค่าตั้งต้น 90 วัน): บอกจำนวน ไม่เขียนอะไร (TP-1010 ข้อ 3)');
    const dry = runScript(db, { args: ['--dry-run'] });
    check('exit 0 · log บอก 2 แถว · ระบุ dry-run · เก็บ 90 วัน', dry.code === 0 && /\[dry-run\]/.test(dry.text) && /90 วัน/.test(dry.text) && /ล้างข้อความ 2 แถว/.test(dry.text), `${dry.code} ${dry.text}`);
    check('log ไม่พิมพ์ข้อความรายงานออกมา', !/ข้อความดิบเก่า|ข้อความเก่ามาก/.test(dry.text));
    check('ฐานเหมือนเดิมทุกคอลัมน์ทุกแถว (ไม่เขียนอะไร)', same(await snapshot(db), before));

    section('3. รันจริง: ล้างเฉพาะที่พ้นกำหนด · ไม่ลบแถว · ตัวเลขหน้าแอดมินไม่ลด (ข้อ 1 · 2 · 6 · 7)');
    const run1 = runScript(db);
    check('exit 0 · log "ล้างข้อความรายงานแล้ว 2 แถว"', run1.code === 0 && /ล้างข้อความรายงานแล้ว 2 แถว/.test(run1.text) && !/\[dry-run\]/.test(run1.text), `${run1.code} ${run1.text}`);
    const after1 = await snapshot(db);
    const ctx = (rows) => Object.fromEntries(rows.map((r) => [String(r.id), r.context_text]));
    const c1 = ctx(after1);
    check('พ้น 90 วัน (91 วัน) → context_text เป็น NULL', c1[ids.old91] === null);
    check('reviewed_at ไม่ช่วยให้รอด: created_at 200 วัน เพิ่ง review → ถูกล้าง (ข้อ 6)', c1[ids.oldReviewedNow] === null);
    check('ยังไม่ถึงกำหนด (10 วัน) → ข้อความยังอยู่', c1[ids.new10] === 'ข้อความใหม่ 10 วัน');
    check('created_at ใหม่ + review แล้ว (30 วัน) → ข้อความยังอยู่ ไม่ถูกล้างก่อนเวลา (ข้อ 6)', c1[ids.new30Reviewed] === 'ข้อความ 30 วัน ตรวจแล้ว');
    check('แถวที่ context_text เป็น NULL อยู่แล้ว ยังเป็น NULL ไม่ถูกแตะ (ข้อ 7)', c1[ids.oldNull] === null);
    check('ไม่ลบแถว: จำนวนแถวเท่าเดิม 5', after1.length === 5);
    check('คอลัมน์อื่นทุกตัว (รวม reviewed_at/reviewed_note/created_at) ไม่เปลี่ยนเลย', same(withoutContext(after1), withoutContext(before)));
    check('จำนวนรายงานและผู้รายงานไม่ซ้ำต่อผู้ถูกรายงาน (API หน้าแอดมิน) เท่าเดิม (MD-8 · TP-1009 ข้อ 4)', same(await numbers(), numbersBefore));
    check('จำนวนผู้รายงานไม่ซ้ำทั้งตารางเท่าเดิม', (await raw("SELECT count(DISTINCT COALESCE('u:' || reporter_user_id::text, 'p:' || reporter_pid)) AS n FROM player_reports")) === distinctBefore);
    check('log ไม่พิมพ์ข้อความรายงานออกมา', !/ข้อความ(ดิบ)?เก่า|ข้อความใหม่/.test(run1.text));

    section('4. รันซ้ำได้ (ข้อ 3)');
    const run2 = runScript(db);
    check('รอบสอง exit 0 · ล้าง 0 แถว', run2.code === 0 && /ล้างข้อความรายงานแล้ว 0 แถว/.test(run2.text), `${run2.code} ${run2.text}`);
    check('รอบสองไม่มีแถวเปลี่ยนเพิ่ม', same(await snapshot(db), after1));
    const dry2 = runScript(db, { args: ['--dry-run'] });
    check('dry-run หลังล้างแล้ว → 0 แถว', dry2.code === 0 && /ล้างข้อความ 0 แถว/.test(dry2.text), dry2.text);

    section('5. ตั้งจำนวนวันอื่น เกณฑ์เปลี่ยนตาม (ข้อ 1)');
    const dry20 = runScript(db, { args: ['--dry-run'], days: '20' });
    check('20 วัน: dry-run เห็น 1 แถว (แถว 30 วัน · แถว 10 วันยังไม่ถึง)', dry20.code === 0 && /ล้างข้อความ 1 แถว/.test(dry20.text) && /20 วัน/.test(dry20.text), dry20.text);
    check('dry-run 20 วันไม่เขียนอะไร', same(await snapshot(db), after1));
    const run20 = runScript(db, { days: '20' });
    const c20 = ctx(await snapshot(db));
    check('20 วัน: แถว 30 วัน (ตรวจแล้ว) ถูกล้าง · แถว 10 วันยังอยู่', run20.code === 0 && c20[ids.new30Reviewed] === null && c20[ids.new10] === 'ข้อความใหม่ 10 วัน', `${run20.code} ${run20.text}`);
    const run5 = runScript(db, { days: '5' });
    const c5 = ctx(await snapshot(db));
    check('5 วัน: แถว 10 วันถูกล้างด้วย', run5.code === 0 && c5[ids.new10] === null);
    check('ล้างครบทุกค่าแล้ว แถวยัง 5 แถว · ตัวเลขหน้าแอดมินยังเท่าเดิม', (await snapshot(db)).length === 5 && same(await numbers(), numbersBefore));

    section('6. ค่า REPORT_CONTEXT_RETENTION_DAYS ผิดรูป → ไม่รัน ไม่เขียน (ข้อ 4)');
    // คืนข้อความกลับก่อน เพื่อพิสูจน์ว่า "ไม่ล้าง" จริง ไม่ใช่เพราะไม่มีอะไรให้ล้าง
    await q(db, "UPDATE player_reports SET context_text = 'คืนข้อความ ' || id");
    const seeded = await snapshot(db);
    const bad = ['0', '-1', 'abc', '1.5', '5abc', ' ', '  7 ', '1e2', '+5', '099999999999999999999', '1000001', '2147483648'];
    const results = bad.map((v) => [v, runScript(db, { days: v })]);
    check('ผิดรูปทุกค่า → exit ไม่ใช่ 0 และ log บอกชื่อ env', results.every(([, r]) => r.code === 1 && /REPORT_CONTEXT_RETENTION_DAYS/.test(r.text)), JSON.stringify(results.filter(([, r]) => r.code !== 1 || !/REPORT_CONTEXT_RETENTION_DAYS/.test(r.text)).map(([v, r]) => [v, r.code])));
    check('ผิดรูปทุกค่าแม้ใส่ --dry-run ก็ไม่รัน', bad.every((v) => runScript(db, { days: v, args: ['--dry-run'] }).code === 1));
    check('ผิดรูปแล้วฐานเหมือนเดิมทุกแถว (ไม่มีอะไรถูกล้าง)', same(await snapshot(db), seeded));
    const unset = runScript(db, { args: ['--dry-run'] });
    const empty = runScript(db, { args: ['--dry-run'], days: '' });
    check('ไม่ตั้ง และตั้งว่าง = 90 วัน (ต่างจากค่าผิดรูป)', unset.code === 0 && empty.code === 0 && /90 วัน/.test(unset.text) && /90 วัน/.test(empty.text), `${unset.text} ${empty.text}`);
    const edge = runScript(db, { args: ['--dry-run'], days: '1000000' });
    check('ค่ามากสุดที่รับ (1000000 วัน) ยังรันได้ ไม่ล้มด้วย timestamp out of range · ไม่ล้างอะไร', edge.code === 0 && /ล้างข้อความ 0 แถว/.test(edge.text), edge.text);

    section('7. ธงที่ไม่รู้จัก → ไม่รัน (กัน --dryrun พิมพ์ผิดแล้วลบจริง)');
    const typo = ['--dryrun', '--dry_run', '-n', 'dry-run', '--force'].map((flag) => [flag, runScript(db, { args: [flag] })]);
    check('ธงผิด/ไม่รู้จัก → exit 1 · ไม่เขียนอะไร', typo.every(([, r]) => r.code === 1 && /ไม่รู้จักธง/.test(r.text)) && same(await snapshot(db), seeded), JSON.stringify(typo.map(([f, r]) => [f, r.code])));
    const mixed = runScript(db, { args: ['--dry-run', '--dryrun'] });
    check('--dry-run ปนธงผิด → ไม่รัน', mixed.code === 1);

    section('8. ทำงานทั้งโหมด beta และ full (ข้อ 5)');
    for (const mode of ['beta', 'full']) {
      await q(db, "UPDATE player_reports SET context_text = 'คืนข้อความ ' || id");
      const dryM = runScript(db, { args: ['--dry-run'], mode, days: '5' });
      const runM = runScript(db, { mode, days: '5' });
      const left = await raw('SELECT count(*) AS n FROM player_reports WHERE context_text IS NOT NULL');
      check(`${mode}: dry-run exit 0 · รันจริง exit 0 ล้างครบ (เหลือข้อความ ${left})`, dryM.code === 0 && runM.code === 0 && left === 0 && /ล้างข้อความรายงานแล้ว/.test(runM.text), `${dryM.code}/${runM.code} ${runM.text}`);
    }

    section('9. ขอบเกณฑ์พอดี (<=) — repository กับเวลาที่กำหนดเอง');
    await q(db, 'DELETE FROM player_reports');
    const T = '2026-06-30T12:00:00.000Z';
    const mk = async (label, createdAt) => (await q(db, "INSERT INTO player_reports (reported_pid, reported_name, context_text, created_at) VALUES ($1, 'qa-edge', 'ดิบ', $2::timestamptz) RETURNING id", [label, createdAt])).rows[0].id;
    const exact = await mk('exact', new Date(Date.parse(T) - 90 * 86400000).toISOString());
    const justNew = await mk('justnew', new Date(Date.parse(T) - 90 * 86400000 + 1).toISOString()); // ใหม่กว่าเกณฑ์ 1 มิลลิวินาที
    const justOld = await mk('justold', new Date(Date.parse(T) - 90 * 86400000 - 1).toISOString());
    if (!(await onTempDb())) throw new Error('pool ไม่ได้ชี้ฐานชั่วคราว — หยุด');
    const dryEdge = await reportRepository.purgeContext({ retentionDays: 90, dryRun: true, now: T });
    check('dry-run ที่ขอบ: นับ 2 (พอดีเกณฑ์ + เก่ากว่า 1ms) ไม่นับตัวที่ใหม่กว่า 1ms', dryEdge.rows === 2, String(dryEdge.rows));
    const stillAll = (await q(db, 'SELECT count(*)::int AS n FROM player_reports WHERE context_text IS NOT NULL')).rows[0].n;
    check('dry-run ที่ขอบไม่เขียนอะไร', stillAll === 3);
    const realEdge = await reportRepository.purgeContext({ retentionDays: 90, now: T });
    const edgeCtx = Object.fromEntries((await q(db, 'SELECT id, context_text FROM player_reports')).rows.map((r) => [String(r.id), r.context_text]));
    check('พอดีเกณฑ์ (created_at = now − 90 วัน) → ถูกล้าง (<=)', realEdge.rows === 2 && edgeCtx[exact] === null);
    check('เก่ากว่าเกณฑ์ 1ms → ถูกล้าง · ใหม่กว่าเกณฑ์ 1ms → ยังอยู่', edgeCtx[justOld] === null && edgeCtx[justNew] === 'ดิบ');
    check('cutoff ที่คืนมาตรงกับ now − 90 วัน', new Date(realEdge.cutoff).toISOString() === new Date(Date.parse(T) - 90 * 86400000).toISOString(), String(realEdge.cutoff));

    section('10. npm script');
    const rootPkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    const serverPkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'server', 'package.json'), 'utf8'));
    check('root: reports:purge-context เรียก node ตรง (รับ --dry-run ผ่าน `npm run … -- --dry-run`)', rootPkg.scripts['reports:purge-context'] === 'node server/scripts/reports-purge-context.js', rootPkg.scripts['reports:purge-context']);
    check('server: reports:purge-context ชี้ไฟล์เดียวกัน', serverPkg.scripts['reports:purge-context'] === 'node scripts/reports-purge-context.js', serverPkg.scripts['reports:purge-context']);
  } finally {
    await closePool();
  }
}

main()
  .catch((e) => { fail++; console.error('ล้มระหว่างเทสต์:', e); })
  .finally(async () => {
    await dropAll();
    check('ลบฐานชั่วคราวออกหมดแล้ว', createdDbs.length === 0);
    console.log(`\nรวม: ${pass} ผ่าน / ${fail} ไม่ผ่าน`);
    process.exit(fail === 0 ? 0 : 1);
  });

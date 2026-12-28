// Migration runner — design.md §4.2 · plan.md T-2507 · test-plan.md TP-2507 (MR-AC-1…MR-AC-13 + TP-2507.14)
//
// ต้องมี Postgres จริง **และ role ที่สร้างฐานข้อมูลได้ (CREATEDB)** · **ทุกเคสใช้ฐานชั่วคราว** `fbs_migtest_<สุ่ม>_<n>`
// ที่เทสต์สร้างเองแล้ว DROP ตอนจบ (แม้เคสล้ม) — ไม่แตะตารางของฐาน dev เลย: ไม่มีคำสั่ง SQL ใดในไฟล์นี้วิ่งบนฐานที่ DATABASE_URL ชี้
// ฐานที่ใช้สร้างฐานชั่วคราวมาจาก MIGTEST_ADMIN_URL (ถ้าตั้ง) ไม่งั้นใช้ DATABASE_URL เปลี่ยนชื่อฐานเป็น `postgres` ·
// role ของ DATABASE_URL ที่ไม่มี CREATEDB (เช่น fbs_app ของเครื่อง dev) ทำให้เทสต์ **ล้ม** พร้อมคำอธิบาย ไม่ใช่ข้าม ·
// host ต้องเป็นเครื่องตัวเองเท่านั้น (ไม่สร้าง/ลบฐานบนเครื่องอื่น)
// **หา pg_dump ไม่เจอ = เทสต์ล้ม ไม่ใช่ข้าม** (design §4.2 ข้อ ซ · test-plan U-19) — ตั้ง PG_DUMP_PATH ได้
//
// ฐาน "legacy" จำลองด้วยการรันไฟล์ใน migrations/legacy/ ตามลำดับเดิมของ db-init.js เดิม
process.env.RELEASE_MODE = process.env.RELEASE_MODE || 'full'; // ชุดนี้ทดสอบเส้นทางเต็ม (design.md RM-12) — ต้องตั้งก่อน require โค้ด server
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const { Client } = require('pg');

const ROOT = path.join(__dirname, '..');
const { env } = require(ROOT + '/server/src/config/env');
const migrator = require(ROOT + '/server/src/db/migrate');
const { resolveTarget } = require(ROOT + '/server/src/db/connectionTarget');
const { migrate, getStatus, isProductionTarget, describeTarget, hostOf, checksumOf, findDestructive, findTransactionControl, hasIrreversibleLabel, loadMigrations } = migrator;
const { findPgDump, pgDumpCandidates, dumpDatabase, connectionEnv, dumpEnv, hasDumpHeader, WINDOWS_DEFAULT, DUMP_TIMEOUT_MS, PROBE_TIMEOUT_MS, IGNORED_BY_DRIVER_ENV } = require(ROOT + '/server/src/db/pgDump');
const { ROLLOVER_LOCK_KEY } = require(ROOT + '/server/src/db/repositories/seasonRepository');
const { parseArgs } = require(ROOT + '/server/scripts/db-migrate');

const MIG_DIR = path.join(ROOT, 'server', 'src', 'db', 'migrations');
const LEGACY_DIR = path.join(MIG_DIR, 'legacy');
const FILE_RE = /^[0-9]{4}_[a-z0-9_]+\.sql$/;

// ลำดับเดิมของ MIGRATIONS ใน db-init.js ก่อนถูกแทนที่ · sha256 = ค่าของไฟล์ก่อนย้ายเข้า legacy/ (MR-AC-13: ย้ายแล้วเนื้อไม่เปลี่ยน)
const LEGACY_ORDER = [
  'schema.sql', 'monetization.sql', 'profile-frames.sql', '2026-09-12-membership-rules.sql', '2026-09-13-drop-google-picture.sql',
  '2026-09-13-items-hard-mode.sql', '2026-09-13-player-reports.sql', '2026-09-19-rename-card-price.sql', '2026-11-24-headsup.sql',
];
const LEGACY_SHA256 = {
  // ค่าเดิม 8f4641f8… ถูกคำนวณจากสำเนาแบบ CRLF บน Windows · .gitattributes บังคับ LF แล้ว (#82) → ใช้ค่าของ blob ใน git (LF · เนื้อไม่เปลี่ยน)
  'schema.sql': '845f59e32e197a0b0ae667496db11fd3a48f10175c144d7336f5176ae91e8221',
  'monetization.sql': '0f9c89ae8b4e68ba1598895dd9e034f50f9d500ad0b32702c9cdd7e4c24c0c5e',
  'profile-frames.sql': '746ce101c7e806910c594fb3066eef92343c5cb32477257cc7c8413edcd0a8f2',
  '2026-09-12-membership-rules.sql': '4adf029b03859e08e91160b85ae78356e40fdb7b1284787e407c6d509b3ab2be',
  '2026-09-13-drop-google-picture.sql': '0cb55cadadf98ec69dac97191aac108009f2b5840c04d87e4c49e2db020c7b8c',
  '2026-09-13-items-hard-mode.sql': '6a21690e3397bb29aa916012ac27bc0305f79db7cc96a593287087282c31829c',
  '2026-09-13-player-reports.sql': '464dcb76122ad3d800b04dbd1a3878faf3b86302ded68eb5fd7e000e78f68337',
  '2026-09-19-rename-card-price.sql': '2adbec735c42e3bce00e559e1720fce2b3e4a09c3ef123c8c87976d5fd0c1878',
  '2026-11-24-headsup.sql': '62ea00383b2b500d66d1a571e54e443bbbf4a203266c67fa30f7a3c44a08f704',
};

let pass = 0;
let fail = 0;
const check = (name, ok, extra = '') => {
  if (ok) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' :: ' + extra : '')); }
};
const section = (title) => console.log(`\n[${title}]`);

const rid = crypto.randomBytes(4).toString('hex');
let seq = 0;
const createdDbs = [];
const tempPaths = [];

// ---------------------------------------------------------------------------------------------------------------------
// ฐานชั่วคราว
// ---------------------------------------------------------------------------------------------------------------------

function adminUrl() {
  const url = new URL(process.env.MIGTEST_ADMIN_URL || env.databaseUrl);
  url.pathname = '/postgres';
  return url;
}

// ถ้า URL ไม่มีรหัสผ่าน (เช่นเซิร์ฟเวอร์ trust auth) ใส่รหัสผ่านลวงให้ child process เพื่อพิสูจน์ว่ารหัสผ่านไม่หลุดลง log
const LEAK_PROBE = adminUrl().password ? '' : 'changeme-leak-probe';
function dbUrl(name) {
  const url = adminUrl();
  url.pathname = '/' + name;
  if (LEAK_PROBE) url.password = LEAK_PROBE;
  return url.toString();
}
const secretOfUrl = () => decodeURIComponent(adminUrl().password || LEAK_PROBE);

async function adminQuery(sql) {
  const client = new Client({ connectionString: adminUrl().toString() });
  await client.connect();
  try { return await client.query(sql); } finally { await client.end(); }
}

async function createDb(template) {
  seq += 1;
  const name = `fbs_migtest_${rid}_${seq}`;
  await adminQuery(`CREATE DATABASE ${name}${template ? ` TEMPLATE ${template}` : ''}`);
  createdDbs.push(name);
  return name;
}

async function dropAllDbs() {
  for (const name of createdDbs.splice(0)) {
    try { await adminQuery(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`); } catch (err) { console.log(`  (ลบฐานชั่วคราว ${name} ไม่สำเร็จ: ${err.message})`); }
  }
  for (const p of tempPaths.splice(0)) fs.rmSync(p, { recursive: true, force: true });
}

async function q(db, sql, params) {
  const client = new Client({ connectionString: dbUrl(db) });
  await client.connect();
  try { return await client.query(sql, params); } finally { await client.end(); }
}

async function applyLegacy(db, files = LEGACY_ORDER) {
  for (const f of files) await q(db, fs.readFileSync(path.join(LEGACY_DIR, f), 'utf8'));
}

const tableExists = async (db, name) => (await q(db, 'SELECT to_regclass($1) AS t', ['public.' + name])).rows[0].t !== null;
const countTables = async (db) => (await q(db, "SELECT count(*)::int AS n FROM pg_tables WHERE schemaname = 'public'")).rows[0].n;
const appliedRows = async (db) => (await q(db, 'SELECT * FROM schema_migrations ORDER BY id')).rows;

// ---------------------------------------------------------------------------------------------------------------------
// เครื่องมือ
// ---------------------------------------------------------------------------------------------------------------------

function mkdir(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `fbs-migdir-${rid}-`));
  tempPaths.push(dir);
  for (const [name, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), content);
  }
  return dir;
}

function quiet() {
  const lines = [];
  const push = (...a) => lines.push(a.join(' '));
  return { lines, info: push, warn: push, error: push, text: () => lines.join('\n') };
}

function runIn(db, opts = {}) {
  const log = quiet();
  return migrate({ connectionString: dbUrl(db), nodeEnv: 'development', log, backupDir: mkdir({}), ...opts }).then((r) => ({ ...r, log }));
}

function cli(script, args, db, extraEnv = {}) {
  const r = spawnSync(process.execPath, [path.join(ROOT, 'server', 'scripts', script), ...args], {
    encoding: 'utf8', env: { ...process.env, DATABASE_URL: dbUrl(db), NODE_ENV: 'development', ...extraEnv },
  });
  return { status: r.status, out: (r.stdout || '') + (r.stderr || '') };
}

const PG_DUMP = findPgDump();
function pgDumpOf(db, extraArgs = []) {
  const r = spawnSync(PG_DUMP, ['--no-owner', '--no-privileges', ...extraArgs], {
    encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: { ...process.env, ...connectionEnv(dbUrl(db)) },
  });
  if (r.status !== 0) throw new Error('pg_dump ล้มเหลว: ' + r.stderr);
  return r.stdout;
}
// ตัดเฉพาะบรรทัดคอมเมนต์ + บรรทัดว่าง (+ meta-command ของ psql `\restrict`/`\unrestrict` ที่ pg_dump รุ่นใหม่ใส่โทเค็นสุ่มต่อการ dump)
const stripDump = (text) => text.split('\n').filter((l) => l.trim() !== '' && !l.startsWith('--') && !l.startsWith('\\')).join('\n');
const schemaDump = (db, extra = []) => stripDump(pgDumpOf(db, ['--schema-only', ...extra]));
const fullDump = (db) => stripDump(pgDumpOf(db));

const SQL_T1 = "CREATE TABLE t1 (id INT PRIMARY KEY, v TEXT);\nINSERT INTO t1 VALUES (1, 'x');\n";
const SQL_T2 = 'CREATE TABLE t2 (id INT PRIMARY KEY);\n';
const SQL_T3 = 'CREATE TABLE t3 (id INT PRIMARY KEY);\n';
const IRREV_DROP_T1 = '-- migrate:irreversible\n-- ลบ t1 ถาวร\nDROP TABLE t1;\n';

async function insertMember(db) {
  const u = await q(db, "INSERT INTO users (google_id, email, display_name, public_name, coin_balance) VALUES ('g-mig-1', 'mig@example.test', 'ทดสอบ', 'ผู้ใช้ทดสอบ', 10) RETURNING id");
  const id = u.rows[0].id;
  await q(db, "INSERT INTO user_frames (user_id, frame_code, source) VALUES ($1, 'ring_bronze', 'purchase')", [id]);
  await q(db, "INSERT INTO coin_transactions (user_id, amount, balance_after, reason, reference) VALUES ($1, 10, 10, 'signup_bonus', 'mig-test')", [id]);
  return id;
}

const MEMBER_COUNTS = "SELECT (SELECT count(*) FROM users)::int AS users, (SELECT count(*) FROM user_frames)::int AS frames, (SELECT count(*) FROM coin_transactions)::int AS coins";

// ---------------------------------------------------------------------------------------------------------------------

async function main() {
  console.log('Migration runner — MR-AC-1…13');

  // ---- พื้นฐาน: ต้องมี pg_dump และ role ที่สร้างฐานได้ — ไม่งั้นล้มทั้งชุด (ไม่ข้าม) ----
  section('0. เงื่อนไขของเทสต์: pg_dump · ฐานชั่วคราว');
  check('หา pg_dump เจอ (ไม่เจอ = เทสต์ล้ม ไม่ใช่ข้าม · ตั้ง PG_DUMP_PATH ได้)', !!PG_DUMP, 'ติดตั้ง PostgreSQL client tools หรือตั้ง PG_DUMP_PATH');
  if (!PG_DUMP) return;
  check('ฐานที่ใช้สร้างฐานชั่วคราวเป็นเครื่องตัวเองเท่านั้น', !isProductionTarget({ nodeEnv: 'development', databaseUrl: adminUrl().toString() }),
    'MIGTEST_ADMIN_URL / DATABASE_URL ต้องชี้ localhost');
  if (isProductionTarget({ nodeEnv: 'development', databaseUrl: adminUrl().toString() })) return;
  try {
    const probe = await createDb();
    check('สร้างฐานชั่วคราวได้ (role ต้องมี CREATEDB)', (await q(probe, 'SELECT 1 AS ok')).rows[0].ok === 1);
  } catch (err) {
    check('สร้างฐานชั่วคราวได้ (role ต้องมี CREATEDB)', false,
      `${err.message} — ตั้ง MIGTEST_ADMIN_URL ให้ชี้ role ที่สร้างฐานได้ (เช่น postgresql://postgres:changeme@localhost:5432/postgres) หรือให้ superuser รัน ALTER ROLE <role ของ DATABASE_URL> CREATEDB`);
    return;
  }

  // ฐาน legacy แม่แบบ — ทุกเคสที่ต้องการฐาน legacy โคลนจากตัวนี้ (CREATE DATABASE … TEMPLATE) แทนการรันไฟล์ซ้ำ
  const legacyTpl = await createDb();
  await applyLegacy(legacyTpl);
  const baselineFile = path.join(MIG_DIR, '0001_baseline.sql');
  const baselineSql = fs.readFileSync(baselineFile, 'utf8');

  // ===========================================================================================================
  section('MR-AC-1: ฐาน fresh → รันครบ · รันซ้ำไม่รันอะไร · แทรกข้อมูลระหว่างรอบแล้วอยู่ครบ (regression ตรงของ #20)');
  {
    const realFiles = fs.readdirSync(MIG_DIR).filter((f) => FILE_RE.test(f));
    const db = await createDb();
    const r1 = cli('db-migrate.js', [], db);
    check('fresh: รันรอบแรก exit 0', r1.status === 0, r1.out);
    let rows = await appliedRows(db);
    check('แถว schema_migrations = จำนวนไฟล์ (ทุกแถว method=run)', rows.length === realFiles.length && rows.every((x) => x.method === 'run'),
      `${rows.length} แถว vs ${realFiles.length} ไฟล์`);
    check('ทุกแถวมี checksum 64 hex และ backup_file = NULL', rows.every((x) => /^[0-9a-f]{64}$/.test(x.checksum) && x.backup_file === null));
    const userId = await insertMember(db);
    const before = (await q(db, MEMBER_COUNTS)).rows[0];
    const appliedBefore = rows.map((x) => new Date(x.applied_at).getTime());
    const r2 = cli('db-migrate.js', [], db);
    check('รันซ้ำ exit 0 และบอกว่าไม่มีไฟล์ค้าง', r2.status === 0 && r2.out.includes('ไม่มีไฟล์ค้าง'), r2.out);
    rows = await appliedRows(db);
    check('รันซ้ำไม่มีไฟล์ถูกรัน: แถวเท่าเดิม applied_at ไม่เปลี่ยน', rows.length === realFiles.length && rows.every((x, i) => new Date(x.applied_at).getTime() === appliedBefore[i]));
    const after = (await q(db, MEMBER_COUNTS)).rows[0];
    check('users + user_frames + coin_transactions ที่แทรกระหว่างรอบยังอยู่ครบหลังรอบสอง', JSON.stringify(before) === JSON.stringify(after) && after.users === 1 && after.frames === 1 && after.coins === 1, JSON.stringify({ before, after }));
    const owner = await q(db, "SELECT u.id FROM user_frames f JOIN users u ON u.id = f.user_id JOIN coin_transactions c ON c.user_id = u.id WHERE u.id = $1", [userId]);
    // FK ไป users: 9 ตัวจาก 0001_baseline (MR-8 ข้อ 8) + 2 ตัวที่ 0002_mobile_app เพิ่ม (iap_purchases.user_id · users.merged_into_user_id)
    // + 3 ตัวที่ 0006_store_compliance เพิ่ม (user_blocks สองคอลัมน์ · account_deletion_requests.user_id) = 14 บนฐานที่รันครบ
    check('แถวลูกยังผูกกับ users เดิมจริง (ไม่กำพร้า) และ FK ครบ (9 จาก baseline + 2 จาก 0002 + 3 จาก 0006)', owner.rowCount === 1
      && (await q(db, "SELECT count(*)::int AS n FROM pg_constraint WHERE contype = 'f' AND confrelid = 'users'::regclass")).rows[0].n === 14);
    // MR-AC-2 เทียบ "baseline" กับ legacy — ฐานที่รัน 0002 ต่อแล้วต่างจาก legacy โดยเจตนา จึงเทียบด้วยฐานที่รันเฉพาะ 0001 (T-1301)
    const baselineOnlyDb = await createDb();
    const baselineOnly = await runIn(baselineOnlyDb, { dir: mkdir({ '0001_baseline.sql': baselineSql }) });
    check('ฐานที่ runner รันเฉพาะ 0001 มี schema เท่ากับฐานจากไฟล์ legacy (ยกเว้น schema_migrations)', baselineOnly.exitCode === 0
      && schemaDump(baselineOnlyDb, ['-T', 'schema_migrations']) === schemaDump(legacyTpl));
    check('ฐานที่รันครบ (0001 + 0002) ต่างจาก legacy ตามที่ 0002 เพิ่ม: มี account_kind · ตาราง IAP/SSV', (await q(db, "SELECT count(*)::int AS n FROM information_schema.columns WHERE table_name = 'users' AND column_name = 'account_kind'")).rows[0].n === 1
      && (await tableExists(db, 'iap_purchases')) && (await tableExists(db, 'ad_ssv_callbacks')));
    check('ไม่มีเส้นทางใดรัน DROP TABLE users ซ้ำ: loadMigrations ไม่อ่าน legacy/ และไม่มีไฟล์ชั้นบนมีคำสั่งทำลาย · ที่ติดป้ายถอยกลับไม่ได้มีไฟล์เดียวคือ 0006', (() => {
      const loaded = loadMigrations(MIG_DIR);
      return loaded.errors.length === 0 && loaded.migrations.every((m) => m.destructive.length === 0)
        && loaded.migrations.filter((m) => m.irreversible).map((m) => m.id).join() === '0006_store_compliance';
    })());
  }

  // ===========================================================================================================
  section('MR-AC-2: 0001_baseline.sql = ผลของไฟล์เดิม 9 ไฟล์ — schema เท่ากันทุกตัวอักษร + ข้อมูลอ้างอิงเท่ากัน');
  {
    const dbA = legacyTpl;
    const dbB = await createDb();
    await q(dbB, baselineSql);
    const dumpA = schemaDump(dbA);
    const dumpB = schemaDump(dbB);
    check('pg_dump --schema-only ของ legacy 9 ไฟล์ = ของ 0001_baseline (ตัดเฉพาะคอมเมนต์/บรรทัดว่าง)', dumpA === dumpB && dumpA.length > 10000, `${dumpA.length} vs ${dumpB.length}`);
    if (dumpA !== dumpB) {
      const la = dumpA.split('\n');
      const lb = dumpB.split('\n');
      const i = la.findIndex((l, k) => l !== lb[k]);
      console.log(`    บรรทัดแรกที่ต่าง (#${i}): A=${JSON.stringify(la[i])} B=${JSON.stringify(lb[i])}`);
    }
    const ref = async (db) => ({
      frames: (await q(db, 'SELECT * FROM frames ORDER BY code')).rows,
      items: (await q(db, 'SELECT code, name_th, price_coins, repeatable, is_active FROM item_catalog ORDER BY code')).rows,
      seasons: (await q(db, 'SELECT name_th, (ended_at IS NULL) AS open FROM seasons ORDER BY id')).rows,
    });
    const refA = await ref(dbA);
    const refB = await ref(dbB);
    check('ข้อมูลอ้างอิงเท่ากัน: frames (ทุกคอลัมน์) · item_catalog (ทุกคอลัมน์ ยกเว้น created_at ซึ่งเป็นเวลาที่แถวถูกสร้าง) · seasons', JSON.stringify(refA) === JSON.stringify(refB));
    check('frames 11 แถว · champion_s/top_ten_s ปิด · ที่เหลือเปิด', refB.frames.length === 11
      && refB.frames.filter((f) => !f.is_active).map((f) => f.code).sort().join() === 'champion_s,top_ten_s');
    check('item_catalog 3 แถว: hard_mode_pass 2 · hard_mode_unlock 100 · rename_card 50', refB.items.length === 3
      && refB.items.find((i) => i.code === 'hard_mode_pass').price_coins === 2
      && refB.items.find((i) => i.code === 'hard_mode_unlock').price_coins === 100
      && refB.items.find((i) => i.code === 'rename_card').price_coins === 50);
    check("seasons 1 แถว 'ฤดูกาลที่ 1' (เปิดอยู่)", refB.seasons.length === 1 && refB.seasons[0].name_th === 'ฤดูกาลที่ 1' && refB.seasons[0].open === true);
    check("avatar_kind DEFAULT 'letter' · มีตาราง payments · ไม่มี players/word_pairs · ไม่มี google_picture", await (async () => {
      const def = (await q(dbB, "SELECT column_default FROM information_schema.columns WHERE table_name = 'users' AND column_name = 'avatar_kind'")).rows[0].column_default;
      const gp = (await q(dbB, "SELECT 1 FROM information_schema.columns WHERE table_name = 'users' AND column_name = 'google_picture'")).rowCount;
      return def.includes("'letter'") && (await tableExists(dbB, 'payments')) && !(await tableExists(dbB, 'players')) && !(await tableExists(dbB, 'word_pairs')) && gp === 0;
    })());
    const code = baselineSql.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n').replace(/--.*$/gm, '');
    check('เนื้อ SQL ของ baseline (นอกคอมเมนต์) ไม่มี DROP · DO block · UPDATE · google_picture · CHECK (google, preset) · ตาราง players',
      !/\bDROP\b/i.test(code) && !/\bDO\s+\$/i.test(code) && !/\bUPDATE\b/i.test(code) && !/google_picture/i.test(code)
      && !/'google'/i.test(code) && !/\bTABLE\s+(IF\s+NOT\s+EXISTS\s+)?players\b/i.test(code));
    check('baseline ผ่านด่านตรวจของ runner เอง (ไม่มี BEGIN/COMMIT · ไม่มีคำสั่งทำลายข้อมูล)', findDestructive(baselineSql).length === 0 && findTransactionControl(baselineSql).length === 0);
  }

  // ===========================================================================================================
  section('MR-AC-3: ฐาน legacy — ไม่ใส่ --baseline → exit 2 · ใส่ → 1 แถว baseline · schema ก่อน/หลังเท่ากัน');
  {
    const db = await createDb(legacyTpl);
    await insertMember(db); // ข้อมูลจริงบนฐาน legacy ต้องไม่ถูกแตะ
    const rowsBefore = fullDump(db);
    const r1 = cli('db-migrate.js', [], db);
    check('legacy ไม่ใส่ --baseline → exit 2 และไม่สร้าง schema_migrations', r1.status === 2 && !(await tableExists(db, 'schema_migrations')), r1.out);
    check('ข้อความบอกให้ใช้ --baseline', r1.out.includes('--baseline'));
    const rd = cli('db-migrate.js', ['--baseline', '--dry-run'], db);
    check('--baseline --dry-run: exit 0 · แสดงลายนิ้วมือครบ 8 ข้อ · ไม่เขียนอะไร', rd.status === 0 && (rd.out.match(/\(\d\) ผ่าน/g) || []).length === 8 && !(await tableExists(db, 'schema_migrations')), rd.out);
    const r2 = cli('db-migrate.js', ['--baseline'], db);
    check('--baseline → exit 0', r2.status === 0, r2.out);
    const rows = await appliedRows(db);
    check("schema_migrations 1 แถว ('0001_baseline', checksum ของไฟล์, 'baseline')", rows.length === 1 && rows[0].id === '0001_baseline'
      && rows[0].method === 'baseline' && rows[0].checksum === checksumOf(baselineSql) && rows[0].backup_file === null);
    check('schema dump ก่อน/หลังเท่ากัน (ยกเว้น schema_migrations) และข้อมูลทุกแถวเท่าเดิม', schemaDump(db, ['-T', 'schema_migrations']) === schemaDump(legacyTpl)
      && stripDump(pgDumpOf(db, ['-T', 'schema_migrations'])) === rowsBefore);
    const r3 = cli('db-migrate.js', ['--baseline'], db);
    check('--baseline ซ้ำบนฐาน tracked → exit 2 (ใช้ได้เฉพาะ legacy)', r3.status === 2, r3.out);
    // 0006 ถอยกลับไม่ได้: ฐานที่มีอยู่แล้วต้องสั่งด้วยธง ไม่งั้นไม่รันอะไรเลยทั้งชุด
    const refused = cli('db-migrate.js', [], db);
    check('หลัง baseline: db:migrate ไม่ใส่ธง → exit 3 · บอกธงของ 0006 · ไม่รันไฟล์ใด', refused.status === 3
      && refused.out.includes('--allow-irreversible 0006_store_compliance') && (await appliedRows(db)).length === 1, refused.out);
    // ใส่ธงผ่าน runner ในโปรเซสนี้ เพื่อให้สำเนา pg_dump ลงโฟลเดอร์ชั่วคราว (CLI เขียนลง backups/ ของ repo)
    const flagged = await runIn(db, { allowIrreversible: ['0006_store_compliance'] });
    const r4 = { status: flagged.exitCode, out: flagged.log.text() };
    // 0001 ถือว่ามีผลแล้ว (ไม่ถูกรันซ้ำ) แต่ 0002_mobile_app ค้างอยู่จริง → db:migrate รันเฉพาะ 0002 — นี่คือเส้นทางจริงของฐาน dev (baseline แล้ว migrate)
    const afterBaseline = await appliedRows(db);
    const realFilesCount = fs.readdirSync(MIG_DIR).filter((f) => FILE_RE.test(f)).length;
    check('หลัง baseline: db:migrate → exit 0 · รันเฉพาะไฟล์ที่ค้าง (ไม่แตะ 0001 ที่ baseline ไว้)', r4.status === 0 && !r4.out.includes('รัน 0001_baseline')
      && afterBaseline.length === realFilesCount && afterBaseline[0].id === '0001_baseline' && afterBaseline[0].method === 'baseline'
      && afterBaseline.slice(1).every((x) => x.method === 'run'), r4.out);
    const fresh = await createDb();
    const r5 = cli('db-migrate.js', ['--baseline'], fresh);
    check('--baseline บนฐานว่าง → exit 2 ไม่เขียนอะไร', r5.status === 2 && (await countTables(fresh)) === 0, r5.out);
  }

  // ===========================================================================================================
  section('MR-AC-4: ฐาน legacy ครึ่งทาง / ลายนิ้วมือล้มทีละข้อ → --baseline exit 2 รายงานข้อที่ไม่ผ่าน ไม่เขียนอะไร');
  {
    const half = await createDb();
    await applyLegacy(half, LEGACY_ORDER.slice(0, 3));
    const r = cli('db-migrate.js', ['--baseline'], half);
    check('legacy รันแค่ 3 ไฟล์แรก + --baseline → exit 2 · รายงานข้อที่ไม่ผ่าน · ไม่มี schema_migrations',
      r.status === 2 && /ไม่ผ่าน \d+ ข้อ/.test(r.out) && r.out.includes('(1)') && !(await tableExists(half, 'schema_migrations')), r.out);

    const fkCatalog = async (db, tbl, col) => (await q(db,
      `SELECT c.conname FROM pg_constraint c JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
        WHERE c.contype = 'f' AND c.conrelid = $1::regclass AND a.attname = $2 AND c.confrelid = 'users'::regclass`, [tbl, col])).rows[0].conname;
    const cases = [
      [1, 'ตารางหาย (quiz_questions)', async () => 'DROP TABLE quiz_questions'],
      [2, 'มีตาราง players', async () => 'CREATE TABLE players (id INT)'],
      [2, 'มีตาราง word_pairs', async () => 'CREATE TABLE word_pairs (id INT)'],
      [3, 'ไม่มี guest_name_seq', async () => 'DROP SEQUENCE guest_name_seq'],
      [4, 'users ไม่มี public_name_set_at', async () => 'ALTER TABLE users DROP COLUMN public_name_set_at'],
      [4, 'users ยังมี google_picture', async () => 'ALTER TABLE users ADD COLUMN google_picture TEXT'],
      [5, "CHECK avatar_kind เป็น ('google','preset')", async () => "ALTER TABLE users DROP CONSTRAINT users_avatar_kind_check; ALTER TABLE users ADD CONSTRAINT users_avatar_kind_check CHECK (avatar_kind IN ('google','preset'))"],
      [5, "CHECK avatar_kind มีทั้ง 'letter' และ 'google'", async () => "ALTER TABLE users DROP CONSTRAINT users_avatar_kind_check; ALTER TABLE users ADD CONSTRAINT users_avatar_kind_check CHECK (avatar_kind IN ('letter','preset','google'))"],
      [6, "CHECK reason ไม่มี 'match_entry'", async () => "ALTER TABLE coin_transactions DROP CONSTRAINT coin_transactions_reason_check; ALTER TABLE coin_transactions ADD CONSTRAINT coin_transactions_reason_check CHECK (reason IN ('signup_bonus','topup','ad_reward','room_create','refund','admin_adjust','frame_purchase','item_purchase','game_reward'))"],
      [7, 'ไม่มีแถว rename_card', async () => "DELETE FROM item_catalog WHERE code = 'rename_card'"],
    ];
    for (const [tbl, col] of [['coin_transactions', 'user_id'], ['payments', 'user_id'], ['ad_reward_tickets', 'user_id'], ['player_season_stats', 'user_id'],
      ['user_frames', 'user_id'], ['season_game_results', 'user_id'], ['user_items', 'user_id'], ['player_reports', 'reporter_user_id'], ['player_reports', 'reported_user_id']]) {
      cases.push([8, `ถอด FK ${tbl}.${col}`, async (db) => `ALTER TABLE ${tbl} DROP CONSTRAINT ${await fkCatalog(db, tbl, col)}`, `${tbl}.${col}`]);
    }
    for (const [n, label, mutation, needle] of cases) {
      const db = await createDb(legacyTpl);
      await q(db, await mutation(db));
      const res = await runIn(db, { mode: 'baseline' });
      const failedItems = res.fingerprint.filter((f) => !f.ok).map((f) => f.n);
      const named = needle ? res.log.text().includes(needle) : true;
      check(`ข้อ (${n}) ล้ม: ${label} → exit 2 · รายงานข้อ (${n}) เท่านั้น · ไม่เขียนอะไร`,
        res.exitCode === 2 && failedItems.join() === String(n) && named && !(await tableExists(db, 'schema_migrations')), `exit=${res.exitCode} failed=${failedItems} ${named ? '' : 'ไม่ระบุ ' + needle}`);
    }
    const okDb = await createDb(legacyTpl);
    const okRes = await runIn(okDb, { mode: 'baseline' });
    check('ฐานครบ (ไม่ถูกแก้) ผ่านทั้ง 8 ข้อ → baseline สำเร็จ', okRes.exitCode === 0 && okRes.fingerprint.length === 8 && okRes.fingerprint.every((f) => f.ok));
  }

  // ===========================================================================================================
  section('MR-AC-5: แก้ไฟล์ที่บันทึกแล้ว 1 ไบต์ → exit 2 ไฟล์ค้างไม่ถูกรัน · CRLF/LF/BOM checksum เท่ากัน');
  {
    const lf = 'CREATE TABLE a (id INT);\n-- บรรทัดสอง\nINSERT INTO a VALUES (1);\n';
    check('checksum: CRLF = LF = LF+BOM', checksumOf(lf) === checksumOf(lf.replace(/\n/g, '\r\n')) && checksumOf(lf) === checksumOf('\uFEFF' + lf)
      && checksumOf(lf) !== checksumOf(lf + ' '));
    const dir = mkdir({ '0001_a.sql': lf, '0002_b.sql': SQL_T2 });
    const db = await createDb();
    const r1 = await runIn(db, { dir });
    check('รันครั้งแรก exit 0 (2 ไฟล์)', r1.exitCode === 0 && r1.ran.length === 2, r1.log.text());
    fs.writeFileSync(path.join(dir, '0001_a.sql'), lf.replace(/\n/g, '\r\n'));
    fs.writeFileSync(path.join(dir, '0002_b.sql'), '\uFEFF' + SQL_T2.replace(/\n/g, '\r\n'));
    const rCrlf = await runIn(db, { dir });
    check('ไฟล์เดียวกันแบบ CRLF (และ BOM) → ไม่มี checksum ไม่ตรง exit 0', rCrlf.exitCode === 0 && rCrlf.problems.length === 0, rCrlf.log.text());
    fs.writeFileSync(path.join(dir, '0001_a.sql'), lf + ' '); // แก้ 1 ไบต์
    fs.writeFileSync(path.join(dir, '0003_c.sql'), SQL_T3);
    const rTamper = await runIn(db, { dir });
    check('แก้ 1 ไบต์ → exit 2 (checksum_mismatch)', rTamper.exitCode === 2 && rTamper.problems.some((p) => p.code === 'checksum_mismatch'), rTamper.log.text());
    check('ไฟล์ค้าง 0003 ไม่ถูกรัน', !(await tableExists(db, 't3')) && (await appliedRows(db)).length === 2);
    const rs = await runIn(db, { dir, mode: 'status' });
    check('--status รายงาน checksum ไม่ตรง (exit 2) โดยไม่เขียนอะไร', rs.exitCode === 2 && rs.log.text().includes('checksum ไม่ตรง'));

    // method = baseline ก็ถูกตรวจ checksum เช่นกัน
    const bdir = mkdir({ '0001_baseline.sql': baselineSql });
    const bdb = await createDb(legacyTpl);
    const rb = await runIn(bdb, { dir: bdir, mode: 'baseline' });
    check('baseline ผ่านด้วยไฟล์สำเนา', rb.exitCode === 0);
    fs.writeFileSync(path.join(bdir, '0001_baseline.sql'), baselineSql + '\n-- x');
    fs.writeFileSync(path.join(bdir, '0002_next.sql'), SQL_T2);
    const rbt = await runIn(bdb, { dir: bdir });
    check('แก้ไฟล์ที่บันทึกด้วย method=baseline → exit 2 และไม่รันไฟล์ถัดไป', rbt.exitCode === 2 && rbt.problems.some((p) => p.code === 'checksum_mismatch') && !(await tableExists(bdb, 't2')));
  }

  // ===========================================================================================================
  section('MR-AC-6: SQL ผิดกลางไฟล์ → exit 1 · object ก่อนจุดผิดไม่เหลือ · ไม่บันทึก · ไฟล์ถัดไปไม่รัน');
  {
    const dir = mkdir({
      '0001_ok.sql': SQL_T1,
      '0002_bad.sql': 'CREATE TABLE half (id INT);\nINSERT INTO half VALUES (1);\nSELECT * FROM no_such_table_zzz;\nCREATE TABLE never (id INT);\n',
      '0003_next.sql': SQL_T3,
    });
    const db = await createDb();
    const r = await runIn(db, { dir });
    check('exit 1', r.exitCode === 1, r.log.text());
    check('object ที่ไฟล์ล้มสร้างไว้ก่อนจุดผิดไม่เหลือ (ROLLBACK)', !(await tableExists(db, 'half')) && !(await tableExists(db, 'never')));
    const rows = await appliedRows(db);
    check('ไฟล์ที่ล้มไม่ถูกบันทึก · ไฟล์ก่อนหน้าที่ COMMIT แล้วคงอยู่', rows.map((x) => x.id).join() === '0001_ok' && (await tableExists(db, 't1')));
    check('ไฟล์ถัดไปไม่ถูกรัน', !(await tableExists(db, 't3')));
    const fresh = await createDb();
    const dir1 = mkdir({ '0001_bad.sql': 'CREATE TABLE x (id INT);\nSELECT nope();\n' });
    const r1 = await runIn(fresh, { dir: dir1 });
    check('ไฟล์แรกล้มบนฐานว่าง → ฐานยังว่างเปล่า (schema_migrations ไม่ถูกสร้างค้าง)', r1.exitCode === 1 && (await countTables(fresh)) === 0);
  }

  // ===========================================================================================================
  section('MR-AC-7: คำสั่งทำลายข้อมูลที่ไม่มีป้าย → exit 2 ก่อนรันไฟล์ใด · คอมเมนต์ไม่นับ · BEGIN/COMMIT → exit 2');
  {
    const destructive = {
      'DROP TABLE': 'DROP TABLE t1;',
      'drop table (ตัวพิมพ์เล็ก)': 'drop table if exists t1;',
      'DROP COLUMN': 'ALTER TABLE t1 DROP COLUMN v;',
      'DROP โดยไม่มีคำว่า COLUMN': 'ALTER TABLE t1 DROP v;',
      'DROP ซ่อนหลัง DROP CONSTRAINT': 'ALTER TABLE t1 DROP CONSTRAINT IF EXISTS zzz, DROP v;',
      TRUNCATE: 'TRUNCATE t1;',
      'DELETE FROM': 'DELETE FROM t1;',
      'DROP SCHEMA': 'DROP SCHEMA IF EXISTS s1 CASCADE;',
      'DROP ใน DO block': "DO $$ BEGIN EXECUTE 'DROP TABLE t1'; END $$;",
    };
    for (const [label, sql] of Object.entries(destructive)) {
      const dir = mkdir({ '0001_a.sql': SQL_T1, '0002_x.sql': sql + '\n' });
      const db = await createDb();
      const r = await runIn(db, { dir });
      check(`${label} ไม่มีป้าย → exit 2 และไม่รันไฟล์ใดเลย (แม้ 0001 ที่ปกติ)`, r.exitCode === 2 && r.problems.some((p) => p.code === 'destructive_unlabeled') && (await countTables(db)) === 0, r.log.text());
    }
    const safe = {
      'DROP TABLE ในคอมเมนต์ --': '-- DROP TABLE t1;\nSELECT 1;\n',
      'ทุกคำในคอมเมนต์บล็อก': '/* DROP TABLE t1; TRUNCATE t1; DELETE FROM t1; ALTER TABLE t1 DROP COLUMN v; */\nSELECT 1;\n',
      'DROP CONSTRAINT / DROP DEFAULT / DROP NOT NULL (ไม่ทำลายข้อมูล)': 'ALTER TABLE t1 ALTER COLUMN v DROP NOT NULL;\nALTER TABLE t1 ALTER COLUMN v DROP DEFAULT;\nALTER TABLE t1 ADD CONSTRAINT c1 CHECK (id > 0);\nALTER TABLE t1 DROP CONSTRAINT c1;\n',
      'DO block ที่มี BEGIN/END ข้างใน (ไม่ใช่คำสั่งคุมทรานแซกชัน)': "DO $$ BEGIN PERFORM 1; END $$;\n",
    };
    for (const [label, sql] of Object.entries(safe)) {
      const dir = mkdir({ '0001_a.sql': SQL_T1, '0002_x.sql': sql });
      const db = await createDb();
      const r = await runIn(db, { dir });
      check(`${label} → ไม่ถูกจับ (exit 0)`, r.exitCode === 0 && r.ran.length === 2, r.log.text());
    }
    check('ฟังก์ชันตรวจ: ชื่อที่ครอบด้วย "" ไม่ถูกจับ แต่ DROP จริงถูกจับ', findDestructive('CREATE TABLE "drop table x" (id INT);').length === 0 && findDestructive('DROP TABLE "x";').length === 1);
    for (const [label, sql] of Object.entries({ BEGIN: 'BEGIN;\nSELECT 1;\nCOMMIT;\n', 'ROLLBACK เดี่ยว ๆ': 'SELECT 1;\nROLLBACK;\n', 'START TRANSACTION': 'START TRANSACTION;\nSELECT 1;\n', 'begin ตัวพิมพ์เล็กไม่มีเซมิโคลอนต่อท้าย': 'begin\n' })) {
      const dir = mkdir({ '0001_a.sql': SQL_T1, '0002_tx.sql': sql });
      const db = await createDb();
      const r = await runIn(db, { dir });
      check(`ไฟล์มี ${label} → exit 2 ไม่รันอะไร`, r.exitCode === 2 && r.problems.some((p) => p.code === 'transaction_control') && (await countTables(db)) === 0, r.log.text());
    }
    const labeled = mkdir({ '0001_a.sql': SQL_T1, '0002_drop.sql': IRREV_DROP_T1 });
    check('ป้ายอยู่ในคอมเมนต์หัวไฟล์เท่านั้น: ป้ายกลางไฟล์ไม่นับ', hasIrreversibleLabel(IRREV_DROP_T1) && !hasIrreversibleLabel('SELECT 1;\n-- migrate:irreversible\nDROP TABLE t1;\n')
      && loadMigrations(labeled).migrations[1].irreversible === true);
    const midLabel = mkdir({ '0001_a.sql': SQL_T1, '0002_x.sql': 'SELECT 1;\n-- migrate:irreversible\nDROP TABLE t1;\n' });
    const dbMid = await createDb();
    check('ป้ายกลางไฟล์ + DROP → exit 2 (ไม่ถือว่าติดป้าย)', (await runIn(dbMid, { dir: midLabel })).exitCode === 2);
  }

  // ===========================================================================================================
  section('MR-AC-8: ขั้นที่ถอยกลับไม่ได้บนฐาน tracked — ธง · pg_dump · production');
  {
    const base = { '0001_a.sql': SQL_T1 };
    const setup = async (extra) => {
      const dir = mkdir({ ...base, ...extra });
      const db = await createDb();
      await runIn(db, { dir: mkdir(base) }); // ทำให้เป็นฐาน tracked ที่ 0001 รันแล้ว (ไฟล์เดียวกัน checksum เท่ากัน)
      return { dir, db };
    };
    const files = { '0002_drop_t1.sql': IRREV_DROP_T1, '0003_after.sql': SQL_T3 };

    {
      const { dir, db } = await setup(files);
      const r = await runIn(db, { dir });
      check('ไม่มีธง → exit 3 และไม่มีไฟล์ใดรัน (แม้ 0003 ที่ไม่ได้ติดป้าย)', r.exitCode === 3 && r.ran.length === 0 && (await tableExists(db, 't1')) && !(await tableExists(db, 't3'))
        && (await appliedRows(db)).length === 1, r.log.text());
      check('บอกธงที่ต้องใส่ตรงตัว: --allow-irreversible 0002_drop_t1', r.required.includes('--allow-irreversible 0002_drop_t1'));
      const wrong = await runIn(db, { dir, allowIrreversible: ['0003_after'] });
      check('ธงของไฟล์อื่นไม่ปลดไฟล์นี้ (หนึ่งธงต่อหนึ่งไฟล์) → exit 3', wrong.exitCode === 3 && (await tableExists(db, 't1')));
      const dry = await runIn(db, { dir, dryRun: true });
      check('--dry-run: exit 3 + บอกธง · ไม่เขียนอะไร', dry.exitCode === 3 && dry.required.length > 0 && (await tableExists(db, 't1')) && (await appliedRows(db)).length === 1);
    }
    {
      const { dir, db } = await setup(files);
      const backupDir = mkdir({});
      const r = await runIn(db, { dir, allowIrreversible: ['0002_drop_t1'], backupDir });
      check('มีธง + pg_dump สำเร็จ → exit 0 รันทั้งสองไฟล์', r.exitCode === 0 && r.ran.join() === '0002_drop_t1,0003_after' && !(await tableExists(db, 't1')) && (await tableExists(db, 't3')), r.log.text());
      const row = (await appliedRows(db)).find((x) => x.id === '0002_drop_t1');
      const backupPath = row.backup_file && (path.isAbsolute(row.backup_file) ? row.backup_file : path.join(ROOT, row.backup_file));
      check('backup_file ชี้ไฟล์จริงที่ชื่อ <id>-<timestamp>.sql ในโฟลเดอร์สำรอง', !!backupPath && fs.existsSync(backupPath) && /0002_drop_t1-.+\.sql$/.test(backupPath));
      const content = backupPath ? fs.readFileSync(backupPath, 'utf8') : '';
      check('ไฟล์สำรองมีสถานะ *ก่อน* ลบ (ตาราง t1 พร้อมข้อมูล) · mtime ไม่เกิน applied_at', content.includes('CREATE TABLE public.t1') && /1\tx/.test(content)
        && fs.statSync(backupPath).mtimeMs <= new Date(row.applied_at).getTime() + 1000);
      const other = (await appliedRows(db)).find((x) => x.id === '0003_after');
      check('ไฟล์ที่ไม่ใช่ irreversible ไม่มี backup_file', other.backup_file === null);
    }
    {
      const { dir, db } = await setup({ '0002_a.sql': IRREV_DROP_T1, '0003_mid.sql': SQL_T3, '0004_b.sql': '-- migrate:irreversible\nDROP TABLE t3;\n' });
      const r = await runIn(db, { dir, allowIrreversible: ['0002_a'] });
      check('สองไฟล์ที่ถอยไม่ได้ ขาดธงของไฟล์หลัง → exit 3 และไฟล์แรกก็ไม่รัน (ตัดสินตอนวางแผน)', r.exitCode === 3 && r.required.join() === '--allow-irreversible 0004_b'
        && (await tableExists(db, 't1')) && (await appliedRows(db)).length === 1, r.log.text());
      const both = await runIn(db, { dir, allowIrreversible: ['0002_a', '0004_b'] });
      check('ใส่ธงครบทั้งสอง → รันครบ', both.exitCode === 0 && both.ran.length === 3 && !(await tableExists(db, 't1')) && !(await tableExists(db, 't3')), both.log.text());
    }
    {
      const { dir, db } = await setup(files);
      const r = await runIn(db, { dir, allowIrreversible: ['0002_drop_t1'], pgDumpCandidates: ['definitely-not-a-real-pg-dump-binary'] });
      check('หา pg_dump ไม่เจอ (กันทั้ง PATH และ PG_DUMP_PATH) → ไม่รันอะไร exit 3', r.exitCode === 3 && r.required.some((x) => x.startsWith('pg_dump')) && (await tableExists(db, 't1')) && (await appliedRows(db)).length === 1, r.log.text());
      const bad = await runIn(db, { dir, allowIrreversible: ['0002_drop_t1'], pgDumpCandidates: [process.execPath] });
      check('pg_dump เจอแต่ dump ล้ม → ไม่รันไฟล์นี้ (exit 1) · ไม่ทิ้งไฟล์สำรองครึ่ง ๆ', bad.exitCode === 1 && (await tableExists(db, 't1')) && (await appliedRows(db)).length === 1
        && bad.log.text().includes('ไม่รันไฟล์นี้'), bad.log.text());
    }
    {
      const { dir, db } = await setup(files);
      const r = await runIn(db, { dir, allowIrreversible: ['0002_drop_t1'], nodeEnv: 'production' });
      check('NODE_ENV=production ไม่มี --confirm-production → exit 3 ไม่รันอะไร', r.exitCode === 3 && r.required.some((x) => x.startsWith('--confirm-production')) && (await tableExists(db, 't1')), r.log.text());
      const ok = await runIn(db, { dir, allowIrreversible: ['0002_drop_t1'], nodeEnv: 'production', confirmProduction: true });
      check('production + --confirm-production + --allow-irreversible → รันได้', ok.exitCode === 0 && !(await tableExists(db, 't1')), ok.log.text());
    }
    {
      // path ที่เก็บใน backup_file เมื่ออยู่ใต้ repo: ต้องเป็น backups/<ไฟล์> (relative)
      const { dir, db } = await setup(files);
      const sub = path.join(ROOT, 'backups', `_migtest_${rid}`);
      tempPaths.push(sub);
      const r = await runIn(db, { dir, allowIrreversible: ['0002_drop_t1'], backupDir: sub });
      const row = (await appliedRows(db)).find((x) => x.id === '0002_drop_t1');
      check('backup ใต้ <repo>/backups บันทึก path แบบ relative `backups/...`', r.exitCode === 0 && /^backups\/_migtest_.+\/0002_drop_t1-.+\.sql$/.test(row.backup_file), String(row && row.backup_file));
    }
    check('ฟังก์ชันตัดสิน production: NODE_ENV=production → จริง แม้ host เป็น localhost', isProductionTarget({ nodeEnv: 'production', databaseUrl: 'postgresql://u:changeme@localhost:5432/d' }) === true);
    check('ฟังก์ชันตัดสิน production: localhost · 127.0.0.1 · ::1 → ไม่ใช่ production', ['localhost', '127.0.0.1', '[::1]', 'LOCALHOST'].every((h) =>
      isProductionTarget({ nodeEnv: 'development', databaseUrl: `postgresql://u:changeme@${h}:5432/d` }) === false));
    check('ฟังก์ชันตัดสิน production: host ที่ไม่ใช่เครื่องตัวเองคืนจริง (ไม่ต้องต่อฐานนอกเครื่อง)', ['db.example.com', '10.0.0.5', '192.168.1.20', 'prod.abc.rds.amazonaws.com', 'localhost.evil.com'].every((h) =>
      isProductionTarget({ nodeEnv: 'development', databaseUrl: `postgresql://u:changeme@${h}:5432/d` }) === true));
    check('ฟังก์ชันตัดสิน production: อ่าน URL ไม่ได้/ว่าง → ถือว่า production · ไม่ตั้ง NODE_ENV + local → ไม่ใช่', isProductionTarget({ nodeEnv: undefined, databaseUrl: '' }) === true
      && isProductionTarget({ nodeEnv: undefined, databaseUrl: 'postgresql://u@localhost/d' }) === false);
    check('ตัวเรียก pg_dump: ลำดับหา PG_DUMP_PATH → pg_dump → path ของ Windows · path ที่ไม่มีจริงไม่ถูกเลือก',
      JSON.stringify(pgDumpCandidates({ PG_DUMP_PATH: '/x/pg_dump' })) === JSON.stringify(['/x/pg_dump', 'pg_dump', WINDOWS_DEFAULT])
      && JSON.stringify(pgDumpCandidates({})) === JSON.stringify(['pg_dump', WINDOWS_DEFAULT]) && findPgDump(['definitely-not-a-real-pg-dump-binary']) === null);
    const spawners = [];
    const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (e.name.endsWith('.js') && /child_process/.test(fs.readFileSync(p, 'utf8'))) spawners.push(path.relative(ROOT, p).split(path.sep).join('/')); } };
    walk(path.join(ROOT, 'server', 'src')); walk(path.join(ROOT, 'server', 'scripts'));
    check('[R] ตัวเรียก pg_dump มีที่เดียว: ไฟล์ server/ ที่ใช้ child_process มีแค่ pgDump.js', spawners.join() === 'server/src/db/pgDump.js', spawners.join());
    // fixture ทดสอบการถอด %-encoding — ประกอบ URL จากชิ้นส่วน (ไม่ใช่รหัสผ่านจริง)
    const encodedUrl = ['postgresql://', 'us%40er', ':', 'ch%40ngeme%21', '@db.local:5433/mydb?sslmode=require'].join('');
    const encEnv = connectionEnv(encodedUrl);
    check('connectionEnv ส่งรหัสผ่านผ่านตัวแปร PG* (ไม่ผ่าน argv) และถอดรหัส %', encEnv.PGPASSWORD === 'ch@ngeme!'
      && encEnv.PGUSER === 'us@er');
  }

  // ===========================================================================================================
  section('security.md #25 / review #39: เป้าหมายที่ runner ตัดสิน = เป้าหมายที่ไดรเวอร์ต่อจริง (?host= · ?port=)');
  {
    const prod = (url) => isProductionTarget({ nodeEnv: 'development', databaseUrl: url });
    check('?host=db.prod.example.com เหนือ authority localhost → production (ไม่ใช่ "ไม่ต้องมี --confirm-production" อีกแล้ว)',
      prod('postgresql://u:changeme@localhost:5432/appdb?host=db.prod.example.com&port=6543') === true
      && prod('postgresql://u:changeme@localhost/appdb?host=db.prod.example.com') === true && hostOf('postgresql://u@localhost/d?host=DB.Prod.Example.com') === 'db.prod.example.com');
    check('?host=localhost เหนือ authority ระยะไกล → ไม่ใช่ production (ไดรเวอร์ต่อเครื่องนี้จริง — ตัดสินตามที่ต่อจริงทั้งสองทิศ)',
      prod('postgresql://u:changeme@db.example.com:5432/appdb?host=localhost') === false && prod('postgresql://u@db.example.com/d?host=127.0.0.1') === false);
    check('?port= อย่างเดียวไม่เปลี่ยนการจำแนก host (localhost ยังไม่ใช่ production · host ไกลยังเป็น production)',
      prod('postgresql://u@localhost:5432/d?port=6543') === false && prod('postgresql://u@db.example.com:5432/d?port=5432') === true);
    // ---- MR-10 · UQ-19 · T-2509 (TP-2507.19): unix socket = เครื่องตัวเอง "เฉพาะ" 3 โฟลเดอร์มาตรฐาน · ที่เหลือ = production ----
    // ทุกทางที่ไดรเวอร์รับ ต้องให้ผลเดียวกัน: authority `%2F…` · `?host=/…` · `?host=%2F…` · `PGHOST=/…`
    const viaAuthority = (p) => `postgresql://u@${encodeURIComponent(p)}/d`;
    const viaQueryRaw = (p) => `postgresql://u@/d?host=${p}`;
    const viaQueryEnc = (p) => `postgresql://u@localhost/d?host=${encodeURIComponent(p)}`;
    const withPgHost = (p, url, fn) => {
      const saved = process.env.PGHOST;
      process.env.PGHOST = p;
      try { return fn(url); } finally { if (saved === undefined) delete process.env.PGHOST; else process.env.PGHOST = saved; }
    };
    const viaEnv = (p) => withPgHost(p, 'postgresql://u@/d', prod);
    const ROUTES = { authority: (p) => prod(viaAuthority(p)), 'query ?host=/…': (p) => prod(viaQueryRaw(p)), 'query ?host=%2F…': (p) => prod(viaQueryEnc(p)), 'PGHOST=/…': viaEnv };
    const verdicts = (p) => Object.entries(ROUTES).map(([name, f]) => `${name}=${f(p)}`).join(' ');
    const allRoutes = (p, want) => Object.values(ROUTES).every((f) => f(p) === want);
    check('unix socket โฟลเดอร์มาตรฐาน → เครื่องตัวเอง (ไม่ใช่ production) ครบทุกทาง: /var/run/postgresql · /run/postgresql · /tmp',
      ['/var/run/postgresql', '/run/postgresql', '/tmp'].every((p) => allRoutes(p, false)), ['/var/run/postgresql', '/run/postgresql', '/tmp'].map(verdicts).join(' | '));
    check('socket มาตรฐานที่มี / ท้าย (/tmp/ · /run/postgresql//) → ยังเป็นเครื่องตัวเอง (ตัด / ท้ายก่อนเทียบ)',
      ['/tmp/', '/var/run/postgresql/', '/run/postgresql//'].every((p) => allRoutes(p, false)), ['/tmp/', '/run/postgresql//'].map(verdicts).join(' | '));
    check('socket path อื่น → production ครบทุกทาง: /cloudsql/p:r:i (Cloud SQL) · /tmp/x · /var/run/postgresql/x · /var/run · /',
      ['/cloudsql/proj:reg:inst', '/tmp/x', '/var/run/postgresql/x', '/var/run', '/'].every((p) => allRoutes(p, true)),
      ['/cloudsql/proj:reg:inst', '/tmp/x', '/var/run/postgresql/x', '/var/run', '/'].map(verdicts).join(' | '));
    check('เทียบทั้ง path ไม่ใช่ขึ้นต้นด้วย: /tmp2 · /tmpfoo · /var/run/postgresql-x · /run/postgresql2 → production',
      ['/tmp2', '/tmpfoo', '/var/run/postgresql-x', '/run/postgresql2'].every((p) => allRoutes(p, true)), ['/tmp2', '/var/run/postgresql-x'].map(verdicts).join(' | '));
    check('ไม่ทำ path normalization (ผิดไปทางเข้ม): /tmp/../etc · /tmp/. · //tmp · /TMP (ตัวพิมพ์ต่าง) · รายการหลาย host → production',
      ['/tmp/../etc', '/tmp/.', '//tmp', '/TMP', '/tmp,/cloudsql/x'].every((p) => allRoutes(p, true)), ['/tmp/../etc', '//tmp', '/TMP'].map(verdicts).join(' | '));
    check('ตัวอย่างจริงของ Cloud SQL: authority แบบ %2Fcloudsql%2F… และ ?host=/cloudsql/… เหนือ authority localhost → production',
      prod('postgresql://u:changeme@%2Fcloudsql%2Fproj%3Areg%3Ainst/appdb') === true && prod('postgresql://u:changeme@localhost/appdb?host=/cloudsql/proj:reg:inst') === true
      && prod('postgresql://u@localhost/d?host=%2Fcloudsql%2Fproj%3Areg%3Ainst') === true);
    check('NODE_ENV=production ชนะ socket มาตรฐาน (สองสัญญาณ: อันใดอันหนึ่งพอ)',
      isProductionTarget({ nodeEnv: 'production', databaseUrl: viaAuthority('/var/run/postgresql') }) === true);
    check('ลำดับความสำคัญเหมือนไดรเวอร์: host ใน URL ชนะ PGHOST ทั้งสองทิศ (localhost + PGHOST=/cloudsql → ไม่ใช่ production · socket มาตรฐานใน URL + PGHOST ไกล → ไม่ใช่ production)',
      withPgHost('/cloudsql/proj:reg:inst', 'postgresql://u@localhost/d', prod) === false && withPgHost('db.prod.example.com', viaAuthority('/tmp'), prod) === false
      && withPgHost('db.prod.example.com', 'postgresql://u@/d', prod) === true);
    check('hostOf: socket มาตรฐาน → "localhost" · socket อื่นคืน path เดิม (ไม่ตัดแต่งจนกลายเป็น local)',
      hostOf(viaAuthority('/run/postgresql')) === 'localhost' && hostOf(viaQueryRaw('/cloudsql/proj:reg:inst')) === '/cloudsql/proj:reg:inst' && hostOf(viaAuthority('/tmp2')) === '/tmp2');
    check('resolveTarget ตัวเดียว: isSocket/isLocalSocket/effectiveHost ครบทั้งสามทาง + ไม่ใช่ socket → isSocket=false',
      (() => {
        const a = resolveTarget(viaAuthority('/tmp')); const b = resolveTarget(viaQueryRaw('/cloudsql/p:r:i')); const c = resolveTarget('postgresql://u@/d', { PGHOST: '/run/postgresql' });
        const d = resolveTarget('postgresql://u@db.example.com/d', { PGHOST: '/tmp' }); const e = resolveTarget('postgresql://u@/d', {});
        return a.isSocket && a.isLocalSocket && a.effectiveHost === '/tmp' && b.isSocket && !b.isLocalSocket && b.effectiveHost === '/cloudsql/p:r:i'
          && c.isSocket && c.isLocalSocket && !d.isSocket && d.effectiveHost === 'db.example.com' && !e.isSocket && e.effectiveHost === '';
      })());
    check('อ่านไม่ได้ → production: ไม่ใช่ postgres:// · port ไม่ใช่ตัวเลข · ว่าง',
      ['mysql://u@localhost/d', 'not a url', 'postgresql://u@localhost:abc/d', 'postgresql://u@localhost/d?port=xyz'].every((u) => prod(u) === true) && prod('') === true);
    const overridden = 'postgresql://u:changeme@localhost:5432/appdb?host=db.prod.example.com&port=6543';
    check('describeTarget (log) พิมพ์ host:port ที่ไดรเวอร์ต่อจริง และไม่มีรหัสผ่าน', describeTarget(overridden) === 'db.prod.example.com:6543/appdb' && !describeTarget(overridden).includes('changeme')
      && describeTarget('postgresql://u:changeme@h.example.com/d') === 'h.example.com/d' && describeTarget('mysql://x') === '(อ่าน DATABASE_URL ไม่ได้)');
    const envOf = connectionEnv(overridden);
    check('connectionEnv: ?port= ถึง PGPORT และ ?host= ถึง PGHOST (pg_dump สำรองฐานเดียวกับที่ migrate)', envOf.PGPORT === '6543' && envOf.PGHOST === 'db.prod.example.com' && envOf.PGDATABASE === 'appdb',
      JSON.stringify({ ...envOf, PGPASSWORD: undefined }));
    check('connectionEnv: ไม่มี host/port ใน URL → ไม่ตั้ง PGHOST/PGPORT (pg_dump ใช้ environment เดียวกับไดรเวอร์) · ?port= ชนะ authority',
      !('PGHOST' in connectionEnv('postgresql://u@/d')) && !('PGPORT' in connectionEnv('postgresql://u@localhost/d')) && connectionEnv('postgresql://u@localhost:5432/d?port=6000').PGPORT === '6000');
    let threw = false;
    try { connectionEnv('mysql://u@h/d'); } catch { threw = true; }
    check('connectionEnv: อ่านไม่ได้ → โยน Error (ไม่ dump ด้วยค่าเดา)', threw);

    // end-to-end: URL ที่ authority ชี้พอร์ตผิด (1) แต่ ?port= ชี้พอร์ตจริง → ไดรเวอร์ต่อได้ และ runner ใช้เป้าหมายเดียวกันทั้งสามจุด
    const real = new URL(dbUrl(await createDb()));
    const realPort = real.port || '5432';
    const via = new URL(real.toString());
    via.port = '1';
    via.searchParams.set('port', realPort);
    const rVia = await migrate({ connectionString: via.toString(), mode: 'status', nodeEnv: 'development', log: quiet() });
    check('URL ที่ authority ชี้พอร์ต 1 แต่ ?port= ชี้พอร์ตจริง: runner ต่อได้ (ไดรเวอร์ใช้ ?port=) และ log/PGPORT ตรงกัน',
      rVia.exitCode === 0 && describeTarget(via.toString()).includes(`:${realPort}/`) && connectionEnv(via.toString()).PGPORT === realPort, JSON.stringify(rVia.problems));

    // อ่านไม่ได้ → exit 2 (ไม่ throw ทะลุ)
    for (const bad of ['mysql://u@localhost/d', 'not a url', 'postgresql://u@localhost:abc/d']) {
      const log = quiet();
      const r = await migrate({ connectionString: bad, nodeEnv: 'development', log }).catch((e) => ({ threw: e.message }));
      check(`connection string อ่านไม่ได้ (${bad.slice(0, 20)}) → exit 2 ไม่ throw ไม่ลองต่อ`, r.exitCode === 2 && r.problems[0].code === 'bad_database_url', JSON.stringify(r));
    }
  }

  // ===========================================================================================================
  section('security.md #26 #30 #31: ด่านสำรอง — ไฟล์ต้องขึ้นต้นด้วยหัว pg_dump · มี timeout · env ของ libpq ไม่พาไปผิดฐาน');
  {
    check('DUMP_TIMEOUT_MS = 10 นาที (600000 ms)', DUMP_TIMEOUT_MS === 600000);
    const base = { '0001_a.sql': SQL_T1 };
    const files = { '0002_drop_t1.sql': IRREV_DROP_T1, '0003_after.sql': SQL_T3 };
    const setup = async () => {
      const dir = mkdir({ ...base, ...files });
      const db = await createDb();
      await runIn(db, { dir: mkdir(base) });
      return { dir, db };
    };
    // pg_dump ปลอม: บน Windows สร้างไฟล์รันได้ปลอมที่รับธงของ pg_dump ไม่ได้ จึงฉีดตัวแทน spawnSync ผ่าน spawnPgDump
    const calls = [];
    const fakeSpawn = (behaviour) => (bin, args, opts) => {
      if (args[0] === '--version') return { status: 0 };
      calls.push({ bin, args, opts });
      return behaviour(args[args.indexOf('--file') + 1]);
    };
    {
      const { dir, db } = await setup();
      const backupDir = mkdir({});
      const common = { dir, backupDir, allowIrreversible: ['0002_drop_t1'], pgDumpCandidates: ['fake-pg-dump'] };
      const r = await runIn(db, { ...common, spawnPgDump: fakeSpawn(() => ({ status: 0, stderr: '' })) });
      check('pg_dump ปลอมที่ exit 0 แต่ไม่เขียนไฟล์ → exit 1 · ไม่รันไฟล์ที่ถอยกลับไม่ได้ · ไม่บันทึกอะไร', r.exitCode === 1 && (await tableExists(db, 't1'))
        && (await appliedRows(db)).length === 1 && r.problems.some((p) => p.code === 'backup_failed') && r.log.text().includes('ไม่รันไฟล์นี้') && fs.readdirSync(backupDir).length === 0, r.log.text());
      const empty = await runIn(db, { ...common, spawnPgDump: fakeSpawn((file) => { fs.writeFileSync(file, ''); return { status: 0 }; }) });
      check('pg_dump ปลอมที่ exit 0 แล้วเขียนไฟล์ว่าง → exit 1 · ลบไฟล์ว่างทิ้ง · ไม่รันไฟล์นี้', empty.exitCode === 1 && (await tableExists(db, 't1')) && fs.readdirSync(backupDir).length === 0, empty.log.text());
      // #31(ข): ไฟล์ขยะที่ไม่ว่างต้องไม่ผ่าน — ต้องขึ้นต้นด้วยหัวของ pg_dump
      for (const [label, content] of [['1 ไบต์', 'x'], ['ข้อความอื่น', '-- fake dump\n'], ['หัวอยู่ไกลเกิน 4 KB', `${' '.repeat(5000)}\n-- PostgreSQL database dump\n`]]) {
        const junk = await runIn(db, { ...common, spawnPgDump: fakeSpawn((file) => { fs.writeFileSync(file, content); return { status: 0 }; }) });
        check(`pg_dump ปลอมที่ exit 0 แล้วเขียนไฟล์ขยะ (${label}) → exit 1 · ลบไฟล์ · ไม่รันไฟล์ที่ถอยกลับไม่ได้`, junk.exitCode === 1 && (await tableExists(db, 't1'))
          && fs.readdirSync(backupDir).length === 0 && junk.problems.some((p) => p.code === 'backup_failed'), junk.log.text());
      }
      check('หัว pg_dump รูปแบบจริงผ่าน: ขึ้นต้น -- · CRLF · มี \\restrict ตามหลังหัว · ไฟล์ที่ไม่มี = ไม่ผ่าน', ['--\n-- PostgreSQL database dump\n--\n\n\\restrict abc\n', '-- PostgreSQL database dump\r\n--\r\n'].every((c) => {
        const f = path.join(mkdir({}), 'h.sql');
        fs.writeFileSync(f, c);
        return hasDumpHeader(f);
      }) && !hasDumpHeader(path.join(mkdir({}), 'missing.sql')));
      const good = await runIn(db, { ...common, spawnPgDump: fakeSpawn((file) => { fs.writeFileSync(file, '--\n-- PostgreSQL database dump\n--\n'); return { status: 0 }; }) });
      check('(ควบคุม) pg_dump ปลอมที่เขียนไฟล์ที่มีหัว pg_dump → ผ่าน รันครบ และบันทึก backup_file', good.exitCode === 0 && !(await tableExists(db, 't1'))
        && (await appliedRows(db)).find((x) => x.id === '0002_drop_t1').backup_file !== null, good.log.text());
    }
    {
      calls.length = 0;
      const file = path.join(mkdir({}), 'x.sql');
      const url = ['postgresql://u:', 'changeme', '@localhost/d'].join('');
      let msg = '';
      try {
        dumpDatabase({ connectionString: url, file, candidates: ['fake-pg-dump'], spawn: fakeSpawn(() => ({ status: null, error: Object.assign(new Error('spawnSync ETIMEDOUT'), { code: 'ETIMEDOUT' }) })) });
      } catch (e) { msg = e.message; }
      check('pg_dump หมดเวลา (ETIMEDOUT) → โยน Error บอกว่าหมดเวลา · ไม่เหลือไฟล์', /หมดเวลา/.test(msg) && !fs.existsSync(file), msg);
      check('dumpDatabase ส่ง timeout (DUMP_TIMEOUT_MS) และ killSignal SIGKILL ให้ spawn · รหัสผ่านไม่อยู่ใน argv', calls.length === 1 && calls[0].opts.timeout === DUMP_TIMEOUT_MS && calls[0].opts.killSignal === 'SIGKILL'
        && calls[0].opts.env.PGDATABASE === 'd' && !calls[0].args.join(' ').includes('changeme'), JSON.stringify(calls[0] && calls[0].opts.timeout));
      // timeout จริง: process ที่ค้างจริงถูกฆ่าเมื่อเกินเวลา (ใช้ node เป็นตัวค้าง · ตั้งเพดาน 400 ms)
      const hang = (bin, args, opts) => (args[0] === '--version' ? { status: 0 } : spawnSync(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], opts));
      const t0 = Date.now();
      let msg2 = '';
      try { dumpDatabase({ connectionString: url, file, candidates: ['fake-pg-dump'], timeoutMs: 400, spawn: hang }); } catch (e) { msg2 = e.message; }
      check('process ที่ค้างจริงถูกฆ่าตามเพดานเวลา (< 20 วินาที) แล้วถือว่าสำรองล้ม', /หมดเวลา/.test(msg2) && Date.now() - t0 < 20000, `${msg2} (${Date.now() - t0} ms)`);
    }
    {
      // #31(ข): probe `pg_dump --version` มี timeout และ killSignal
      const probes = [];
      findPgDump(['fake-pg-dump'], (bin, args, opts) => { probes.push({ args, opts }); return { status: 0 }; });
      check('PROBE_TIMEOUT_MS = 30 วินาที · probe --version ส่ง timeout + killSignal SIGKILL ให้ spawn', PROBE_TIMEOUT_MS === 30000 && probes.length === 1 && probes[0].args[0] === '--version'
        && probes[0].opts.timeout === PROBE_TIMEOUT_MS && probes[0].opts.killSignal === 'SIGKILL', JSON.stringify(probes[0]));
      check('probe ที่หมดเวลา (status null) ถือว่ารันไม่ได้ → ข้ามไปตัวถัดไป · ไม่มีตัวไหนรันได้ → null',
        findPgDump(['a', 'b'], (bin) => (bin === 'a' ? { status: null, error: Object.assign(new Error('ETIMEDOUT'), { code: 'ETIMEDOUT' }) } : { status: 0 })) === 'b'
        && findPgDump(['a'], () => ({ status: null })) === null);
      // probe ค้างจริง: ตัวแทนส่งต่อ opts จริงของ findPgDump แต่ลดเพดานเหลือ 400 ms (ไม่รอ 30 วินาที) · process ที่ค้างต้องถูกฆ่า
      const t0 = Date.now();
      const hangingProbe = (bin, args, opts) => spawnSync(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { ...opts, timeout: 400 });
      check('probe ที่ค้างจริงถูกฆ่าตามเพดานเวลา แล้วถือว่าหา pg_dump ไม่เจอ (< 20 วินาที)', findPgDump(['hang'], hangingProbe) === null && Date.now() - t0 < 20000, `${Date.now() - t0} ms`);
    }
    {
      // #30: ตัวแปร libpq ที่ pg ไม่อ่านแต่เปลี่ยนเป้าหมาย ต้องไม่ตามไปถึง pg_dump
      const url = ['postgresql://u:', 'changeme', '@localhost:5436/target_db'].join('');
      const polluted = {
        PATH: '/bin', PGSERVICE: 'prod', PGSERVICEFILE: '/x/svc.conf', PGSYSCONFDIR: '/x', PGHOSTADDR: '10.9.9.9', pgservice: 'lower',
        PGTARGETSESSIONATTRS: 'read-write', PGLOADBALANCEHOSTS: 'random', PGHOST: 'env.example.com', PGPORT: '1', PGDATABASE: 'envdb', PGUSER: 'envuser', PGPASSFILE: '/x/pgpass', PGSSLMODE: 'require',
      };
      const out = dumpEnv(url, polluted);
      const leftovers = Object.keys(out).filter((k) => IGNORED_BY_DRIVER_ENV.includes(k.toUpperCase()));
      check('dumpEnv ตัด PGSERVICE · PGSERVICEFILE · PGSYSCONFDIR · PGHOSTADDR · PGTARGETSESSIONATTRS · PGLOADBALANCEHOSTS (รวมชื่อตัวพิมพ์เล็ก)', leftovers.length === 0
        && ['PGSERVICE', 'PGSERVICEFILE', 'PGHOSTADDR'].every((k) => IGNORED_BY_DRIVER_ENV.includes(k)), JSON.stringify(leftovers));
      check('dumpEnv: ค่าจาก connection string ชนะ PGHOST/PGPORT/PGDATABASE/PGUSER ของ environment · ตัวแปรที่ pg อ่านเหมือนกัน (PGPASSFILE, PGSSLMODE) และ PATH อยู่ครบ',
        out.PGHOST === 'localhost' && out.PGPORT === '5436' && out.PGDATABASE === 'target_db' && out.PGUSER === 'u' && out.PGPASSWORD === 'changeme'
        && out.PGPASSFILE === '/x/pgpass' && out.PGSSLMODE === 'require' && out.PATH === '/bin');
      check('dumpEnv ไม่แก้ baseEnv · baseEnv ว่างได้', polluted.PGSERVICE === 'prod' && Object.keys(dumpEnv(url, {})).sort().join() === 'PGDATABASE,PGHOST,PGPASSWORD,PGPORT,PGUSER');
      // ผ่าน dumpDatabase: spawn ได้ env ที่ตัดแล้ว แม้ environment ของ process ตั้งไว้
      calls.length = 0;
      const names = ['PGSERVICE', 'PGSERVICEFILE', 'PGHOSTADDR'];
      const saved = Object.fromEntries(names.map((k) => [k, process.env[k]]));
      Object.assign(process.env, { PGSERVICE: 'prod', PGSERVICEFILE: '/x/svc.conf', PGHOSTADDR: '10.9.9.9' });
      try {
        dumpDatabase({ connectionString: url, file: path.join(mkdir({}), 'e.sql'), candidates: ['fake-pg-dump'], spawn: fakeSpawn((file) => { fs.writeFileSync(file, '-- PostgreSQL database dump\n'); return { status: 0 }; }) });
      } finally {
        for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
      }
      const e = calls[0] && calls[0].opts.env;
      check('dumpDatabase ส่ง env ที่ไม่มี PGSERVICE/PGSERVICEFILE/PGHOSTADDR ให้ pg_dump แม้ environment ของ process ตั้งไว้', !!e && names.every((k) => !(k in e)) && e.PGHOST === 'localhost' && e.PGPORT === '5436', JSON.stringify(e && Object.keys(e)));
    }
    {
      // pg_dump จริง: service ที่ชี้ไปฐานที่ไม่มีอยู่ต้องไม่พา dump ไปผิดที่ · ควบคุม: ถ้าไม่ตัด pg_dump ต่อ service นั้นแล้วล้ม
      const db = await createDb();
      await q(db, 'CREATE TABLE marker_t (id INT)');
      const svcDir = mkdir({});
      const svcFile = path.join(svcDir, 'pg_service.conf');
      fs.writeFileSync(svcFile, '[decoy]\nhost=127.0.0.1\nport=1\ndbname=nowhere\nuser=nobody\n');
      const names = ['PGSERVICE', 'PGSERVICEFILE', 'PGHOSTADDR'];
      const saved = Object.fromEntries(names.map((k) => [k, process.env[k]]));
      Object.assign(process.env, { PGSERVICE: 'decoy', PGSERVICEFILE: svcFile, PGHOSTADDR: '127.0.0.1' });
      const outFile = path.join(svcDir, 'real.sql');
      let err = '';
      let control;
      try {
        control = spawnSync(PG_DUMP, ['--no-owner', '--no-privileges', '--file', path.join(svcDir, 'control.sql')], { encoding: 'utf8', env: { ...process.env, ...connectionEnv(dbUrl(db)) } });
        try { dumpDatabase({ connectionString: dbUrl(db), file: outFile }); } catch (e) { err = e.message; }
      } finally {
        for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
      }
      check('(ควบคุม) ถ้าไม่ตัด PGSERVICE: pg_dump ตัวจริงต่อ service ที่หลอกไว้แทนฐานที่ระบุ → ล้ม (พิสูจน์ว่าเทสต์ถัดไปมีผลจริง)', control.status !== 0, String(control.stderr).slice(0, 200));
      check('dumpDatabase + pg_dump ตัวจริง: PGSERVICE/PGSERVICEFILE/PGHOSTADDR ที่ตั้งไว้ไม่มีผล → dump ฐานที่ resolveTarget ระบุ (มี marker_t)', err === '' && fs.existsSync(outFile)
        && fs.readFileSync(outFile, 'utf8').includes('CREATE TABLE public.marker_t'), err);
      check('ไฟล์ dump จริงของ pg_dump 17 ผ่านเงื่อนไขหัวไฟล์ (hasDumpHeader)', fs.existsSync(outFile) && hasDumpHeader(outFile));
    }
  }

  // ===========================================================================================================
  section('security.md #28: ตัวตรวจคำสั่งทำลาย — CR เดี่ยว · MERGE DELETE · DROP OWNED · DROP TYPE/DOMAIN/EXTENSION CASCADE · ; ในค่าคงที่');
  {
    check('คอมเมนต์ -- ที่จบด้วย CR เดี่ยวซ่อน DROP TABLE ไม่ได้ (Postgres จบคอมเมนต์ที่ \\r)', findDestructive('-- ล้างทิ้ง\rDROP TABLE t;').includes('DROP TABLE')
      && findDestructive('SELECT 1; -- x\r\rTRUNCATE t;').includes('TRUNCATE') && findDestructive('-- x\r\nDROP TABLE t;').includes('DROP TABLE'));
    check('คอมเมนต์ -- ที่จบด้วย CR เดี่ยวซ่อน COMMIT ไม่ได้', findTransactionControl('CREATE TABLE a (id INT);\n-- c\rCOMMIT;\n').includes('COMMIT'));
    check('คอมเมนต์ที่มี CR เดี่ยวแต่ไม่มีคำสั่งตามหลัง ไม่ถูกจับ (ไม่หลงเกิน)', findDestructive('-- drop table t\rCREATE TABLE a (id INT);').length === 0);
    check('checksum ยังตามสัญญา MR-AC-5 (ตัด BOM + CRLF→LF เท่านั้น): CR เดี่ยวไม่ถูกแปลงใน checksum — ไฟล์ที่บันทึกแล้วจึงไม่ถูกจับว่าแก้',
      checksumOf('a\rb') !== checksumOf('a\nb') && checksumOf('a\r\nb') === checksumOf('a\nb'));
    check('MERGE … WHEN MATCHED THEN DELETE ถูกจับ · MERGE ที่ไม่ลบไม่ถูกจับ',
      findDestructive('MERGE INTO t USING s ON t.id = s.id WHEN MATCHED THEN DELETE;').includes('MERGE ... DELETE')
      && findDestructive('MERGE INTO t USING s ON t.id = s.id WHEN MATCHED AND s.gone THEN\n  DELETE\nWHEN NOT MATCHED THEN INSERT (id) VALUES (s.id);').includes('MERGE ... DELETE')
      && findDestructive('merge into t using s on t.id = s.id when matched then update set v = s.v when not matched then insert (id) values (s.id);').length === 0);
    check('DROP OWNED BY ถูกจับ', findDestructive('DROP OWNED BY app_old;').includes('DROP OWNED') && findDestructive('drop  owned\nby app_old cascade;').includes('DROP OWNED'));
    check('DROP TYPE/DOMAIN/EXTENSION … CASCADE ถูกจับ · ไม่มี CASCADE ไม่ถูกจับ',
      ['DROP TYPE mood CASCADE;', 'DROP TYPE IF EXISTS a, b CASCADE;', 'DROP DOMAIN IF EXISTS d\n  CASCADE;', 'drop extension pg_trgm cascade;'].every((s) => findDestructive(s).includes('DROP TYPE/DOMAIN/EXTENSION/COLLATION CASCADE'))
      && ['DROP TYPE mood;', 'DROP DOMAIN d RESTRICT;', 'DROP EXTENSION pg_trgm;', 'DROP TYPE a; SELECT 1 /* cascade */;', "DROP TYPE a; COMMENT ON TABLE t IS 'x CASCADE';"].every((s) => findDestructive(s).length === 0));
    check("ALTER TABLE … ADD c DEFAULT 'a;b', DROP col ถูกจับ (; ในค่าคงที่ไม่ตัด) · DROP CONSTRAINT ในรูปเดียวกันไม่ถูกจับ",
      findDestructive("ALTER TABLE t ADD c text DEFAULT 'a;b', DROP col;").includes('DROP COLUMN')
      && findDestructive("ALTER TABLE t ADD c text DEFAULT E'a\\';b', DROP c2;").includes('DROP COLUMN')
      && findDestructive("ALTER TABLE t ADD c text DEFAULT 'a;b', DROP CONSTRAINT k;").length === 0
      && findDestructive("ALTER TABLE t ADD c text DEFAULT 'a;b'; CREATE TABLE u (id INT);").length === 0);
    check('ช่องที่ยอมรับตามออกแบบ (U-20) ยังไม่ถูกจับ: UPDATE · ALTER COLUMN TYPE', findDestructive('UPDATE t SET v = NULL; ALTER TABLE t ALTER COLUMN v TYPE int USING 0;').length === 0);
    check('baseline ไม่ติดรูปแบบใหม่ (ยังไม่มีคำสั่งทำลายข้อมูล)', findDestructive(fs.readFileSync(path.join(MIG_DIR, '0001_baseline.sql'), 'utf8')).length === 0);

    // ---- #28 ช่องที่เหลือ (ตรวจซ้ำ 2026-11-26): ทุกรูปด้านล่างนี้ Postgres 17 รันจริง
    check('(1) DROP"b" ไม่มีช่องว่างก่อนชื่อที่ครอบ "" ถูกจับ · มีช่องว่างก็ถูกจับ',
      findDestructive('ALTER TABLE a DROP"b";').includes('DROP COLUMN') && findDestructive('ALTER TABLE a DROP "b";').includes('DROP COLUMN') && findDestructive('alter table a drop"b" ;').includes('DROP COLUMN'));
    check("(2) ; ในค่าคงที่ dollar-quote ไม่ตัด regex: ADD c DEFAULT $$x;y$$, DROP b · tag $q$ · ปนกับ string 'a;b'",
      findDestructive('ALTER TABLE t ADD c text DEFAULT $$x;y$$, DROP b;').includes('DROP COLUMN')
      && findDestructive('ALTER TABLE t ADD c text DEFAULT $q$x;y$q$, DROP b;').includes('DROP COLUMN')
      && findDestructive("ALTER TABLE t ADD c text DEFAULT $$x;y$$ || 'a;b', DROP b;").includes('DROP COLUMN'));
    check('(2) MERGE … (SELECT $$x;y$$ …) … THEN DELETE ถูกจับ · MERGE ที่ไม่ลบไม่ถูกจับ',
      findDestructive('MERGE INTO t USING (SELECT $$x;y$$ AS k) s ON t.k = s.k WHEN MATCHED THEN DELETE;').includes('MERGE ... DELETE')
      && findDestructive('MERGE INTO t USING (SELECT $$x;y$$ AS k) s ON t.k = s.k WHEN MATCHED THEN UPDATE SET v = 1;').length === 0);
    check('(3) DROP FUNCTION/PROCEDURE/ROUTINE/AGGREGATE … CASCADE ถูกจับ · ไม่มี CASCADE ไม่ถูกจับ',
      ['DROP FUNCTION f CASCADE;', 'DROP FUNCTION IF EXISTS f(int) CASCADE;', 'drop procedure p\n cascade;', 'DROP ROUTINE r CASCADE;', 'DROP AGGREGATE a(int) CASCADE;'].every((s) => findDestructive(s).length === 1)
      && ['DROP FUNCTION f;', 'DROP FUNCTION f(int) RESTRICT;', 'DROP PROCEDURE p; SELECT 1 /* cascade */;'].every((s) => findDestructive(s).length === 0));
    check('(4) คอลัมน์ชื่อ expression/identity: DROP identity · DROP expression ถูกจับ (รวมหลังรายการอื่น และมี schema นำหน้า)',
      ['ALTER TABLE a DROP identity;', 'ALTER TABLE a DROP expression;', 'ALTER TABLE a DROP IDENTITY IF EXISTS;', 'ALTER TABLE s.a DROP identity;',
        'ALTER TABLE a ALTER COLUMN x DROP IDENTITY, DROP identity;', 'ALTER TABLE a ALTER COLUMN x SET DEFAULT 1, DROP expression;'].every((s) => findDestructive(s).includes('DROP COLUMN')));
    check('(4 ควบคุม) ตัวเลือกคอลัมน์จริง ALTER [COLUMN] x DROP EXPRESSION|IDENTITY|DEFAULT|NOT NULL · DROP CONSTRAINT ไม่ถูกจับ (รวมหลายช่องว่าง/ขึ้นบรรทัดใหม่/ชื่อครอบ ""/ไม่ใช่ ASCII)',
      ['ALTER TABLE a ALTER COLUMN x DROP EXPRESSION;', 'ALTER TABLE a ALTER x DROP IDENTITY;', 'ALTER TABLE a ALTER COLUMN x DROP IDENTITY IF EXISTS;', 'ALTER TABLE a ALTER COLUMN x DROP DEFAULT;',
        'ALTER TABLE a ALTER COLUMN x DROP  NOT\nNULL;', 'ALTER TABLE a ALTER COLUMN "x y" DROP IDENTITY;', 'ALTER TABLE a ALTER COLUMN é DROP EXPRESSION;', 'ALTER TABLE a  DROP  CONSTRAINT k;',
        'ALTER TABLE a ALTER COLUMN identity DROP NOT NULL;', 'CREATE TABLE a (identity INT, expression INT);', 'ALTER TABLE t ADD c text DEFAULT $$x;y$$, DROP CONSTRAINT k;'].every((s) => findDestructive(s).length === 0));
    check('(5) SELECT 1 AS é$$; COMMIT; SELECT 2 AS é$$; — $ ที่ต่อท้าย identifier (รวมที่ไม่ใช่ ASCII) ไม่เริ่ม dollar-quote → COMMIT ถูกจับ',
      findTransactionControl('SELECT 1 AS é$$; COMMIT; SELECT 2 AS é$$;').includes('COMMIT') && findTransactionControl('SELECT 1 AS a$$; COMMIT; SELECT 2 AS a$$;').includes('COMMIT')
      && findTransactionControl('SELECT 1 AS 世$$; ROLLBACK; SELECT 2 AS 世$$;').includes('ROLLBACK'));
    check('(5 ควบคุม) dollar-quote จริงยังซ่อน COMMIT/BEGIN ในตัวมัน: $$ COMMIT; $$ · tag ไม่ใช่ ASCII · ค่าคงที่ติดกัน $$a$$$$b; COMMIT;$$ · หลังชื่อที่ครอบ "" · DO block · คอมเมนต์ก่อน',
      ['SELECT $$ COMMIT; $$;', 'SELECT $é$ COMMIT; $é$;', 'SELECT $$a$$$$b; COMMIT;$$;', 'SELECT "é"$$ x; COMMIT; $$;', 'DO $$ BEGIN NULL; END $$;', 'SELECT 1 AS x; -- é$$\nSELECT $$ COMMIT; $$;'].every((s) => findTransactionControl(s).length === 0));
    // ---- #28 ตรวจซ้ำรอบสอง (2026-11-26): guard ของ E'…' ตาม identifier ของ PG · CASCADE ของ COLLATION / ALTER TYPE DROP ATTRIBUTE
    // BS = เครื่องหมาย \ จริง 1 ตัว (สร้างจากรหัสอักขระ กัน escape เพี้ยนตอนเขียนไฟล์)
    const BS = String.fromCharCode(92);
    check("(E1) ชื่อที่ลงท้าย e แล้วตามด้วยสตริงธรรมดา (ée'a\\' · a$e'a\\' · é$E'a\\') ไม่ใช่ E-string → COMMIT ที่ตามมาถูกจับ",
      [`SELECT ée'a${BS}'; COMMIT; SELECT ée'b${BS}';`, `SELECT a$e'a${BS}'; COMMIT; SELECT a$e'b${BS}';`, `SELECT 1 AS é$E'a${BS}'; COMMIT; SELECT 1 AS é$E'b${BS}';`,
        `SELECT aE'a${BS}'; COMMIT; SELECT aE'b${BS}';`].every((s) => findTransactionControl(s).includes('COMMIT')));
    check("(E1) ADD d ée DEFAULT ée'a;\\', DROP b → DROP COLUMN ถูกจับ · MERGE … ée'x;\\' … THEN DELETE → MERGE ... DELETE ถูกจับ",
      findDestructive(`ALTER TABLE t ADD d ée DEFAULT ée'a;${BS}', DROP b;`).includes('DROP COLUMN')
      && findDestructive(`MERGE INTO t USING (SELECT ée'x;${BS}' AS k) s ON true WHEN MATCHED THEN DELETE;`).includes('MERGE ... DELETE'));
    check("(E1 ควบคุม) E'…' จริงหลังช่องว่าง/ตัวดำเนินการ/วงเล็บ/dollar-quote ยังเป็น E-string (\\' ไม่ปิดสตริง) → COMMIT ข้างในไม่ถูกจับ",
      [`SELECT E'a${BS}'; COMMIT; b';`, `SELECT 1||E'a${BS}'; COMMIT; b';`, `SELECT (e'a${BS}'; COMMIT; b');`, `SELECT x=e'a${BS}'; COMMIT; b';`,
        `SELECT\n E'a${BS}'; COMMIT; b'`, `SELECT $$x$$||E'a${BS}'; COMMIT; b';`, `SELECT $$x$$E'a${BS}'; COMMIT; b';`].every((s) => findTransactionControl(s).length === 0)
      && findDestructive(`ALTER TABLE t ADD c text DEFAULT E'a${BS}';b', DROP c2;`).includes('DROP COLUMN'));
    check('(C1) DROP COLLATION … CASCADE ถูกจับ · ไม่มี CASCADE/RESTRICT ไม่ถูกจับ',
      ['DROP COLLATION cx CASCADE;', 'drop collation if exists s.cx\n  cascade;'].every((s) => findDestructive(s).includes('DROP TYPE/DOMAIN/EXTENSION/COLLATION CASCADE'))
      && ['DROP COLLATION cx;', 'DROP COLLATION IF EXISTS cx RESTRICT;', 'DROP COLLATION cx; SELECT 1 /* cascade */;'].every((s) => findDestructive(s).length === 0));
    check('(C2) ALTER TYPE … DROP ATTRIBUTE … CASCADE ถูกจับ · ADD ATTRIBUTE (แม้มี CASCADE) / DROP ATTRIBUTE ไม่มี CASCADE / ADD VALUE ไม่ถูกจับ',
      ['ALTER TYPE ct DROP ATTRIBUTE q CASCADE;', 'alter type ct\n  drop attribute if exists q\n  cascade;'].every((s) => findDestructive(s).includes('ALTER TYPE DROP ATTRIBUTE CASCADE'))
      && ['ALTER TYPE ct ADD ATTRIBUTE q int;', 'ALTER TYPE ct ADD ATTRIBUTE q int CASCADE;', 'ALTER TYPE ct DROP ATTRIBUTE q;', "ALTER TYPE ct ADD VALUE 'x';",
        'ALTER TYPE ct ADD ATTRIBUTE q int; SELECT 1 /* drop attribute cascade */;'].every((s) => findDestructive(s).length === 0));
    check('(E1/C ควบคุม) 0001_baseline.sql ยังสะอาด: findDestructive = [] และ findTransactionControl = []',
      JSON.stringify(findDestructive(fs.readFileSync(path.join(MIG_DIR, '0001_baseline.sql'), 'utf8'))) === '[]'
      && JSON.stringify(findTransactionControl(fs.readFileSync(path.join(MIG_DIR, '0001_baseline.sql'), 'utf8'))) === '[]');
    check('EXECUTE ต่อสตริงใน DO block ตรวจด้วย regex ไม่ได้โดยธรรมชาติ → ยังไม่ถูกจับ (ช่องที่รู้และยอมรับ — ผู้เขียนติดป้ายเอง · qa ตรวจด้วยตา)',
      findDestructive("DO $$ BEGIN EXECUTE 'DR' || 'OP TAB' || 'LE t'; END $$;").length === 0);
    check('checksum ไม่เปลี่ยน (normalizeSql): ตัด BOM + CRLF→LF เท่านั้น · ข้อความที่มี $…$/é ไม่ถูกแตะ',
      checksumOf('﻿SELECT 1 AS é$$;\r\nCOMMIT;') === checksumOf('SELECT 1 AS é$$;\nCOMMIT;') && checksumOf('a\rb') !== checksumOf('a\nb')
      && checksumOf('SELECT 1;\n') === crypto.createHash('sha256').update('SELECT 1;\n', 'utf8').digest('hex'));
  }

  // ===========================================================================================================
  section('MR-AC-9: irreversible บนฐาน fresh → รันได้โดยไม่มีธงและไม่ dump');
  {
    const dir = mkdir({ '0001_a.sql': SQL_T1, '0002_drop_t1.sql': IRREV_DROP_T1, '0003_after.sql': SQL_T3 });
    const db = await createDb();
    const backupDir = mkdir({});
    const r = await runIn(db, { dir, backupDir, pgDumpCandidates: ['definitely-not-a-real-pg-dump-binary'], nodeEnv: 'production' });
    check('fresh + ไฟล์ irreversible ไม่มีธง (แม้ production และไม่มี pg_dump) → exit 0 รันครบ', r.exitCode === 0 && r.ran.length === 3 && !(await tableExists(db, 't1')), r.log.text());
    check('ไม่ dump: โฟลเดอร์สำรองว่าง · backup_file = NULL ทุกแถว', fs.readdirSync(backupDir).length === 0 && (await appliedRows(db)).every((x) => x.backup_file === null));
  }

  // ===========================================================================================================
  section('MR-AC-10: สอง runner พร้อมกันบนฐาน fresh → ทุกไฟล์ถูกรันครั้งเดียว ไม่มี error');
  {
    check('MIGRATE_LOCK_KEY ไม่ชน ROLLOVER_LOCK_KEY', migrator.MIGRATE_LOCK_KEY !== ROLLOVER_LOCK_KEY && Number.isInteger(migrator.MIGRATE_LOCK_KEY));
    const dir = mkdir({ '0001_slow.sql': 'SELECT pg_sleep(1.5);\n' + SQL_T1, '0002_b.sql': SQL_T2, '0003_c.sql': SQL_T3 });
    const db = await createDb();
    const t0 = Date.now();
    const [a, b] = await Promise.all([runIn(db, { dir }), runIn(db, { dir })]);
    check('ทั้งสองตัว exit 0 ไม่มี error', a.exitCode === 0 && b.exitCode === 0 && !/ERROR|ล้ม|ไม่สำเร็จ/.test(a.log.text() + b.log.text()), a.log.text() + '\n' + b.log.text());
    check('รวมแล้วรันครบ 3 ไฟล์ ครั้งเดียว: ตัวหนึ่งรันครบ อีกตัวไม่รันอะไร', [a.ran.length, b.ran.length].sort().join() === '0,3');
    check('ตัวที่สองรอ lock จริง (ใช้เวลาเกินเวลารันของไฟล์ช้า) และ schema_migrations ไม่ซ้ำ', Date.now() - t0 >= 1400 && (await appliedRows(db)).length === 3);
    // ผ่าน CLI จริง สองตัวพร้อมกันบนฐานว่าง (ไฟล์จริงของโปรเจกต์)
    const real = await createDb();
    const spawnCli = () => new Promise((resolve) => {
      const child = spawn(process.execPath, [path.join(ROOT, 'server', 'scripts', 'db-migrate.js')], { env: { ...process.env, DATABASE_URL: dbUrl(real), NODE_ENV: 'development' } });
      let out = '';
      child.stdout.on('data', (d) => { out += d; });
      child.stderr.on('data', (d) => { out += d; });
      child.on('close', (code) => resolve({ code, out }));
    });
    const [c1, c2] = await Promise.all([spawnCli(), spawnCli()]);
    const realCount = fs.readdirSync(MIG_DIR).filter((f) => FILE_RE.test(f)).length;
    check('CLI สองตัวพร้อมกันบนฐานว่าง: exit 0 ทั้งคู่ · แถว schema_migrations = จำนวนไฟล์ · ไม่มี ERROR', c1.code === 0 && c2.code === 0 && (await appliedRows(real)).length === realCount && !/\[ERROR\]/.test(c1.out + c2.out), c1.out + c2.out);
  }

  // ===========================================================================================================
  section('MR-AC-11: ลำดับสลับ · ชื่อผิดรูป · เลขซ้ำ · id ไม่มีไฟล์ → exit 2');
  {
    const db = await createDb();
    const dir = mkdir({ '0001_a.sql': SQL_T1, '0003_c.sql': SQL_T3 });
    await runIn(db, { dir });
    fs.writeFileSync(path.join(dir, '0002_b.sql'), SQL_T2);
    const r = await runIn(db, { dir });
    check('ไฟล์ค้างเลขน้อยกว่าไฟล์ที่บันทึกแล้วตัวสูงสุด → exit 2 (out_of_order) ไม่รัน', r.exitCode === 2 && r.problems.some((p) => p.code === 'out_of_order') && !(await tableExists(db, 't2')), r.log.text());
    fs.rmSync(path.join(dir, '0003_c.sql'));
    fs.rmSync(path.join(dir, '0002_b.sql'));
    const rMissing = await runIn(db, { dir });
    check('id ในตารางที่ไม่มีไฟล์ → exit 2 (unknown_applied)', rMissing.exitCode === 2 && rMissing.problems.some((p) => p.code === 'unknown_applied'), rMissing.log.text());

    const badNames = {
      'ขีดกลางแทนขีดล่าง': '0002-b.sql', 'เลขไม่ครบ 4 หลัก': '2_b.sql', 'ตัวพิมพ์ใหญ่': '0002_B.sql', 'ชื่อแบบเดิมที่มีวันที่': '2026-11-26-x.sql', 'นามสกุล .SQL': '0002_b.SQL', 'ไม่มีชื่อหลังเลข': '0002_.sql',
    };
    for (const [label, name] of Object.entries(badNames)) {
      const d = mkdir({ '0001_a.sql': SQL_T1, [name]: SQL_T2 });
      const fresh = await createDb();
      const res = await runIn(fresh, { dir: d });
      check(`ไฟล์ .sql ชื่อผิดรูป (${label}) → exit 2 ปฏิเสธทั้งชุด (ไม่ถูกข้ามเงียบ ๆ)`, res.exitCode === 2 && res.problems.some((p) => p.code === 'invalid_files') && (await countTables(fresh)) === 0, res.log.text());
    }
    const dup = mkdir({ '0001_a.sql': SQL_T1, '0002_b.sql': SQL_T2, '0002_c.sql': SQL_T3 });
    const dupDb = await createDb();
    const rd = await runIn(dupDb, { dir: dup });
    check('เลขซ้ำ → exit 2 ไม่รันอะไร', rd.exitCode === 2 && rd.log.text().includes('เลข 0002 ซ้ำ') && (await countTables(dupDb)) === 0, rd.log.text());
    const ignore = mkdir({ '0001_a.sql': SQL_T1, 'README.md': '# ไม่ใช่ SQL', '0002_notes.txt': 'DROP TABLE t1;', 'legacy/schema.sql': 'DROP TABLE t1;', 'legacy/0009_x.sql': 'DROP TABLE t1;' });
    const igDb = await createDb();
    const ri = await runIn(igDb, { dir: ignore });
    check('ไฟล์ที่ไม่ใช่ .sql และโฟลเดอร์ย่อย (legacy/) ไม่ถูกอ่าน → exit 0 รันแค่ 0001', ri.exitCode === 0 && ri.ran.join() === '0001_a' && (await tableExists(igDb, 't1')), ri.log.text());
    check('โฟลเดอร์ migrations จริงผ่านการตรวจชื่อ/เลขซ้ำ และไม่รวม legacy/', loadMigrations(MIG_DIR).errors.length === 0 && loadMigrations(MIG_DIR).migrations.every((m) => FILE_RE.test(m.file)));
  }

  // ===========================================================================================================
  section('MR-AC-12: ด่านตอนบูตของ server — ไม่มีตาราง · มีไฟล์ค้าง · checksum ไม่ตรง');
  {
    const bootSrc = fs.readFileSync(path.join(ROOT, 'server', 'src', 'index.js'), 'utf8');
    check('[R] ด่านบูตใช้โมดูลเดียวกับ runner (require ./db/migrate) และไม่มีตรรกะซ้ำ (ไม่อ้างตาราง/checksum เอง)', /require\('\.\/db\/migrate'\)/.test(bootSrc)
      && !/schema_migrations/.test(bootSrc) && !/createHash|sha256/.test(bootSrc));
    check('[R] server ไม่เรียก migrate() (ไม่รัน migration เอง)', !/\bmigrate\s*\(/.test(bootSrc));

    const fresh = await createDb();
    const s1 = await getStatus({ connectionString: dbUrl(fresh) });
    check('getStatus: ฐานว่าง (ไม่มีตาราง) → ไม่ ok', s1.ok === false && s1.state === 'fresh' && s1.problems.length > 0);
    const tracked = await createDb();
    cli('db-migrate.js', [], tracked);
    const s2 = await getStatus({ connectionString: dbUrl(tracked) });
    check('getStatus: ฐานตรงกับไฟล์ → ok', s2.ok === true && s2.state === 'tracked' && s2.pending.length === 0, JSON.stringify(s2));
    await q(tracked, "DELETE FROM schema_migrations WHERE id = '0001_baseline'");
    const s3 = await getStatus({ connectionString: dbUrl(tracked) });
    check('getStatus: มีไฟล์ค้าง → ไม่ ok บอก id ของไฟล์ค้าง', s3.ok === false && s3.pending.includes('0001_baseline'), JSON.stringify(s3));
    const mismatch = await createDb();
    cli('db-migrate.js', [], mismatch);
    await q(mismatch, "UPDATE schema_migrations SET checksum = repeat('0', 64)");
    const s4 = await getStatus({ connectionString: dbUrl(mismatch) });
    check('getStatus: checksum ไม่ตรง → ไม่ ok', s4.ok === false && s4.problems.some((p) => p.includes('checksum')), JSON.stringify(s4));
    const legacy = await createDb(legacyTpl);
    const s5 = await getStatus({ connectionString: dbUrl(legacy) });
    check('getStatus: ฐาน legacy (ไม่มี schema_migrations) → ไม่ ok', s5.ok === false && s5.state === 'legacy');

    const prodEnv = {
      NODE_ENV: 'production', JWT_SECRET: crypto.randomBytes(36).toString('base64url'), ADMIN_KEY: 'a'.repeat(24), GOOGLE_CLIENT_IDS: 'test.apps.googleusercontent.example', APPLE_BUNDLE_ID: 'com.test.migrate', AD_MOCK_REWARDED: 'false',
      // T-1312: กุญแจ nonce ของ Apple อยู่ใน FATAL_IN_PRODUCTION — ไม่ใส่ server ตายที่ด่าน env ก่อนถึงด่าน MR-12 ที่เทสต์นี้อ้างว่าตรวจ
      // สุ่มตอนรัน 32 ไบต์ (ไม่ซ้ำ JWT_SECRET · ไม่มี changeme · ไม่มีค่าลับในไฟล์)
      APPLE_NONCE_SECRET: crypto.randomBytes(32).toString('hex'),
    };
    const boot = (db, extraEnv, { waitFor, timeoutMs = 20000 }) => new Promise((resolve) => {
      const port = String(40000 + Math.floor(Math.random() * 9000));
      const child = spawn(process.execPath, [path.join(ROOT, 'server', 'src', 'index.js')], { env: { ...process.env, DATABASE_URL: dbUrl(db), PORT: port, ...extraEnv } });
      let out = '';
      let done = false;
      const finish = (res) => { if (done) return; done = true; clearTimeout(timer); child.kill(); resolve({ ...res, out }); };
      const timer = setTimeout(() => finish({ timedOut: true }), timeoutMs);
      const onData = (d) => { out += d; if (waitFor && out.includes(waitFor)) finish({ started: true }); };
      child.stdout.on('data', onData);
      child.stderr.on('data', onData);
      child.on('close', (code) => finish({ code }));
    });

    const pFresh = await createDb();
    const b1 = await boot(pFresh, prodEnv, {});
    check('production + ไม่มีตาราง → process ออกด้วย exit ≠ 0 (ไม่ listen)', b1.code !== undefined && b1.code !== 0 && !b1.out.includes('กำลังทำงานที่') && b1.out.includes('migration ไม่ตรงกับโค้ด'), b1.out);
    check('server ไม่รัน migration เอง: ฐานยังว่างเปล่า', (await countTables(pFresh)) === 0);
    const pPending = await createDb();
    cli('db-migrate.js', [], pPending);
    await q(pPending, 'DELETE FROM schema_migrations'); // ไฟล์ทั้งหมดกลับไปค้าง (ฐานชั่วคราว ไม่ใช่ฐาน dev) — ไม่ระบุชื่อไฟล์ จะได้ไม่ต้องแก้เมื่อมี migration ใหม่
    const b2 = await boot(pPending, prodEnv, {});
    check('production + มีไฟล์ค้าง → exit ≠ 0', b2.code !== undefined && b2.code !== 0 && b2.out.includes('ไฟล์ migration ค้าง'), b2.out);
    check('server ไม่รัน migration เอง: ไฟล์ค้างยังค้าง', (await q(pPending, 'SELECT count(*)::int AS n FROM schema_migrations')).rows[0].n === 0);
    // T-1301 + T-1302 ขึ้นพร้อมกัน (plan.md ข้อ 10 · MR-12): โค้ดรอบแอปต้องการ 0002 — ฐานที่ยังอยู่แค่ 0001 ต้องไม่ถูกปล่อยให้บูตบน production
    const pOnly1 = await createDb();
    await runIn(pOnly1, { dir: mkdir({ '0001_baseline.sql': baselineSql }) });
    const b2b = await boot(pOnly1, prodEnv, {});
    check('production + ฐานอยู่แค่ 0001 (0002_mobile_app ค้าง) → exit ≠ 0 บอกไฟล์ที่ค้าง', b2b.code !== undefined && b2b.code !== 0 && b2b.out.includes('0002_mobile_app'), b2b.out);
    check('…และ server ไม่รัน 0002 เอง', (await q(pOnly1, 'SELECT count(*)::int AS n FROM schema_migrations')).rows[0].n === 1);
    const pMismatch = await createDb();
    cli('db-migrate.js', [], pMismatch);
    await q(pMismatch, "UPDATE schema_migrations SET checksum = repeat('f', 64)");
    const b3 = await boot(pMismatch, prodEnv, {});
    check('production + checksum ไม่ตรง → exit ≠ 0', b3.code !== undefined && b3.code !== 0 && b3.out.includes('checksum'), b3.out);
    const pOk = await createDb();
    cli('db-migrate.js', [], pOk);
    const b4 = await boot(pOk, prodEnv, { waitFor: 'กำลังทำงานที่' });
    check('production + ฐานตรงกับไฟล์ → เริ่มได้ปกติ ไม่มี error ของ migration', b4.started === true && !b4.out.includes('migration ไม่ตรงกับโค้ด'), b4.out);
    const dFresh = await createDb();
    const b5 = await boot(dFresh, { NODE_ENV: 'development' }, { waitFor: 'กำลังทำงานที่' });
    check('ไม่ใช่ production + ฐานไม่ตรง → เริ่มได้พร้อม warning (ไม่ exit)', b5.started === true && b5.out.includes('[WARN]') && b5.out.includes('migration ไม่ตรงกับโค้ด'), b5.out);
    check('server ไม่รัน migration เอง (แม้ dev): ฐานยังว่างเปล่า', (await countTables(dFresh)) === 0);
    const b6 = await boot(dFresh, { NODE_ENV: 'development', DATABASE_URL: 'postgresql://nobody:changeme@127.0.0.1:1/none' }, { waitFor: 'กำลังทำงานที่' });
    check('ไม่ใช่ production + ต่อฐานไม่ได้ → เตือนแล้วเริ่มต่อ', b6.started === true && b6.out.includes('ตรวจสถานะ migration ไม่ได้'), b6.out);
    const b7 = await boot(dFresh, { ...prodEnv, DATABASE_URL: 'postgresql://nobody:changeme@127.0.0.1:1/none' }, {});
    check('production + ต่อฐานไม่ได้ (ยืนยันไม่ได้ว่าตรงกับโค้ด) → exit ≠ 0', b7.code !== undefined && b7.code !== 0 && b7.out.includes('ตรวจสถานะ migration ไม่ได้'), b7.out);
  }

  // ===========================================================================================================
  section('MR-AC-13: db:init = db:migrate · ไม่มี season-reset · README ไม่มีขั้นที่ทำให้ข้อมูลหาย · legacy/ เนื้อเท่าเดิม');
  {
    const norm = (out, db) => out.split('\n')
      .filter((l) => !l.includes('db:init เป็นชื่อเรียกอีกชื่อของ db:migrate'))
      .map((l) => l.replace(/\[\d{4}-\d\d-\d\dT[^\]]+\]/g, '[T]').split(db).join('<DB>').replace(/fbs_migtest_[a-z0-9_]+/g, '<DB>')
        .replace(/\(\d+ ms\)/g, '(N ms)').replace(/ใช้เวลา \d+ ms/g, 'ใช้เวลา N ms').replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, '<TS>'))
      .join('\n');
    const scenarios = [
      ['fresh รันจริง', [], null],
      ['รันซ้ำ', [], null],
      ['--status', ['--status'], null],
      ['--dry-run', ['--dry-run'], null],
      ['ธงที่ไม่รู้จัก', ['--no-such-flag'], null],
      ['--allow-irreversible ไม่มี id', ['--allow-irreversible'], null],
      ['--baseline บนฐาน tracked', ['--baseline'], null],
    ];
    const dbMig = await createDb();
    const dbInit = await createDb();
    for (const [label, args] of scenarios) {
      const a = cli('db-migrate.js', args, dbMig);
      const b = cli('db-init.js', args, dbInit);
      check(`db:init = db:migrate (${label}): exit code และผลลัพธ์เท่ากัน`, a.status === b.status && norm(a.out, dbMig) === norm(b.out, dbInit), `${a.status} vs ${b.status}`);
    }
    const lgMig = await createDb(legacyTpl);
    const lgInit = await createDb(legacyTpl);
    for (const [label, args] of [['legacy ไม่ใส่ธง', []], ['legacy --baseline --dry-run', ['--baseline', '--dry-run']], ['legacy --baseline', ['--baseline']]]) {
      const a = cli('db-migrate.js', args, lgMig);
      const b = cli('db-init.js', args, lgInit);
      check(`db:init = db:migrate (${label})`, a.status === b.status && norm(a.out, lgMig) === norm(b.out, lgInit), `${a.status} vs ${b.status}`);
    }
    check('db-init.js เป็นแค่ตัวเรียก main() ของ db-migrate.js ด้วยธงทั้งหมด (ไม่แยกตรรกะ)', (() => {
      const src = fs.readFileSync(path.join(ROOT, 'server', 'scripts', 'db-init.js'), 'utf8');
      return /require\('\.\/db-migrate'\)/.test(src) && /main\(process\.argv\.slice\(2\)\)/.test(src) && !/readFileSync|\.query\(/.test(src);
    })());
    const rootPkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    const serverPkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'server', 'package.json'), 'utf8'));
    check('root: db:migrate และ db:init เรียก node ตรง ๆ (ธงผ่านถึง ไม่ผ่าน npm สองชั้น)', rootPkg.scripts['db:migrate'] === 'node server/scripts/db-migrate.js' && rootPkg.scripts['db:init'] === 'node server/scripts/db-init.js');
    check('server/package.json มี db:migrate + db:init', serverPkg.scripts['db:migrate'] === 'node scripts/db-migrate.js' && serverPkg.scripts['db:init'] === 'node scripts/db-init.js');
    check('ไม่มี db:reset และไม่มี season:reset ใน package.json ทั้งสอง · season:rollover คงเดิม', !('db:reset' in rootPkg.scripts) && !('db:reset' in serverPkg.scripts)
      && !('season:reset' in rootPkg.scripts) && !('season:reset' in serverPkg.scripts) && rootPkg.scripts['season:rollover'] && serverPkg.scripts['season:rollover']);
    check('ไม่มี server/scripts/season-reset.js', !fs.existsSync(path.join(ROOT, 'server', 'scripts', 'season-reset.js')));
    const lg = fs.readdirSync(LEGACY_DIR).filter((f) => f.endsWith('.sql')).sort();
    check('legacy/ มี 9 ไฟล์ .sql + README.md', lg.join() === Object.keys(LEGACY_SHA256).sort().join() && fs.existsSync(path.join(LEGACY_DIR, 'README.md')));
    check('ไฟล์ใน legacy/ sha256 เท่ากับก่อนย้าย (ย้ายแล้วไม่แก้แม้ไบต์เดียว)', lg.every((f) => crypto.createHash('sha256').update(fs.readFileSync(path.join(LEGACY_DIR, f))).digest('hex') === LEGACY_SHA256[f]),
      lg.filter((f) => crypto.createHash('sha256').update(fs.readFileSync(path.join(LEGACY_DIR, f))).digest('hex') !== LEGACY_SHA256[f]).join());
    check('ไม่มีไฟล์ .sql เดิมค้างที่ชั้นบนของ migrations/ (ชื่อทุกไฟล์ตรงรูป NNNN_*.sql)', fs.readdirSync(MIG_DIR).filter((f) => f.endsWith('.sql')).every((f) => FILE_RE.test(f)));
    const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
    check('README: ใช้ db:migrate · มีหัวข้อ --baseline · ธง --allow-irreversible/--dry-run · ห้ามรัน legacy/ ด้วยมือ', readme.includes('npm run db:migrate') && readme.includes('--baseline')
      && readme.includes('--allow-irreversible') && readme.includes('--dry-run') && /ห้ามรันไฟล์ใน `server\/src\/db\/migrations\/legacy\/` ด้วยมือ/.test(readme));
    check('README: ไม่มีขั้นตอนที่ทำให้ข้อมูลหาย (ไม่สั่งรัน db:init เพื่อล้างตาราง · ไม่มี db:reset · ไม่มี season:reset)', !/db:reset|season:reset|ล้างตารางทั้งหมด|เสียข้อมูล/.test(readme)
      && !/^\s*npm run db:init\s*$/m.test(readme));
    check('[R] คอมเมนต์ที่อ้างไฟล์เดิมชี้ 0001_baseline.sql / db:migrate แล้ว (enums.js · ranking.test.js) และคอมเมนต์ขัดกันเองของ db-init.js หายไป', /0001_baseline\.sql/.test(fs.readFileSync(path.join(ROOT, 'server', 'src', 'db', 'enums.js'), 'utf8').split('\n')[0])
      && /db:migrate/.test(fs.readFileSync(path.join(ROOT, 'tests', 'ranking.test.js'), 'utf8')) && !/ไม่อยู่ในรายการนี้/.test(fs.readFileSync(path.join(ROOT, 'server', 'scripts', 'db-init.js'), 'utf8')));
    check('parseArgs: ธง/ค่าถูกต้อง · ธงไม่รู้จัก · --status ร่วมกับ --baseline ไม่ได้', (() => {
      const a = parseArgs(['--allow-irreversible', '0003_x', '--allow-irreversible=0004_y', '--confirm-production', '--dry-run']);
      return a.mode === 'run' && a.dryRun && a.confirmProduction && a.allowIrreversible.join() === '0003_x,0004_y'
        && 'error' in parseArgs(['--confirm-prodution']) && 'error' in parseArgs(['--status', '--baseline']) && 'error' in parseArgs(['--allow-irreversible', 'bad id']);
    })());
  }

  // ===========================================================================================================
  section('TP-2507.14: --status และ --dry-run ไม่เขียนอะไร · exit code ตรง · สรุปไม่พิมพ์รหัสผ่าน');
  {
    const secret = secretOfUrl();
    const legacy = await createDb(legacyTpl);
    const beforeLegacy = fullDump(legacy);
    const outs = [];
    for (const args of [['--status'], ['--dry-run'], ['--baseline', '--dry-run'], ['--status', '--dry-run']]) {
      const r = cli('db-migrate.js', args, legacy);
      outs.push(r.out);
      check(`legacy ${args.join(' ')}: ไม่เขียนอะไร (dump ก่อน/หลังเท่ากัน · ไม่มี schema_migrations)`, fullDump(legacy) === beforeLegacy && !(await tableExists(legacy, 'schema_migrations')), `exit=${r.status}`);
    }
    const tracked = await createDb();
    cli('db-migrate.js', [], tracked);
    const beforeTracked = fullDump(tracked);
    const rs = cli('db-migrate.js', ['--status'], tracked);
    const rd = cli('db-migrate.js', ['--dry-run'], tracked);
    outs.push(rs.out, rd.out);
    check('tracked --status / --dry-run: exit 0 และไม่เขียนอะไร', rs.status === 0 && rd.status === 0 && fullDump(tracked) === beforeTracked);
    await q(tracked, "UPDATE schema_migrations SET checksum = repeat('0', 64)");
    const beforeBad = fullDump(tracked);
    const rbad = cli('db-migrate.js', ['--status'], tracked);
    const rbad2 = cli('db-migrate.js', [], tracked);
    check('checksum ไม่ตรง: --status exit 2 · รันจริง exit 2 · ไม่เขียนอะไร', rbad.status === 2 && rbad2.status === 2 && fullDump(tracked) === beforeBad);
    check('exit code: ไม่มี DATABASE_URL → 2', (() => {
      const r = spawnSync(process.execPath, [path.join(ROOT, 'server', 'scripts', 'db-migrate.js'), '--status'], { encoding: 'utf8', env: { ...process.env, DATABASE_URL: '' } });
      return r.status === 2;
    })());
    check('exit code: ต่อฐานไม่ได้ → 1', cli('db-migrate.js', ['--status'], tracked, { DATABASE_URL: 'postgresql://nobody:changeme@127.0.0.1:1/none' }).status === 1);
    check('สรุป/log ของ runner ไม่พิมพ์รหัสผ่านของ DATABASE_URL', outs.every((o) => !o.includes(secret)) && !describeTarget('postgresql://u:changeme@db.example.com:6543/mydb').includes('changeme')
      && describeTarget('postgresql://u:changeme@db.example.com:6543/mydb') === 'db.example.com:6543/mydb');
    check('สรุปพิมพ์ host และชื่อฐาน', outs[0].includes('/' + legacy) && /localhost|127\.0\.0\.1/.test(outs[0]));
  }
}

(async () => {
  let crashed = false;
  try {
    await main();
  } catch (err) {
    crashed = true;
    console.log('  FAIL เทสต์พังกลางทาง :: ' + (err && err.stack ? err.stack : err));
  } finally {
    await dropAllDbs();
  }
  console.log(`\nผ่าน ${pass} · ไม่ผ่าน ${fail}${crashed ? ' · เทสต์พังกลางทาง' : ''}`);
  process.exit(fail === 0 && !crashed ? 0 : 1);
})();

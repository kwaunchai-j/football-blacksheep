const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');
const logger = require('../shared/logger');
const { findPgDump, dumpDatabase, pgDumpCandidates } = require('./pgDump');
const { resolveTarget } = require('./connectionTarget');

// Migration runner — design.md §4.2 (MR-1…MR-16) · plan.md เฟส 25 · แก้ security.md #20 / #21
//
// แทน db:init เดิมที่รันทุกไฟล์ซ้ำทุกครั้ง (monetization.sql DROP users ทุกรอบ) — ที่นี่แต่ละไฟล์รันครั้งเดียวต่อฐาน
// แล้วบันทึกลง schema_migrations · ไฟล์ที่บันทึกแล้วห้ามแก้ (checksum จับ) · ขั้นที่ถอยกลับไม่ได้ต้องมีป้าย + ธง + pg_dump
//
// โมดูลนี้เป็นตัวเดียวที่ตัดสินว่า "ฐานตรงกับไฟล์ไหม": server/scripts/db-migrate.js ใช้ migrate()
// และด่านตอนบูตของ server/src/index.js ใช้ getStatus() — ห้ามเขียนตรรกะเทียบซ้ำที่อื่น (MR-12)
// โมดูลนี้ไม่ใช้ pool ร่วมของแอป: ต่อด้วย connection string ที่ผู้เรียกส่งมาเสมอ (เทสต์ชี้ฐานชั่วคราวได้ ไม่แตะฐาน dev)

const MIGRATIONS_DIR = path.join(__dirname, 'migrations');
const ROOT_DIR = path.resolve(__dirname, '..', '..', '..');
const DEFAULT_BACKUP_DIR = path.join(ROOT_DIR, 'backups');

// advisory lock ของ runner — ต้องไม่ชน ROLLOVER_LOCK_KEY (815342 ใน seasonRepository) เพราะ advisory lock ทั้งสองแบบ
// (session / transaction) ใช้ key space เดียวกัน · เทสต์ตรึงว่าสองค่านี้ไม่เท่ากัน
const MIGRATE_LOCK_KEY = 7340216;

const BASELINE_ID = '0001_baseline';
const FILE_NAME_RE = /^[0-9]{4}_[a-z0-9_]+\.sql$/;
const IRREVERSIBLE_LABEL_RE = /^\s*--\s*migrate:irreversible\s*$/i;

// exit code (§4.2 ท้ายหัวข้อ ฉ): 0 สำเร็จ/ไม่มีอะไรค้าง · 1 SQL ล้ม · 2 ปฏิเสธเพราะเงื่อนไขก่อนรัน · 3 ต้องมีธงจากคน
const EXIT = Object.freeze({ OK: 0, SQL_FAILED: 1, REFUSED: 2, FLAG_REQUIRED: 3 });

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);

// ตารางของ runner เอง (§4.2 ก) — ไม่อยู่ในไฟล์ migration ใด runner สร้างในทรานแซกชันของไฟล์แรก
const SCHEMA_MIGRATIONS_DDL = `
CREATE TABLE schema_migrations (
  id          TEXT PRIMARY KEY CHECK (id ~ '^[0-9]{4}_[a-z0-9_]+$'),
  checksum    TEXT NOT NULL CHECK (checksum ~ '^[0-9a-f]{64}$'),
  method      TEXT NOT NULL CHECK (method IN ('run', 'baseline')),
  backup_file TEXT,
  applied_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  duration_ms INT CHECK (duration_ms >= 0)
)`;

// ลายนิ้วมือ MR-8 ข้อ (1) และ (8)
const BASELINE_TABLES = [
  'entities', 'entity_pairs', 'games', 'game_rounds', 'quiz_questions', 'users', 'coin_transactions', 'payments',
  'ad_reward_tickets', 'seasons', 'player_season_stats', 'frames', 'user_frames', 'season_game_results', 'item_catalog',
  'user_items', 'player_reports', 'headsup_categories', 'headsup_category_players',
];
const BASELINE_USER_FKS = [
  ['coin_transactions', 'user_id'], ['payments', 'user_id'], ['ad_reward_tickets', 'user_id'], ['player_season_stats', 'user_id'],
  ['user_frames', 'user_id'], ['season_game_results', 'user_id'], ['user_items', 'user_id'],
  ['player_reports', 'reporter_user_id'], ['player_reports', 'reported_user_id'],
];

// ---------------------------------------------------------------------------------------------------------------------
// อ่านไฟล์ + checksum + ตรวจเนื้อไฟล์ (ไม่แตะฐานข้อมูล)
// ---------------------------------------------------------------------------------------------------------------------

/** sha256 หลังตัด BOM และแปลง CRLF→LF — checkout บน Windows/Linux ได้ checksum เท่ากัน (MR-AC-5) */
function normalizeSql(text) {
  return text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
}

/**
 * ข้อความที่ใช้ *ตรวจเนื้อ* (ไม่ใช่คำนวณ checksum): เหมือน normalizeSql + CR เดี่ยว (\r) เป็น \n (security.md #28)
 * Postgres จบคอมเมนต์ `--` ที่ \r ด้วย แต่ stripSql จบที่ \n เท่านั้น → "-- x" ตามด้วย \r แล้ว DROP TABLE จะถูกมองเป็นคอมเมนต์ทั้งบรรทัด
 * แยกจาก normalizeSql โดยเจตนา: checksum ตามสัญญา MR-AC-5 = ตัด BOM + CRLF→LF เท่านั้น — ถ้า \r เดี่ยวเปลี่ยนด้วย
 * checksum ของไฟล์ที่บันทึกไว้แล้วซึ่งมี \r เดี่ยวจะเปลี่ยนและโดนจับว่า "ถูกแก้" ทั้งที่ไม่มีใครแก้
 */
function normalizeForScan(text) {
  return normalizeSql(text).replace(/\r/g, '\n');
}

function checksumOf(text) {
  return crypto.createHash('sha256').update(normalizeSql(text), 'utf8').digest('hex');
}

/** ตัวที่ต่อท้าย identifier ได้ใน lexer ของ Postgres: [A-Za-z\200-\377_0-9$] — \200-\377 = ทุกอักษรที่ไม่ใช่ ASCII */
const IDENT_CONT_RE = /[A-Za-z0-9_$\u0080-￿]/;
/** ตัวเปิด/ปิด dollar-quote — sticky (ใช้กับ lastIndex) เพื่อไม่ต้องตัดข้อความมาเทียบ */
const DOLLAR_TAG_RE = /\$(?:[A-Za-z_\u0080-￿][A-Za-z0-9_\u0080-￿]*)?\$/y;

/**
 * ตัดคอมเมนต์ (`--` และคอมเมนต์บล็อกที่ซ้อนได้แบบ Postgres) ออกจาก SQL โดยไม่หลงกับเครื่องหมายคำพูด
 * `blankLiterals`: true = ล้างเนื้อ string '...' และ dollar-quote ($$…$$) ให้ว่าง (ใช้ตรวจ BEGIN/COMMIT ไม่ให้เจอ
 * BEGIN ของ DO block) · false = เก็บไว้ (ใช้ตรวจ DROP/TRUNCATE — คำสั่งที่อยู่ใน DO block หรือ EXECUTE '…' ยังต้องจับได้
 * ผลคือเนื้อ string ที่บังเอิญมีคำเหล่านี้ถูกจับด้วย: ปลอดภัยไว้ก่อน ผู้เขียนแก้ได้ด้วยการติดป้าย)
 * @param {string} sql
 * `blankLiterals: 'strings'` = ล้างเฉพาะ string '...' แต่เก็บเนื้อ dollar-quote ไว้ · `'dollar'` = ล้างเฉพาะเนื้อ $…$ แต่เก็บ
 * string ไว้ (ใช้กับรูปแบบที่ผูกด้วย `;` — กัน `;` ในค่าคงที่ตัด regex เช่น `ADD c DEFAULT 'a;b', DROP col` หรือ
 * `DEFAULT $$x;y$$, DROP col` · security.md #28)
 * @param {{ blankLiterals: boolean | 'strings' | 'dollar' }} opts
 * @returns {string}
 */
function stripSql(sql, { blankLiterals }) {
  let out = '';
  let i = 0;
  const n = sql.length;
  const blankStrings = blankLiterals === true || blankLiterals === 'strings';
  const blankDollar = blankLiterals === true || blankLiterals === 'dollar';
  // อักขระล่าสุดที่อ่านเป็นส่วนต่อของ identifier ไหม — กฎ lexer ของ Postgres: `$` ที่ต่อท้าย identifier (ตัวอักษรรวมที่ไม่ใช่ ASCII ·
  // ตัวเลข · _ · $) ไม่เริ่ม dollar-quote · เป็นสถานะตาม token ไม่ใช่ดูจากข้อความที่ output ออกไป ไม่งั้น `$$a$$$$b$$`
  // (ค่าคงที่สองก้อนติดกัน) ถูกมองผิด · security.md #28
  let identCont = false;
  // identCont ณ ตอนอ่านตัวล่าสุด (ก่อนอัปเดตด้วยตัวนั้น) — ใช้ตัดสินว่า E ที่ตามด้วย ' เริ่ม token ใหม่ไหม
  let prevIdentCont = false;
  while (i < n) {
    const c = sql[i];
    const d = sql[i + 1];
    if (c === '-' && d === '-') {
      while (i < n && sql[i] !== '\n') i += 1;
      out += ' ';
      identCont = false;
      continue;
    }
    if (c === '/' && d === '*') {
      let depth = 1;
      i += 2;
      while (i < n && depth > 0) {
        if (sql[i] === '/' && sql[i + 1] === '*') { depth += 1; i += 2; }
        else if (sql[i] === '*' && sql[i + 1] === '/') { depth -= 1; i += 2; }
        else i += 1;
      }
      out += ' ';
      identCont = false;
      continue;
    }
    if (c === "'") {
      // E'...' ใช้ \ escape ได้ · '...' ธรรมดาใช้ '' เท่านั้น
      // E/e เป็นตัวนำของ E'..' ก็ต่อเมื่อมันเริ่ม token ใหม่ — ตัวก่อนหน้าไม่ต่อ identifier ตามกฎ lexer (IDENT_CONT_RE: รวม $ และอักษรไม่ใช่ ASCII)
      // `ée'a\'` / `a$e'a\'` = ชื่อชนิดตามด้วยสตริงธรรมดา ไม่ใช่ E-string · security.md #28 (รอบสอง)
      // ใช้สถานะ identCont ของตัวก่อน E (prevIdentCont) แทนการดู out[length-2]: out ของ dollar-quote/สตริงที่ล้างแล้วลงท้ายด้วย `$`/`'`
      // ซึ่งไม่ใช่ identifier จริง (`$$x$$E'..'` ต้องยังเป็น E-string) — ทั้งสองวิธีใช้ IDENT_CONT_RE ตัวเดียวกัน
      const prev = out[out.length - 1];
      const isEscapeString = (prev === 'E' || prev === 'e') && !prevIdentCont;
      let j = i + 1;
      while (j < n) {
        if (isEscapeString && sql[j] === '\\') { j += 2; continue; }
        if (sql[j] === "'") {
          if (sql[j + 1] === "'") { j += 2; continue; }
          break;
        }
        j += 1;
      }
      out += blankStrings ? "''" : sql.slice(i, j + 1); // true และ 'strings' ล้างเหมือนกัน
      i = j + 1;
      identCont = false;
      continue;
    }
    if (c === '"') {
      let j = i + 1;
      while (j < n) {
        if (sql[j] === '"') {
          if (sql[j + 1] === '"') { j += 2; continue; }
          break;
        }
        j += 1;
      }
      out += '""'; // ชื่อที่ครอบด้วย "" ไม่ใช่คำสั่ง — ไม่ต้องให้ชื่อตารางที่ตั้งว่า "drop table" ไปหลอกตัวตรวจ
      i = j + 1;
      identCont = false;
      continue;
    }
    if (c === '$' && !identCont) {
      // tag ตามกฎ lexer: ขึ้นต้นด้วยตัวอักษร (รวมที่ไม่ใช่ ASCII) หรือ _ · ต่อด้วยตัวอักษร/ตัวเลข/_ (ไม่มี $) · ไม่ตัดความยาว tag
      DOLLAR_TAG_RE.lastIndex = i;
      const tag = DOLLAR_TAG_RE.exec(sql);
      if (tag) {
        const open = tag[0];
        const end = sql.indexOf(open, i + open.length);
        if (end !== -1) {
          const body = sql.slice(i + open.length, end);
          out += blankDollar ? `${open}${open}` : `${open}${stripSql(body, { blankLiterals })}${open}`;
          i = end + open.length;
          identCont = false;
          continue;
        }
      }
    }
    out += c;
    prevIdentCont = identCont;
    identCont = IDENT_CONT_RE.test(c);
    i += 1;
  }
  return out;
}

// `ALTER TABLE … DROP <ชื่อคอลัมน์>` (ไม่มีคำว่า COLUMN — Postgres ถือว่าเป็น DROP COLUMN) · security.md #28
//  - DROP ตามด้วยช่องว่าง หรือด้วยชื่อที่ครอบ "" ทันที (`DROP"b"` — stripSql ย่อชื่อเป็น "")
//  - ไม่นับ DROP CONSTRAINT / DEFAULT / NOT NULL (คำสงวน — เป็นชื่อคอลัมน์ไม่ได้)
//  - EXPRESSION / IDENTITY ไม่ใช่คำสงวน จึงเป็นชื่อคอลัมน์ได้ (`DROP identity`) → ไม่นับเฉพาะรูปตัวเลือกคอลัมน์จริง
//    `ALTER [COLUMN] x DROP EXPRESSION|IDENTITY` (ต้องมี ALTER [COLUMN] ชื่อ นำหน้า DROP ทันที)
//  - `\s+(?!\s)` = กินช่องว่างทั้งหมด ไม่ให้ backtrack ไปหยุดกลางช่องว่างจน lookahead มองไม่เห็นคำ (`DROP  DEFAULT` สองช่องว่าง)
const SQL_IDENT = '(?:""|[A-Za-z_\\u0080-\\uFFFF][A-Za-z0-9_$\\u0080-\\uFFFF]*)';
const DROP_COLUMN_RE = new RegExp(
  '\\bALTER\\s+TABLE\\b[^;]*?(?:'
  + '\\bDROP(?:\\s+(?!\\s)(?!CONSTRAINT\\b|DEFAULT\\b|NOT\\s+NULL\\b|EXPRESSION\\b|IDENTITY\\b)|(?="))'
  + `|(?<!\\bALTER\\s+(?:COLUMN\\s+)?${SQL_IDENT}\\s+)\\bDROP\\s+(?:EXPRESSION|IDENTITY)\\b`
  + ')',
  'i',
);

/**
 * คำสั่งที่ทำลายข้อมูลได้ซึ่งเครื่องตรวจเจอ (MR-7): DROP TABLE · DROP COLUMN · DROP SCHEMA · TRUNCATE · DELETE FROM
 * นอกคอมเมนต์ · `ALTER TABLE t DROP col` (ไม่มีคำว่า COLUMN — Postgres ถือว่าเป็น DROP COLUMN) นับด้วย
 * ที่ตรวจไม่ได้: การทำลายข้อมูลด้วย UPDATE · ALTER COLUMN TYPE · DROP SEQUENCE/INDEX/VIEW — ผู้เขียนต้องติดป้ายเอง และ
 * qa-engineer ตรวจด้วยตา (design.md §4.2 MR-7 · test-plan U-20)
 * @param {string} sql
 * @returns {string[]}
 */
function findDestructive(sql) {
  const scan = normalizeForScan(sql);
  const code = stripSql(scan, { blankLiterals: false });
  // รูปแบบที่ผูกด้วย [^;] ต้องใช้ฉบับที่ค่าคงที่ถูกล้างแล้ว ไม่งั้น ';' ในค่าคงที่ ('a;b' หรือ $$x;y$$) ตัดคำสั่งกลางทาง
  // ใช้ทุกฉบับ (รวมผล): เดิม · ล้างแค่ string · ล้างแค่ $…$ · ล้างทั้งสอง (ค่าคงที่ทั้งสองแบบอยู่ในคำสั่งเดียวกัน)
  const variants = [code, .../** @type {Array<'strings' | 'dollar' | true>} */ (['strings', 'dollar', true]).map((blankLiterals) => stripSql(scan, { blankLiterals }))];
  const either = (re) => variants.some((v) => re.test(v));
  const found = [];
  if (/\bDROP\s+TABLE\b/i.test(code)) found.push('DROP TABLE');
  if (/\bDROP\s+SCHEMA\b/i.test(code)) found.push('DROP SCHEMA');
  if (/\bTRUNCATE\b/i.test(code)) found.push('TRUNCATE');
  if (/\bDELETE\s+FROM\b/i.test(code)) found.push('DELETE FROM');
  const dropsColumn = either(DROP_COLUMN_RE) || /\bDROP\s+COLUMN\b/i.test(code);
  if (dropsColumn) found.push('DROP COLUMN');
  // security.md #28: MERGE ... WHEN ... THEN DELETE ลบแถวโดยไม่มีคำว่า DELETE FROM · DROP OWNED ลบทุกอย่างที่ role เป็นเจ้าของ ·
  // DROP TYPE/DOMAIN/EXTENSION ... CASCADE ลามไปถึงคอลัมน์/ตารางที่ใช้ชนิดนั้น
  if (either(/\bMERGE\s+INTO\b[^;]*?\bTHEN\s+DELETE\b/i)) found.push('MERGE ... DELETE');
  if (/\bDROP\s+OWNED\b/i.test(code)) found.push('DROP OWNED');
  // COLLATION: ลบ collation แล้วคอลัมน์ที่ใช้มันหายพร้อมข้อมูล (security.md #28 รอบสอง)
  if (either(/\bDROP\s+(?:TYPE|DOMAIN|EXTENSION|COLLATION)\b[^;]*?\bCASCADE\b/i)) found.push('DROP TYPE/DOMAIN/EXTENSION/COLLATION CASCADE');
  // ALTER TYPE … DROP ATTRIBUTE … CASCADE ลบคอลัมน์ของตารางที่เป็น `OF type` พร้อมข้อมูล (security.md #28 รอบสอง) · ADD ATTRIBUTE ไม่ทำลาย
  if (either(/\bALTER\s+TYPE\b[^;]*?\bDROP\s+ATTRIBUTE\b[^;]*?\bCASCADE\b/i)) found.push('ALTER TYPE DROP ATTRIBUTE CASCADE');
  // DROP FUNCTION … CASCADE ลบคอลัมน์ generated ที่ใช้ฟังก์ชันนั้นพร้อมข้อมูล (security.md #28)
  if (either(/\bDROP\s+(?:FUNCTION|PROCEDURE|ROUTINE|AGGREGATE)\b[^;]*?\bCASCADE\b/i)) found.push('DROP FUNCTION/PROCEDURE/ROUTINE/AGGREGATE CASCADE');
  return found;
}

/** BEGIN / COMMIT / ROLLBACK ระดับคำสั่ง (MR-4) — BEGIN ที่อยู่ใน DO block / function body ไม่นับ */
function findTransactionControl(sql) {
  const code = stripSql(normalizeForScan(sql), { blankLiterals: true });
  const found = new Set();
  for (const statement of code.split(';')) {
    const m = /^\s*(BEGIN|COMMIT|ROLLBACK|START\s+TRANSACTION|END|ABORT)\b/i.exec(statement);
    if (m) found.add(m[1].toUpperCase().replace(/\s+/g, ' '));
  }
  return [...found];
}

/** ป้าย `-- migrate:irreversible` ต้องอยู่ในคอมเมนต์หัวไฟล์ (MR-9) — บรรทัดว่าง/คอมเมนต์ก่อนคำสั่งแรกเท่านั้น */
function hasIrreversibleLabel(sql) {
  for (const line of normalizeSql(sql).split('\n')) {
    const t = line.trim();
    if (t === '') continue;
    if (!t.startsWith('--')) return false;
    if (IRREVERSIBLE_LABEL_RE.test(t)) return true;
  }
  return false;
}

/**
 * อ่านเฉพาะ *.sql ชั้นบนสุดของโฟลเดอร์ (MR-1) — โฟลเดอร์ย่อย (legacy/) ไม่ถูกอ่าน · ไฟล์ .sql ชื่อผิดรูปหรือเลขซ้ำ = error
 * (ปฏิเสธทั้งชุด กันไฟล์ถูกข้ามเงียบ ๆ)
 * @param {string} [dir]
 */
function loadMigrations(dir = MIGRATIONS_DIR) {
  /** @type {string[]} */
  const errors = [];
  const names = fs.readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isFile() && /\.sql$/i.test(e.name))
    .map((e) => e.name)
    .sort();
  /** @type {Map<string, string[]>} */
  const byNumber = new Map();
  const migrations = [];
  for (const name of names) {
    if (!FILE_NAME_RE.test(name)) {
      errors.push(`ไฟล์ ${name} ชื่อผิดรูป — ต้องตรง ^[0-9]{4}_[a-z0-9_]+\\.sql$ (ถ้าไม่ใช่ migration ให้ย้ายออกจากโฟลเดอร์นี้)`);
      continue;
    }
    const number = name.slice(0, 4);
    byNumber.set(number, [...(byNumber.get(number) ?? []), name]);
    const sql = normalizeSql(fs.readFileSync(path.join(dir, name), 'utf8'));
    migrations.push({
      id: name.slice(0, -4),
      number: Number.parseInt(number, 10),
      file: name,
      sql,
      checksum: checksumOf(sql),
      irreversible: hasIrreversibleLabel(sql),
      destructive: findDestructive(sql),
      transactionControl: findTransactionControl(sql),
    });
  }
  for (const [number, files] of byNumber) {
    if (files.length > 1) errors.push(`เลข ${number} ซ้ำ: ${files.join(', ')} — แต่ละเลขมีได้ไฟล์เดียว`);
  }
  migrations.sort((a, b) => a.number - b.number);
  return { migrations, errors };
}

// ---------------------------------------------------------------------------------------------------------------------
// production? (MR-10) · host ของฐาน
// ---------------------------------------------------------------------------------------------------------------------

/**
 * host/port/ชื่อฐาน ของ connection string — ไม่มีรหัสผ่านเด็ดขาด (ใช้พิมพ์ลง log)
 * อ่านด้วย resolveTarget (pg-connection-string ตัวเดียวกับไดรเวอร์) → log ตรงกับฐานที่ต่อจริงแม้ใช้ ?host= / ?port= (security.md #25)
 */
function describeTarget(connectionString) {
  try {
    const t = resolveTarget(connectionString);
    const host = t.host || process.env.PGHOST || 'localhost';
    const port = t.port || process.env.PGPORT || '';
    return `${host}${port ? `:${port}` : ''}/${t.database}`;
  } catch {
    return '(อ่าน DATABASE_URL ไม่ได้)';
  }
}

/**
 * host ที่ไดรเวอร์ต่อจริง (ตัวพิมพ์เล็ก) · อ่านไม่ได้คืน null
 * ไม่ระบุ host = ไดรเวอร์ใช้ PGHOST ของ environment ก่อน แล้วค่อย localhost — ตามให้ตรงกัน (ตัวแปรชี้ไปเครื่องอื่น = ไม่ใช่เครื่องตัวเอง)
 * host แบบ path (ขึ้นต้นด้วย /) = unix socket (MR-10 · UQ-19 · review #41 (ข)): เป็นเครื่องตัวเอง **เฉพาะ** `/var/run/postgresql` ·
 * `/run/postgresql` · `/tmp` (เทียบทั้ง path หลังตัด `/` ท้าย) → คืน 'localhost' · path อื่นทุกตัว (เช่น `/cloudsql/…`) คืน path เดิม
 * ซึ่งไม่ใช่ local → production · ทุกทางที่ไดรเวอร์รับ (authority `%2F…` · `?host=/…` · `PGHOST=/…`) ผ่าน resolveTarget() ตัวเดียว
 */
function hostOf(connectionString) {
  try {
    const t = resolveTarget(connectionString);
    if (t.isSocket) return t.isLocalSocket ? 'localhost' : t.effectiveHost;
    return (t.effectiveHost || 'localhost').toLowerCase();
  } catch {
    return null;
  }
}

/**
 * ถือว่าเป็น production เมื่อ NODE_ENV=production **หรือ** host ไม่ใช่ localhost/127.0.0.1/::1 หรือ unix socket ในโฟลเดอร์มาตรฐาน
 * (MR-10 · security.md #23 · UQ-19) — ผลเดียวกันใช้ทั้ง `--confirm-production` ของไฟล์ irreversible และด่านบูต MR-12 (index.js เรียกฟังก์ชันนี้)
 * อ่าน host ไม่ได้ = ถือว่าเป็น production (ไว้ใจไม่ได้ก็ต้องเข้มไว้ก่อน)
 * @param {{ nodeEnv?: string, databaseUrl?: string }} input
 */
function isProductionTarget({ nodeEnv, databaseUrl }) {
  if (nodeEnv === 'production') return true;
  const host = hostOf(databaseUrl || '');
  if (host === null) return true;
  return !LOCAL_HOSTS.has(host);
}

// ---------------------------------------------------------------------------------------------------------------------
// อ่านสถานะฐาน (ไม่เขียนอะไร)
// ---------------------------------------------------------------------------------------------------------------------

function newClient(connectionString) {
  const client = new Client({ connectionString, connectionTimeoutMillis: 10000 });
  client.on('error', (err) => logger.error('Postgres client error:', err.message));
  return client;
}

async function listTables(client) {
  const res = await client.query("SELECT tablename FROM pg_tables WHERE schemaname = 'public'");
  return res.rows.map((r) => r.tablename);
}

/** fresh = ไม่มีตารางใดใน public · tracked = มี schema_migrations · legacy = มีตารางแต่ไม่มี schema_migrations (MR-6) */
function classify(tables) {
  if (tables.includes('schema_migrations')) return 'tracked';
  return tables.length === 0 ? 'fresh' : 'legacy';
}

async function readApplied(client) {
  const res = await client.query(
    'SELECT id, checksum, method, backup_file, applied_at, duration_ms FROM schema_migrations ORDER BY id'
  );
  return res.rows;
}

/**
 * ตัดสินแผนจากไฟล์ + สถานะฐาน — ฟังก์ชันบริสุทธิ์ (ไม่แตะฐาน) ใช้ร่วมกันทั้ง runner, --status, --dry-run และด่านบูต
 * ตรวจทั้งชุดก่อนรัน: ผิดข้อเดียวไม่รันอะไร (MR-5 ข้อ 4 · MR-7)
 */
function buildPlan({ loaded, state, applied }) {
  /** @type {{ code: string, message: string }[]} */
  const problems = loaded.errors.map((message) => ({ code: 'invalid_files', message }));
  const byId = new Map(loaded.migrations.map((m) => [m.id, m]));
  const appliedIds = new Set(applied.map((a) => a.id));

  for (const row of applied) {
    const file = byId.get(row.id);
    if (!file) {
      problems.push({ code: 'unknown_applied', message: `schema_migrations มี id "${row.id}" แต่ไม่มีไฟล์ ${row.id}.sql ในโฟลเดอร์ migrations` });
    } else if (file.checksum !== row.checksum) {
      problems.push({
        code: 'checksum_mismatch',
        message: `ไฟล์ ${file.file} ถูกแก้หลังบันทึกแล้ว (method=${row.method}) — checksum ไม่ตรง · ห้ามแก้ไฟล์ที่รัน/บันทึกแล้ว ให้ทำเป็นไฟล์ใหม่เลขถัดไป`,
      });
    }
  }

  const pending = state === 'legacy' ? [] : loaded.migrations.filter((m) => !appliedIds.has(m.id));

  const maxApplied = applied.reduce((max, row) => Math.max(max, Number.parseInt(row.id.slice(0, 4), 10)), -1);
  for (const m of pending) {
    if (m.number < maxApplied) {
      problems.push({
        code: 'out_of_order',
        message: `ไฟล์ค้าง ${m.file} มีเลขน้อยกว่าไฟล์ที่บันทึกแล้วตัวสูงสุด (${String(maxApplied).padStart(4, '0')}) — ลำดับสลับ มักมาจาก merge สองกิ่ง · เปลี่ยนเลขเป็นเลขถัดไป`,
      });
    }
    if (m.transactionControl.length > 0) {
      problems.push({
        code: 'transaction_control',
        message: `ไฟล์ ${m.file} มี ${m.transactionControl.join('/')} — runner คุมทรานแซกชันเอง ห้ามมี BEGIN/COMMIT/ROLLBACK ในไฟล์`,
      });
    }
    if (m.destructive.length > 0 && !m.irreversible) {
      problems.push({
        code: 'destructive_unlabeled',
        message: `ไฟล์ ${m.file} มีคำสั่งที่ทำลายข้อมูล (${m.destructive.join(', ')}) แต่ไม่มีบรรทัด "-- migrate:irreversible" ในคอมเมนต์หัวไฟล์`,
      });
    }
  }

  return {
    state,
    files: loaded.migrations,
    applied,
    pending,
    irreversiblePending: pending.filter((m) => m.irreversible),
    problems,
  };
}

async function inspect(client, dir) {
  const loaded = loadMigrations(dir);
  const state = classify(await listTables(client));
  const applied = state === 'tracked' ? await readApplied(client) : [];
  return buildPlan({ loaded, state, applied });
}

/**
 * ธง/เงื่อนไขที่ขาดสำหรับไฟล์ที่ถอยกลับไม่ได้ (MR-9) — ตัดสินตอนวางแผน ไม่ใช่รันไปครึ่งทางแล้วหยุด
 * ข้อยกเว้นเดียว: เริ่มจากสถานะ fresh ไม่ต้องมีอะไรเลย (ไม่มีข้อมูลให้เสีย)
 * @returns {string[]} ข้อความบอกสิ่งที่ต้องทำ (ว่าง = ผ่านครบ)
 */
function missingIrreversibleRequirements(plan, { allowIrreversible, confirmProduction, production, pgDumpPath }) {
  if (plan.state === 'fresh' || plan.irreversiblePending.length === 0) return [];
  const missing = [];
  for (const m of plan.irreversiblePending) {
    if (!allowIrreversible.includes(m.id)) missing.push(`--allow-irreversible ${m.id}`);
  }
  if (production && !confirmProduction) missing.push('--confirm-production (ฐานนี้ถือว่าเป็น production)');
  if (!pgDumpPath) missing.push('pg_dump (หาไม่เจอ — ตั้ง PG_DUMP_PATH หรือเพิ่มลง PATH · ไม่มีที่สำรอง = ไม่รันขั้นที่ถอยกลับไม่ได้)');
  return missing;
}

// ---------------------------------------------------------------------------------------------------------------------
// --baseline: ลายนิ้วมือ MR-8
// ---------------------------------------------------------------------------------------------------------------------

/** ตรวจว่าฐานรันไฟล์เดิมครบ 9 ไฟล์แล้ว — ทุกข้อต้องผ่าน · คืนผลรายข้อ (ไม่เขียนอะไร) */
async function fingerprintLegacy(client) {
  /** @type {{ n: number, ok: boolean, label: string, detail: string }[]} */
  const results = [];
  const add = (n, label, ok, detail) => results.push({ n, label, ok, detail });

  const tables = new Set(await listTables(client));
  const missingTables = BASELINE_TABLES.filter((t) => !tables.has(t));
  add(1, 'มีตารางครบ 19', missingTables.length === 0, missingTables.length ? `ขาด: ${missingTables.join(', ')}` : 'ครบ');

  const forbidden = ['players', 'word_pairs'].filter((t) => tables.has(t));
  add(2, 'ไม่มีตาราง players / word_pairs', forbidden.length === 0, forbidden.length ? `ยังมี: ${forbidden.join(', ')}` : 'ไม่มี');

  const seq = await client.query("SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relname = 'guest_name_seq' AND c.relkind = 'S'");
  add(3, 'มี sequence guest_name_seq', seq.rowCount === 1, seq.rowCount === 1 ? 'มี' : 'ไม่มี');

  const cols = await client.query("SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'users'");
  const userCols = new Set(cols.rows.map((r) => r.column_name));
  const col4 = userCols.has('public_name_set_at') && !userCols.has('google_picture');
  add(4, 'users มี public_name_set_at และไม่มี google_picture', col4,
    `public_name_set_at: ${userCols.has('public_name_set_at') ? 'มี' : 'ไม่มี'} · google_picture: ${userCols.has('google_picture') ? 'ยังมี' : 'ไม่มี'}`);

  const defs = await client.query(
    `SELECT c.conname, pg_get_constraintdef(c.oid) AS def FROM pg_constraint c
       JOIN pg_class t ON t.oid = c.conrelid JOIN pg_namespace n ON n.oid = t.relnamespace
      WHERE n.nspname = 'public' AND c.contype = 'c' AND c.conname IN ('users_avatar_kind_check', 'coin_transactions_reason_check')`
  );
  const defOf = (name) => defs.rows.find((r) => r.conname === name)?.def ?? null;
  const avatar = defOf('users_avatar_kind_check');
  add(5, "users_avatar_kind_check มี 'letter' และไม่มี 'google'", avatar !== null && avatar.includes("'letter'") && !avatar.includes("'google'"),
    avatar === null ? 'ไม่มี constraint' : avatar);
  const reason = defOf('coin_transactions_reason_check');
  add(6, "coin_transactions_reason_check มี 'match_entry'", reason !== null && reason.includes("'match_entry'"),
    reason === null ? 'ไม่มี constraint' : (reason.includes("'match_entry'") ? "มี 'match_entry'" : "ไม่มี 'match_entry'"));

  let rename = false;
  if (tables.has('item_catalog')) {
    rename = (await client.query("SELECT 1 FROM item_catalog WHERE code = 'rename_card'")).rowCount === 1;
  }
  add(7, 'item_catalog มีแถว rename_card', rename, rename ? 'มี' : 'ไม่มี');

  const fkRows = await client.query(
    `SELECT t.relname AS tbl, a.attname AS col
       FROM pg_constraint c
       JOIN pg_class t ON t.oid = c.conrelid
       JOIN pg_namespace tn ON tn.oid = t.relnamespace AND tn.nspname = 'public'
       JOIN pg_class r ON r.oid = c.confrelid AND r.relname = 'users'
       JOIN pg_namespace rn ON rn.oid = r.relnamespace AND rn.nspname = 'public'
       JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
       JOIN pg_attribute ra ON ra.attrelid = c.confrelid AND ra.attnum = c.confkey[1] AND ra.attname = 'id'
      WHERE c.contype = 'f' AND array_length(c.conkey, 1) = 1`
  );
  const haveFk = new Set(fkRows.rows.map((r) => `${r.tbl}.${r.col}`));
  const missingFks = BASELINE_USER_FKS.map(([t, c]) => `${t}.${c}`).filter((k) => !haveFk.has(k));
  add(8, 'มี FK ไป users(id) ครบ 9 คอลัมน์', missingFks.length === 0, missingFks.length ? `ขาด FK: ${missingFks.join(', ')}` : 'ครบ 9');

  return results;
}

// ---------------------------------------------------------------------------------------------------------------------
// พิมพ์รายงาน
// ---------------------------------------------------------------------------------------------------------------------

function printPlan(log, plan) {
  log.info(`สถานะฐาน: ${plan.state}`);
  if (plan.applied.length > 0) {
    log.info('บันทึกแล้ว:');
    for (const a of plan.applied) log.info(`  ${a.id}  [${a.method}]  ${new Date(a.applied_at).toISOString()}${a.backup_file ? `  backup=${a.backup_file}` : ''}`);
  }
  if (plan.state === 'legacy') {
    log.info('ฐานมีตารางแต่ไม่มี schema_migrations (สร้างก่อนมี runner) — ตรวจและบันทึกด้วย: npm run db:migrate -- --baseline --dry-run แล้วค่อย --baseline');
  } else if (plan.pending.length === 0) {
    log.info('ไม่มีไฟล์ค้าง');
  } else {
    log.info('ค้าง (จะรันตามลำดับนี้):');
    for (const m of plan.pending) log.info(`  ${m.id}${m.irreversible ? '  [ถอยกลับไม่ได้ — ต้องมี --allow-irreversible ' + m.id + ']' : ''}`);
  }
  for (const p of plan.problems) log.error(`ปัญหา: ${p.message}`);
}

function result(base) {
  return { exitCode: EXIT.OK, state: null, ran: [], baselined: false, problems: [], required: [], fingerprint: [], ...base };
}

// ---------------------------------------------------------------------------------------------------------------------
// runner
// ---------------------------------------------------------------------------------------------------------------------

/**
 * @typedef {object} MigrateOptions
 * @property {string} connectionString
 * @property {'run' | 'status' | 'baseline'} [mode]
 * @property {boolean} [dryRun]
 * @property {string[]} [allowIrreversible]
 * @property {boolean} [confirmProduction]
 * @property {string} [nodeEnv]
 * @property {string} [dir]
 * @property {string} [backupDir]
 * @property {string[]} [pgDumpCandidates]
 * @property {Function} [spawnPgDump]  ตัวแทน spawnSync — ใส่เฉพาะในเทสต์
 * @property {{ info: Function, warn: Function, error: Function }} [log]
 */

/**
 * ตัวรันหลัก — สถานะ exit code อยู่ที่ result.exitCode (ผู้เรียกเป็นคน exit process เอง)
 * mode: 'run' (ค่าตั้งต้น) · 'status' (อ่านอย่างเดียว) · 'baseline' (MR-8) · dryRun = ไม่เขียนอะไร (ใช้กับ run/baseline)
 * exit code ของ status/dryRun = ที่การรันจริงจะได้ก่อนเริ่มทำ (0 พร้อม/ไม่มีอะไรค้าง · 2 ปฏิเสธ · 3 ต้องมีธง)
 * @param {MigrateOptions} opts
 */
async function migrate(opts) {
  const o = {
    mode: 'run', dryRun: false, allowIrreversible: [], confirmProduction: false, nodeEnv: process.env.NODE_ENV,
    dir: MIGRATIONS_DIR, backupDir: DEFAULT_BACKUP_DIR, pgDumpCandidates: undefined, spawnPgDump: undefined, log: logger, ...opts,
  };
  const { log } = o;
  if (!o.connectionString) {
    log.error('ไม่มี DATABASE_URL — ตั้งค่าใน .env ก่อน');
    return result({ exitCode: EXIT.REFUSED, problems: [{ code: 'no_database_url', message: 'DATABASE_URL ว่าง' }] });
  }

  // อ่านเป้าหมายด้วยตัวอ่านเดียวกับไดรเวอร์ก่อนทำอย่างอื่น — อ่านไม่ได้ = ปฏิเสธ exit 2 (ไม่ต้องลองต่อ · ไม่ throw ทะลุออกไป)
  try {
    resolveTarget(o.connectionString);
  } catch (err) {
    log.error(`DATABASE_URL อ่านไม่ได้: ${err.message}`);
    return result({ exitCode: EXIT.REFUSED, problems: [{ code: 'bad_database_url', message: err.message }] });
  }

  const target = describeTarget(o.connectionString);
  const production = isProductionTarget({ nodeEnv: o.nodeEnv, databaseUrl: o.connectionString });
  const writes = (o.mode === 'run' || o.mode === 'baseline') && !o.dryRun;
  const startedAt = Date.now();

  /** @type {import('pg').Client | null} */
  let client = null;
  let locked = false;
  try {
    // สร้างใน try: connection string ที่ไดรเวอร์อ่านไม่ได้ต้องได้ exit 2 ไม่ใช่ throw ทะลุออกไป (review #39)
    client = newClient(o.connectionString);
    await client.connect();
    log.info(`ฐานเป้าหมาย: ${target}${production ? ' (production)' : ''}`);

    // ตัวที่สองรอตรงนี้ แล้วเห็นว่าไม่มีอะไรค้างเมื่อได้ lock (MR-5 ข้อ 1 · MR-AC-10) — ต้องจำแนกสถานะ *หลัง* ได้ lock เสมอ
    if (writes) {
      await client.query('SELECT pg_advisory_lock($1)', [MIGRATE_LOCK_KEY]);
      locked = true;
    }

    const plan = await inspect(client, o.dir);

    if (o.mode === 'status') {
      printPlan(log, plan);
      const exitCode = statusExit(plan);
      return result({ exitCode, state: plan.state, problems: plan.problems });
    }

    if (o.mode === 'baseline') return await runBaseline({ o, client, plan, log });

    return await runMigrations({ o, client, plan, log, production, startedAt });
  } catch (err) {
    log.error(`รัน migration ไม่สำเร็จ: ${err.message}`);
    return result({ exitCode: EXIT.SQL_FAILED, problems: [{ code: 'error', message: err.message }] });
  } finally {
    if (client && locked) await client.query('SELECT pg_advisory_unlock($1)', [MIGRATE_LOCK_KEY]).catch(() => {});
    if (client) await client.end().catch(() => {});
  }
}

function statusExit(plan) {
  if (plan.problems.length > 0) return EXIT.REFUSED;
  if (plan.state === 'legacy') return EXIT.REFUSED; // ไม่รันอะไรเอง — ต้องใช้ --baseline (MR-6)
  return EXIT.OK;
}

async function runMigrations({ o, client, plan, log, production, startedAt }) {
  printPlan(log, plan);

  if (plan.problems.length > 0) {
    log.error('ปฏิเสธทั้งชุด — ไม่รันอะไรเลย (แก้ปัญหาข้างบนก่อน)');
    return result({ exitCode: EXIT.REFUSED, state: plan.state, problems: plan.problems });
  }
  if (plan.state === 'legacy') {
    log.error('ฐานนี้มีตารางอยู่แล้วแต่ไม่มี schema_migrations — runner ไม่รันอะไรเอง · ถ้าฐานนี้รันไฟล์เดิมครบแล้วให้ใช้ --baseline (ดู --baseline --dry-run ก่อน)');
    return result({ exitCode: EXIT.REFUSED, state: plan.state, problems: [{ code: 'legacy_state', message: 'ฐาน legacy ต้องใช้ --baseline' }] });
  }

  // ตัดสินธงของขั้นที่ถอยกลับไม่ได้ตั้งแต่ตอนวางแผน — ขาดข้อใดของไฟล์ใด ไม่รันอะไรเลยทั้งชุด (MR-9)
  const needsDump = plan.state !== 'fresh' && plan.irreversiblePending.length > 0;
  const pgDumpPath = needsDump ? findPgDump(o.pgDumpCandidates ?? pgDumpCandidates(), o.spawnPgDump) : null;
  const strayFlags = o.allowIrreversible.filter((id) => !plan.irreversiblePending.some((m) => m.id === id));
  for (const id of strayFlags) log.warn(`--allow-irreversible ${id} ไม่ตรงกับไฟล์ค้างที่ติดป้ายถอยกลับไม่ได้ — ข้ามธงนี้`);
  const required = missingIrreversibleRequirements(plan, {
    allowIrreversible: o.allowIrreversible, confirmProduction: o.confirmProduction, production, pgDumpPath,
  });
  if (required.length > 0) {
    log.error('มีไฟล์ที่ถอยกลับไม่ได้ — ไม่รันอะไรเลยทั้งชุด ต้องมี:');
    for (const r of required) log.error(`  ${r}`);
    return result({ exitCode: EXIT.FLAG_REQUIRED, state: plan.state, required });
  }
  if (plan.state === 'fresh' && plan.irreversiblePending.length > 0) {
    log.info('เริ่มจากฐานว่าง: ไฟล์ที่ถอยกลับไม่ได้รันได้โดยไม่ต้องมีธงและไม่ dump (ไม่มีข้อมูลให้เสีย)');
  }

  if (o.dryRun) {
    log.info(plan.pending.length === 0 ? '[dry-run] ไม่มีอะไรจะรัน' : `[dry-run] จะรัน ${plan.pending.length} ไฟล์ตามลำดับข้างบน — ไม่ได้เขียนอะไรลงฐาน`);
    return result({ exitCode: EXIT.OK, state: plan.state });
  }

  if (plan.pending.length === 0) {
    log.info('ไม่มีไฟล์ค้าง — ไม่ได้ทำอะไร');
    return result({ exitCode: EXIT.OK, state: plan.state });
  }

  const ran = [];
  let tableExists = plan.state === 'tracked';
  for (const m of plan.pending) {
    let backupFile = null;
    if (m.irreversible && plan.state !== 'fresh') {
      // dump ต้องสำเร็จก่อนเริ่มทรานแซกชันของไฟล์นี้ — ล้ม = ไม่รันไฟล์นี้ (ไฟล์ก่อนหน้าที่ COMMIT แล้วคงอยู่)
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const file = path.join(o.backupDir, `${m.id}-${stamp}.sql`);
      try {
        dumpDatabase({ connectionString: o.connectionString, file, candidates: o.pgDumpCandidates, spawn: o.spawnPgDump });
      } catch (err) {
        log.error(`สำรองก่อนรัน ${m.id} ไม่สำเร็จ — ไม่รันไฟล์นี้: ${err.message}`);
        return result({ exitCode: EXIT.SQL_FAILED, state: plan.state, ran, problems: [{ code: 'backup_failed', message: err.message }] });
      }
      backupFile = path.relative(ROOT_DIR, file).startsWith('..') ? file : path.relative(ROOT_DIR, file).split(path.sep).join('/');
      log.info(`สำรองฐานก่อนรัน ${m.id} แล้ว: ${backupFile}`);
    }

    const t0 = Date.now();
    await client.query('BEGIN');
    try {
      if (!tableExists) await client.query(SCHEMA_MIGRATIONS_DDL);
      await client.query(m.sql);
      await client.query(
        'INSERT INTO schema_migrations (id, checksum, method, backup_file, duration_ms) VALUES ($1, $2, $3, $4, $5)',
        [m.id, m.checksum, 'run', backupFile, Date.now() - t0]
      );
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      log.error(`ไฟล์ ${m.file} ล้ม — ROLLBACK ไฟล์นี้แล้ว ไม่บันทึก และไม่รันไฟล์ถัดไป: ${err.message}`);
      return result({ exitCode: EXIT.SQL_FAILED, state: plan.state, ran, problems: [{ code: 'sql_failed', message: `${m.file}: ${err.message}` }] });
    }
    tableExists = true;
    ran.push(m.id);
    log.info(`รัน ${m.id} เรียบร้อย (${Date.now() - t0} ms)`);
  }

  log.info(`เสร็จ: รัน ${ran.length} ไฟล์ · ฐาน ${describeTarget(o.connectionString)} · ใช้เวลา ${Date.now() - startedAt} ms`);
  return result({ exitCode: EXIT.OK, state: plan.state, ran });
}

async function runBaseline({ o, client, plan, log }) {
  log.info(`สถานะฐาน: ${plan.state}`);
  if (plan.state !== 'legacy') {
    const why = plan.state === 'tracked'
      ? 'ฐานนี้มี schema_migrations แล้ว — --baseline ใช้ได้เฉพาะฐานที่สร้างก่อนมี runner (legacy)'
      : 'ฐานนี้ว่างเปล่า — ไม่ต้อง --baseline ใช้ npm run db:migrate ได้เลย';
    log.error(why);
    return result({ exitCode: EXIT.REFUSED, state: plan.state, problems: [{ code: 'not_legacy', message: why }] });
  }
  if (plan.problems.length > 0) {
    for (const p of plan.problems) log.error(`ปัญหา: ${p.message}`);
    log.error('ปฏิเสธทั้งชุด — ไม่เขียนอะไร');
    return result({ exitCode: EXIT.REFUSED, state: plan.state, problems: plan.problems });
  }
  const baseline = plan.files.find((f) => f.id === BASELINE_ID);
  if (!baseline) {
    const message = `ไม่พบไฟล์ ${BASELINE_ID}.sql ในโฟลเดอร์ migrations`;
    log.error(message);
    return result({ exitCode: EXIT.REFUSED, state: plan.state, problems: [{ code: 'no_baseline_file', message }] });
  }

  const fingerprint = await fingerprintLegacy(client);
  log.info('ลายนิ้วมือ (ต้องผ่านครบทุกข้อ):');
  for (const f of fingerprint) log.info(`  (${f.n}) ${f.ok ? 'ผ่าน' : 'ไม่ผ่าน'}  ${f.label} — ${f.detail}`);
  const failed = fingerprint.filter((f) => !f.ok);
  if (failed.length > 0) {
    const problems = failed.map((f) => ({ code: 'fingerprint', message: `ข้อ (${f.n}) ไม่ผ่าน: ${f.label} — ${f.detail}` }));
    log.error(`ไม่ผ่าน ${failed.length} ข้อ: ${failed.map((f) => `(${f.n})`).join(' ')} — ฐานอาจค้างกลางทาง ให้คนตัดสิน · ไม่ได้เขียนอะไรลงฐาน`);
    return result({ exitCode: EXIT.REFUSED, state: plan.state, problems, fingerprint });
  }

  if (o.dryRun) {
    log.info(`[dry-run] ผ่านครบ — การรันจริงจะสร้าง schema_migrations และบันทึก 1 แถว ('${BASELINE_ID}', ${baseline.checksum.slice(0, 12)}…, 'baseline') ไม่แตะตารางอื่น · ยังไม่ได้เขียนอะไร`);
    return result({ exitCode: EXIT.OK, state: plan.state, fingerprint });
  }

  await client.query('BEGIN');
  try {
    await client.query(SCHEMA_MIGRATIONS_DDL);
    await client.query(
      'INSERT INTO schema_migrations (id, checksum, method, duration_ms) VALUES ($1, $2, $3, $4)',
      [baseline.id, baseline.checksum, 'baseline', 0]
    );
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    log.error(`บันทึก baseline ไม่สำเร็จ (ROLLBACK แล้ว): ${err.message}`);
    return result({ exitCode: EXIT.SQL_FAILED, state: plan.state, fingerprint, problems: [{ code: 'sql_failed', message: err.message }] });
  }
  log.info(`บันทึก ${BASELINE_ID} (method=baseline) แล้ว — ไม่ได้แตะตารางอื่น · ไฟล์ 0002 ขึ้นไปรันด้วย npm run db:migrate ครั้งถัดไป`);
  return result({ exitCode: EXIT.OK, state: plan.state, baselined: true, fingerprint });
}

// ---------------------------------------------------------------------------------------------------------------------
// ด่านตอนบูต (MR-12) — อ่านอย่างเดียว ไม่รัน migration เด็ดขาด
// ---------------------------------------------------------------------------------------------------------------------

/**
 * เทียบฐานกับไฟล์ด้วยตรรกะเดียวกับ runner · ok = ฐานตรงกับไฟล์ครบ (ไม่มีไฟล์ค้าง ไม่มี checksum ไม่ตรง ไม่ใช่ฐานที่ยังไม่ migrate)
 * @param {{ connectionString: string, dir?: string }} opts
 * @returns {Promise<{ ok: boolean, state: string, pending: string[], problems: string[] }>}
 */
async function getStatus({ connectionString, dir = MIGRATIONS_DIR }) {
  const client = new Client({ connectionString, connectionTimeoutMillis: 5000 });
  client.on('error', () => {});
  await client.connect();
  try {
    const plan = await inspect(client, dir);
    const problems = plan.problems.map((p) => p.message);
    if (plan.state === 'fresh') problems.unshift('ฐานว่างเปล่า — ยังไม่ได้รัน npm run db:migrate');
    if (plan.state === 'legacy') problems.unshift('ไม่มีตาราง schema_migrations (ฐานที่สร้างก่อนมี runner) — รัน npm run db:migrate -- --baseline --dry-run ตรวจก่อน');
    if (plan.state === 'tracked' && plan.pending.length > 0) {
      problems.push(`มีไฟล์ migration ค้าง ${plan.pending.length} ไฟล์: ${plan.pending.map((m) => m.id).join(', ')} — รัน npm run db:migrate ก่อนเริ่ม server`);
    }
    return { ok: problems.length === 0, state: plan.state, pending: plan.pending.map((m) => m.id), problems };
  } finally {
    await client.end().catch(() => {});
  }
}

module.exports = {
  migrate,
  getStatus,
  isProductionTarget,
  describeTarget,
  hostOf,
  loadMigrations,
  buildPlan,
  checksumOf,
  normalizeSql,
  normalizeForScan,
  findDestructive,
  findTransactionControl,
  hasIrreversibleLabel,
  MIGRATIONS_DIR,
  MIGRATE_LOCK_KEY,
  BASELINE_ID,
  EXIT,
};

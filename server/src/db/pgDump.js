const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { resolveTarget } = require('./connectionTarget');

// ตัวเรียก pg_dump ของทั้งระบบ — มีที่เดียวโดยเจตนา (design.md §4.2 MR-11)
// ทุกที่ที่ต้องสำรองข้อมูลก่อนทำอะไรที่ถอยกลับไม่ได้ต้องมาเรียกผ่านไฟล์นี้ ห้ามมีตัวเรียกตัวที่สอง
//
// ลำดับหา (เดิมมาจาก season-reset.js ที่ถูกถอดแล้ว): PG_DUMP_PATH → pg_dump ใน PATH → path ที่ติดตั้งบน Windows
const WINDOWS_DEFAULT = 'C:\\Program Files\\PostgreSQL\\17\\bin\\pg_dump.exe';

// เพดานเวลาของ pg_dump หนึ่งครั้ง (security.md #26): ค้างเกินนี้ = ฆ่า process แล้วถือว่าสำรองล้ม (ไม่รันไฟล์ที่ถอยกลับไม่ได้)
// pg_dump ค้าง = runner ถือ advisory lock ค้างตลอด · 10 นาทีเผื่อฐานขนาดหลาย GB ผ่านเครือข่าย — ฐานของโปรเจกต์นี้ dump เสร็จในไม่กี่วินาที
// ฐานที่ใหญ่กว่านี้ต้องปรับค่านี้ด้วยคน (ตั้งใจไม่ผูก env: ค่าที่ซ่อนอยู่ใน env ทำให้ด่านสำรองถูกปิดเงียบ ๆ ได้)
const DUMP_TIMEOUT_MS = 10 * 60 * 1000;

// เพดานเวลาของ `pg_dump --version` (security.md #31): probe ที่ค้าง = runner ค้างก่อนถึงด่านสำรองด้วยซ้ำ · ปกติเสร็จในมิลลิวินาที
const PROBE_TIMEOUT_MS = 30 * 1000;

// หัวไฟล์ของ pg_dump แบบ plain (security.md #31): ไฟล์สำรองต้องขึ้นต้นด้วยบรรทัดนี้ (อยู่ภายใน 4 KB แรก) — ไฟล์ขยะ 1 ไบต์ผ่านเงื่อนไข "ไม่ว่าง" แต่ไม่ผ่านข้อนี้
// ตรวจกับ pg_dump 17.4 จริง: ไฟล์ขึ้นต้น `--` `-- PostgreSQL database dump` `--` (รุ่นย่อยใหม่เติม \restrict หลังหัวนี้ ไม่ใช่ก่อน)
const DUMP_HEADER_RE = /^-- PostgreSQL database dump\r?$/m;
const DUMP_HEADER_SCAN_BYTES = 4096;

// ตัวแปรของ libpq ที่ pg_dump อ่านแต่ไดรเวอร์ `pg` ไม่อ่าน และเปลี่ยน *เป้าหมาย* การต่อได้ (security.md #30)
// ถ้าปล่อยผ่านจาก environment ของ runner: PGSERVICE/PGHOSTADDR ชนะ PGHOST ที่ connectionEnv ตั้งให้ → dump ฐานคนละตัวกับที่ migrate
//  - PGSERVICE · PGSERVICEFILE · PGSYSCONFDIR  ชื่อ service ใน pg_service.conf (host/port/dbname/user ในไฟล์นั้น) และที่อยู่ของไฟล์
//  - PGHOSTADDR                                 IP ที่ต่อจริง ชนะ host
//  - PGTARGETSESSIONATTRS · PGLOADBALANCEHOSTS  เลือก host ในรายการหลาย host (ไม่ใช่เป้าหมายเดียวที่ resolveTarget ระบุ)
// ที่ปล่อยไว้โดยเจตนา: PGHOST/PGPORT/PGUSER/PGPASSWORD/PGDATABASE/PGSSLMODE/PGPASSFILE/PGOPTIONS ไดรเวอร์ `pg` อ่านเหมือนกัน (ตรงกันอยู่แล้ว)
const IGNORED_BY_DRIVER_ENV = [
  'PGSERVICE', 'PGSERVICEFILE', 'PGSYSCONFDIR', 'PGHOSTADDR', 'PGTARGETSESSIONATTRS', 'PGLOADBALANCEHOSTS',
];

/**
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {string[]}
 */
function pgDumpCandidates(env = process.env) {
  return [env.PG_DUMP_PATH, 'pg_dump', WINDOWS_DEFAULT].filter((c) => typeof c === 'string' && c !== '');
}

/**
 * แปลง connection string เป็นตัวแปร PG* ของ libpq — ไม่ส่ง URL (ซึ่งมีรหัสผ่าน) ผ่าน argv
 * เพราะ argv ของ process ใครบนเครื่องก็อ่านได้
 * อ่านด้วยตัวเดียวกับไดรเวอร์ (`resolveTarget` = pg-connection-string) เพื่อให้ pg_dump สำรอง *ฐานเดียวกับที่ไดรเวอร์ต่อ*
 * รวมถึง `?host=` / `?port=` ที่เหนือกว่า authority ของ URL (security.md #25) · host/port ที่ไม่ได้ระบุเลยไม่ถูกตั้ง
 * (pg_dump ใช้ PGHOST/PGPORT ของ environment เดียวกับที่ไดรเวอร์ใช้)
 * @param {string} connectionString
 * @returns {Record<string, string>}
 */
function connectionEnv(connectionString) {
  const t = resolveTarget(connectionString);
  /** @type {Record<string, string>} */
  const out = {};
  if (t.host) out.PGHOST = t.host;
  if (t.port) out.PGPORT = t.port;
  if (t.user) out.PGUSER = t.user;
  if (t.password) out.PGPASSWORD = t.password;
  if (t.database) out.PGDATABASE = t.database;
  if (t.sslmode) out.PGSSLMODE = t.sslmode;
  return out;
}

/**
 * environment ที่ส่งให้ pg_dump: ของ process ตัดตัวแปร libpq ที่ไดรเวอร์ไม่อ่านออก (IGNORED_BY_DRIVER_ENV) แล้วทับด้วยค่าจาก connection string
 * → pg_dump ต่อไปยังเป้าหมายเดียวกับที่ resolveTarget() ระบุทุกประการ · เทียบชื่อแบบไม่สนตัวพิมพ์ (Windows ไม่สนตัวพิมพ์ของชื่อตัวแปร)
 * @param {string} connectionString
 * @param {NodeJS.ProcessEnv} [baseEnv]
 * @returns {Record<string, string | undefined>}
 */
function dumpEnv(connectionString, baseEnv = process.env) {
  const drop = new Set(IGNORED_BY_DRIVER_ENV);
  /** @type {Record<string, string | undefined>} */
  const out = {};
  for (const [k, v] of Object.entries(baseEnv)) {
    if (!drop.has(k.toUpperCase())) out[k] = v;
  }
  return { ...out, ...connectionEnv(connectionString) };
}

/**
 * ใช้ตัวแรกในรายการที่รันได้จริง (`--version` สำเร็จ) — ไม่เจอเลยคืน null
 * @param {string[]} [candidates]
 * @param {typeof spawnSync} [spawn]  ใส่ตัวแทนได้เฉพาะในเทสต์ (บน Windows สร้าง pg_dump ปลอมที่รันได้จริงไม่ได้)
 * @returns {string | null}
 */
function findPgDump(candidates = pgDumpCandidates(), spawn = spawnSync) {
  for (const bin of candidates) {
    const probe = spawn(bin, ['--version'], { stdio: 'ignore', timeout: PROBE_TIMEOUT_MS, killSignal: 'SIGKILL' });
    if (probe.status === 0) return bin;
  }
  return null;
}

/**
 * ไฟล์ขึ้นต้นด้วยหัวของ pg_dump แบบ plain ไหม — อ่านเฉพาะ 4 KB แรก
 * @param {string} file
 * @returns {boolean}
 */
function hasDumpHeader(file) {
  let fd;
  try {
    fd = fs.openSync(file, 'r');
    const buf = Buffer.alloc(DUMP_HEADER_SCAN_BYTES);
    const n = fs.readSync(fd, buf, 0, buf.length, 0);
    return DUMP_HEADER_RE.test(buf.subarray(0, n).toString('utf8'));
  } catch {
    return false;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

/**
 * pg_dump ทั้งฐาน (schema + ข้อมูล) ลงไฟล์ — โยน Error ถ้าล้ม/หมดเวลา/หา pg_dump ไม่เจอ/ได้ไฟล์ที่ไม่มี/ว่าง/ไม่ใช่ dump
 * (ผู้เรียกต้องไม่ทำขั้นต่อไป) · exit 0 อย่างเดียวไม่พอ (security.md #26 #31): ต้องมีไฟล์ ขนาด > 0 และขึ้นต้นด้วยหัวของ pg_dump
 * ไฟล์ที่ไม่สมบูรณ์จะถูกลบทิ้ง เพื่อไม่ให้ใครเข้าใจผิดว่าเป็นที่สำรองที่ใช้ได้
 * @param {{ connectionString: string, file: string, candidates?: string[], timeoutMs?: number, spawn?: typeof spawnSync }} opts
 * @returns {string} path ของไฟล์ที่เขียน
 */
function dumpDatabase({ connectionString, file, candidates, timeoutMs = DUMP_TIMEOUT_MS, spawn = spawnSync }) {
  const bin = findPgDump(candidates ?? pgDumpCandidates(), spawn);
  if (!bin) throw new Error('หา pg_dump ไม่เจอ — ตั้ง PG_DUMP_PATH ให้ชี้ไปที่ pg_dump (หรือเพิ่มลง PATH) ก่อน');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const run = spawn(bin, ['--no-owner', '--no-privileges', '--file', file], {
    stdio: ['ignore', 'ignore', 'pipe'],
    env: dumpEnv(connectionString),
    timeout: timeoutMs,
    killSignal: 'SIGKILL',
  });
  const fail = (reason) => {
    fs.rmSync(file, { force: true });
    throw new Error(`pg_dump ล้มเหลว (${bin}): ${reason}`);
  };
  if (run.error && /** @type {NodeJS.ErrnoException} */ (run.error).code === 'ETIMEDOUT') {
    fail(`หมดเวลา ${Math.round(timeoutMs / 1000)} วินาที (ถูกฆ่าแล้ว)`);
  }
  if (run.status !== 0) fail(String(run.stderr || run.error?.message || `exit ${run.status}`).trim());
  let size;
  try { size = fs.statSync(file).size; } catch { size = 0; } // ไม่มีไฟล์ = 0
  if (size === 0) fail('exit 0 แต่ไม่มีไฟล์สำรอง หรือไฟล์ว่าง — ไม่ถือว่าสำรองสำเร็จ');
  if (!hasDumpHeader(file)) fail('ไฟล์สำรองไม่ขึ้นต้นด้วยหัวของ pg_dump (-- PostgreSQL database dump) — ไม่ใช่ไฟล์สำรองที่ใช้ได้');
  return file;
}

module.exports = {
  pgDumpCandidates, findPgDump, dumpDatabase, connectionEnv, dumpEnv, hasDumpHeader, WINDOWS_DEFAULT, DUMP_TIMEOUT_MS, PROBE_TIMEOUT_MS,
  IGNORED_BY_DRIVER_ENV,
};

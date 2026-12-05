const { parse } = require('pg-connection-string');

// อ่านเป้าหมายของ DATABASE_URL ด้วยตัวอ่านเดียวกับที่ node-postgres ใช้ต่อฐานจริง (pg-connection-string · มากับ pg)
// — security.md #25 / review #39: ก่อนหน้านี้ migrate.js (ตัดสิน production + log) และ pgDump.js (ตัวแปร PG* ของ pg_dump)
// อ่านเฉพาะ authority ของ URL ทำให้ `?host=` / `?port=` / `?user=` / `?password=` / `?dbname`… ที่ไดรเวอร์ใช้เหนือกว่า authority
// ถูกมองข้าม: ตัดสินว่า "ไม่ใช่ production" และสำรองคนละฐานกับที่กำลัง migrate · ทุกจุดต้องเรียกผ่านไฟล์นี้ ห้ามอ่าน URL เอง

/**
 * @typedef {object} ConnectionTarget
 * @property {string} host       ไม่มีวงเล็บของ IPv6 · ว่าง = ไม่ระบุ (ไดรเวอร์ใช้ PGHOST หรือ localhost)
 * @property {string} port       ว่าง = ไม่ระบุ
 * @property {string} user
 * @property {string} password
 * @property {string} database
 * @property {string} sslmode
 * @property {string} effectiveHost  host ที่ไดรเวอร์ต่อจริง = host ใน URL (authority `%2F…` หรือ `?host=`) ถ้ามี ไม่งั้น `PGHOST` ของ env · ไม่มีทั้งคู่ = ว่าง
 * @property {boolean} isSocket  effectiveHost เป็น path ของ unix socket (ขึ้นต้นด้วย /)
 * @property {boolean} isLocalSocket  isSocket และเป็นโฟลเดอร์มาตรฐานของเครื่องตัวเอง (isLocalSocketDir)
 */

// MR-10 (UQ-19 "เฉพาะโฟลเดอร์มาตรฐาน"): unix socket นับเป็นเครื่องตัวเองเฉพาะ 3 path นี้ — path อื่น (เช่น /cloudsql/…) = production
const LOCAL_SOCKET_DIRS = new Set(['/var/run/postgresql', '/run/postgresql', '/tmp']);

/**
 * เทียบ **ทั้ง path** หลังตัด `/` ท้าย (ไม่ใช่ขึ้นต้นด้วย → `/tmp2` · `/tmp/x` · `/var/run/postgresql-x` ไม่ผ่าน)
 * ไม่ทำ path normalization โดยเจตนา: `/tmp/../x` · `//tmp` ไม่ตรง = production (ผิดไปทางเข้มเสมอ)
 * @param {string} p
 */
function isLocalSocketDir(p) {
  return typeof p === 'string' && LOCAL_SOCKET_DIRS.has(p.replace(/\/+$/, ''));
}

/**
 * @param {string} connectionString
 * @param {Record<string, string | undefined>} [env]  ใช้อ่าน PGHOST เมื่อ URL ไม่ระบุ host (ค่าตั้งต้น process.env)
 * @returns {ConnectionTarget}  โยน Error ถ้าอ่านไม่ได้ (ไม่ใช่ postgres:// URL · port ไม่ใช่ตัวเลข) — ข้อความไม่มี URL/รหัสผ่าน
 */
function resolveTarget(connectionString, env = process.env) {
  if (typeof connectionString !== 'string' || !/^postgres(ql)?:\/\//i.test(connectionString)) {
    throw new Error('DATABASE_URL ต้องขึ้นต้นด้วย postgres:// หรือ postgresql://');
  }
  /** @type {Record<string, any>} */
  let config;
  try {
    config = parse(connectionString);
  } catch {
    throw new Error('อ่าน DATABASE_URL ไม่ได้'); // ไม่ส่งต่อข้อความเดิม — กันหลุดส่วนของ URL
  }
  const port = String(config.port ?? '');
  if (port !== '' && !/^[0-9]+$/.test(port)) throw new Error('port ใน DATABASE_URL ไม่ใช่ตัวเลข');
  const host = String(config.host ?? '').replace(/^\[|\]$/g, '');
  const effectiveHost = host || String(env.PGHOST ?? '').trim().replace(/^\[|\]$/g, '');
  const isSocket = effectiveHost.startsWith('/');
  return {
    host,
    port,
    user: String(config.user ?? ''),
    password: String(config.password ?? ''),
    database: String(config.database ?? ''),
    sslmode: String(config.sslmode ?? ''),
    effectiveHost,
    isSocket,
    isLocalSocket: isSocket && isLocalSocketDir(effectiveHost),
  };
}

module.exports = { resolveTarget, isLocalSocketDir, LOCAL_SOCKET_DIRS };

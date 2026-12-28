// ฐานชั่วคราว fbs_migtest_* ของชุดทดสอบ F-18 — สร้าง → migrate ครบทุกไฟล์ → ชี้ pool มาที่นี่ → ลบทิ้งตอนจบ · ไม่แตะฐาน dev
// role ต้องมี CREATEDB (ตั้ง MIGTEST_ADMIN_URL) · ต้องเรียกก่อน require server/src/db/pool
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Client } = require('pg');

const ROOT = path.join(__dirname, '..', '..');
const { env } = require(ROOT + '/server/src/config/env');
const { migrate, isProductionTarget } = require(ROOT + '/server/src/db/migrate');

async function createTempDb(tag) {
  const admin = new URL(process.env.MIGTEST_ADMIN_URL || env.databaseUrl);
  admin.pathname = '/postgres';
  if (isProductionTarget({ nodeEnv: 'development', databaseUrl: admin.toString() })) {
    throw new Error('MIGTEST_ADMIN_URL / DATABASE_URL ต้องชี้เครื่องตัวเองเท่านั้น');
  }
  const name = `fbs_migtest_${crypto.randomBytes(4).toString('hex')}_${tag}`;
  const adminQuery = async (sql) => {
    const client = new Client({ connectionString: admin.toString() });
    await client.connect();
    try { return await client.query(sql); } finally { await client.end(); }
  };
  await adminQuery(`CREATE DATABASE ${name}`);
  const url = new URL(admin.toString());
  url.pathname = '/' + name;
  const backupDir = fs.mkdtempSync(path.join(os.tmpdir(), `fbs-${tag}-`));
  const drop = async () => {
    await adminQuery(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
    fs.rmSync(backupDir, { recursive: true, force: true });
  };
  const quiet = { info() {}, warn() {}, error() {} };
  const migrated = await migrate({ connectionString: url.toString(), nodeEnv: 'development', log: quiet, backupDir });
  if (migrated.exitCode !== 0) {
    await drop();
    throw new Error(`migrate ฐานชั่วคราวไม่ผ่าน: ${JSON.stringify(migrated.problems)}`);
  }
  env.databaseUrl = url.toString();
  return { name, drop };
}

module.exports = { createTempDb };

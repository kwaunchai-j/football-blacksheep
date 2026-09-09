const fs = require('fs');
const path = require('path');
const { query, closePool } = require('../src/db/pool');
const logger = require('../src/shared/logger');

const MIGRATIONS_DIR = path.join(__dirname, '..', 'src', 'db', 'migrations');

// เรียงตามลำดับการรัน: schema.sql รีเซ็ตตารางเกม (ข้อมูลเดิมหาย)
// ส่วน monetization.sql กับ profile-frames.sql เป็น IF NOT EXISTS/IF EXISTS ล้วน จึงรันซ้ำได้
// โดยข้อมูลสมาชิก/เหรียญ/สถิติฤดูกาล/กรอบไม่หาย
// profile-frames.sql ต้องอยู่หลัง monetization.sql เพราะอ้างถึงตาราง users กับ coin_transactions
const MIGRATIONS = ['schema.sql', 'monetization.sql', 'profile-frames.sql'];

async function main() {
  for (const file of MIGRATIONS) {
    await query(fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8'));
    logger.info(`รัน migration ${file} เรียบร้อย`);
  }
  logger.info('Database schema initialized. Run "npm run db:seed" to load the starter word bank.');
}

main()
  .catch((err) => {
    logger.error('Failed to initialize database:', err.message);
    process.exitCode = 1;
  })
  .finally(closePool);

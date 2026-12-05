const fs = require('fs');
const path = require('path');
const { query, closePool } = require('../src/db/pool');
const entityRepository = require('../src/db/repositories/entityRepository');
const logger = require('../src/shared/logger');

// ใส่คลังคำเริ่มต้นให้เล่นได้ทันที — ข้ามให้ถ้ามีข้อมูลอยู่แล้ว จะได้รันซ้ำได้อย่างปลอดภัย
const SEEDS_DIR = path.join(__dirname, '..', 'src', 'db', 'seeds');

async function main() {
  const existing = await entityRepository.countAll();
  if (existing > 0) {
    logger.info(`ตาราง entities มีข้อมูลอยู่แล้ว (${existing} รายการ) ข้ามการ seed`);
  } else {
    await query(fs.readFileSync(path.join(SEEDS_DIR, 'seed.sql'), 'utf8'));
    logger.info('Seeded initial entities and pairs.');
  }
  // หมวดของเกมทายนักเตะบนหัวรันซ้ำได้เสมอ (ON CONFLICT / NOT EXISTS) — แยกจากเงื่อนไขข้างบนเพื่อให้ฐานที่มี entities
  // อยู่แล้วได้หมวดตั้งต้นด้วย โดยไม่ทับสิ่งที่แอดมินแก้ไปแล้ว
  await query(fs.readFileSync(path.join(SEEDS_DIR, 'headsup-seed.sql'), 'utf8'));
  logger.info('Seeded heads-up categories.');
}

main()
  .catch((err) => {
    logger.error('Failed to seed database:', err.message);
    process.exitCode = 1;
  })
  .finally(closePool);

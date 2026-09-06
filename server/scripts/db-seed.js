const fs = require('fs');
const path = require('path');
const { query, closePool } = require('../src/db/pool');
const entityRepository = require('../src/db/repositories/entityRepository');
const logger = require('../src/shared/logger');

// ใส่คลังคำเริ่มต้นให้เล่นได้ทันที — ข้ามให้ถ้ามีข้อมูลอยู่แล้ว จะได้รันซ้ำได้อย่างปลอดภัย
async function main() {
  const existing = await entityRepository.countAll();
  if (existing > 0) {
    logger.info(`ตาราง entities มีข้อมูลอยู่แล้ว (${existing} รายการ) ข้ามการ seed`);
    return;
  }
  const sql = fs.readFileSync(path.join(__dirname, '..', 'src', 'db', 'seeds', 'seed.sql'), 'utf8');
  await query(sql);
  logger.info('Seeded initial entities and pairs.');
}

main()
  .catch((err) => {
    logger.error('Failed to seed database:', err.message);
    process.exitCode = 1;
  })
  .finally(closePool);

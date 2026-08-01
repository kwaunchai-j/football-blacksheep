require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

async function main() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const { rows } = await pool.query('SELECT COUNT(*)::int AS count FROM entities');
    if (rows[0].count > 0) {
      console.log(`ตาราง entities มีข้อมูลอยู่แล้ว (${rows[0].count} รายการ) ข้ามการ seed`);
      return;
    }
    const sql = fs.readFileSync(path.join(__dirname, 'seed.sql'), 'utf8');
    await pool.query(sql);
    console.log('Seeded initial entities and pairs.');
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error('Failed to seed database:', err.message);
  process.exit(1);
});

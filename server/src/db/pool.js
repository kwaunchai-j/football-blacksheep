const { Pool } = require('pg');
const { env } = require('../config/env');
const logger = require('../shared/logger');

// connection pool เดียวของทั้งแอป — repository ทุกตัวใช้ตัวนี้ร่วมกัน
const pool = new Pool({ connectionString: env.databaseUrl });

pool.on('error', (err) => {
  logger.error('Postgres pool error:', err.message);
});

function query(text, params) {
  return pool.query(text, params);
}

// รันหลายคำสั่งใน transaction เดียว — จำเป็นสำหรับทุกอย่างที่แตะยอดเหรียญ
// เพราะ "หักเหรียญ" กับ "บันทึกลงสมุดบัญชี" ต้องสำเร็จหรือล้มเหลวไปด้วยกันเสมอ
async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

async function closePool() {
  await pool.end();
}

module.exports = { pool, query, withTransaction, closePool };

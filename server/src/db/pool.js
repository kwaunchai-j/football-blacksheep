const { Pool } = require('pg');
const { env } = require('../config/env');
const logger = require('../shared/logger');

// connection pool เดียวของทั้งแอป — repository ทุกตัวใช้ตัวนี้ร่วมกัน
const pool = new Pool({ connectionString: env.databaseUrl });

pool.on('error', (err) => {
  logger.error('Postgres pool error:', err.message);
});

// JSDoc นี้ไม่ใช่การประดับ: pg มี overload สองแบบ (row เป็น object กับ row เป็น array) และ tsc
// เลือกแบบ array ให้เสมอเมื่อเรียกจาก JS ล้วน ทำให้ rows[0].column กลายเป็น error ทุกที่ที่ใช้
/**
 * @param {string} text
 * @param {any[]} [params]
 * @returns {Promise<import('pg').QueryResult<any>>}
 */
function query(text, params) {
  return pool.query(text, params);
}

// รันหลายคำสั่งใน transaction เดียว — จำเป็นสำหรับทุกอย่างที่แตะยอดเหรียญ
// เพราะ "หักเหรียญ" กับ "บันทึกลงสมุดบัญชี" ต้องสำเร็จหรือล้มเหลวไปด้วยกันเสมอ
/**
 * @template T
 * @param {(client: { query: (text: string, params?: any[]) => Promise<import('pg').QueryResult<any>> }) => Promise<T>} fn
 * @returns {Promise<T>}
 */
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

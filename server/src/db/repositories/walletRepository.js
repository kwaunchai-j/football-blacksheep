const { query, withTransaction } = require('../pool');
const { InsufficientCoinsError, NotFoundError } = require('../../shared/errors');

// ===================================================================================
// ทุกการเปลี่ยนแปลงยอดเหรียญต้องผ่านไฟล์นี้เท่านั้น ห้ามมีที่ไหน UPDATE users.coin_balance เอง
//
// กฎ 3 ข้อที่ไฟล์นี้รับประกัน:
//   1. atomic  — ยอดคงเหลือกับสมุดบัญชี (coin_transactions) เปลี่ยนพร้อมกันเสมอ
//   2. ไม่ติดลบ — ล็อกแถว users ก่อนคำนวณ (กันสองคำขอพร้อมกันอ่านยอดเดียวกันแล้วหักซ้อน)
//   3. idempotent — เหตุการณ์เดิม (reason + reference เดิม) ให้เหรียญได้ครั้งเดียว
//      สำคัญมากกับ webhook ของ payment gateway ที่ยิงซ้ำเป็นเรื่องปกติ
// ===================================================================================

// ล็อกแถวผู้ใช้ก่อนเสมอ แล้วค่อยเช็คซ้ำ/คำนวณ — ลำดับนี้ทำให้สองคำขอที่ชนกันเข้าคิวกันจริง
async function applyDelta(client, { userId, amount, reason, reference }) {
  const locked = await client.query('SELECT coin_balance FROM users WHERE id = $1 FOR UPDATE', [userId]);
  if (locked.rows.length === 0) throw new NotFoundError('ไม่พบบัญชีผู้ใช้');

  if (reference) {
    const existing = await client.query(
      'SELECT balance_after FROM coin_transactions WHERE reason = $1 AND reference = $2',
      [reason, reference]
    );
    if (existing.rows.length > 0) {
      return { balance: existing.rows[0].balance_after, applied: false };
    }
  }

  const balance = locked.rows[0].coin_balance;
  const balanceAfter = balance + amount;
  if (balanceAfter < 0) {
    throw new InsufficientCoinsError('เหรียญไม่พอ', { required: -amount, balance });
  }

  await client.query('UPDATE users SET coin_balance = $2, updated_at = now() WHERE id = $1', [userId, balanceAfter]);
  await client.query(
    `INSERT INTO coin_transactions (user_id, amount, balance_after, reason, reference)
     VALUES ($1, $2, $3, $4, $5)`,
    [userId, amount, balanceAfter, reason, reference || null]
  );

  return { balance: balanceAfter, applied: true };
}

// เพิ่มเหรียญ (เติมเงินสำเร็จ / ดูโฆษณาจบ / โบนัสสมัครสมาชิก)
// reference ควรใส่เสมอถ้ามีต้นทางที่ระบุตัวได้ เพื่อกันเติมซ้ำ
function credit(userId, amount, reason, reference) {
  if (!Number.isInteger(amount) || amount <= 0) throw new Error('credit: amount ต้องเป็นจำนวนเต็มบวก');
  return withTransaction((client) => applyDelta(client, { userId, amount, reason, reference }));
}

// หักเหรียญ (สร้างห้อง) — โยน InsufficientCoinsError ถ้าเหรียญไม่พอ
function debit(userId, amount, reason, reference) {
  if (!Number.isInteger(amount) || amount <= 0) throw new Error('debit: amount ต้องเป็นจำนวนเต็มบวก');
  return withTransaction((client) => applyDelta(client, { userId, amount: -amount, reason, reference }));
}

async function getBalance(userId) {
  const { rows } = await query('SELECT coin_balance FROM users WHERE id = $1', [userId]);
  if (rows.length === 0) throw new NotFoundError('ไม่พบบัญชีผู้ใช้');
  return rows[0].coin_balance;
}

async function listTransactions(userId, limit = 50) {
  const { rows } = await query(
    `SELECT id, amount, balance_after, reason, reference, created_at
     FROM coin_transactions
     WHERE user_id = $1
     ORDER BY created_at DESC, id DESC
     LIMIT $2`,
    [userId, Math.min(Math.max(Number(limit) || 50, 1), 200)]
  );
  return rows;
}

module.exports = { credit, debit, getBalance, listTransactions, applyDelta };

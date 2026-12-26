const { query, withTransaction } = require('../pool');
const { InsufficientCoinsError, NotFoundError, FeatureDisabledError } = require('../../shared/errors');
const { features } = require('../../config/features');
const { FREE_COIN_REASONS } = require('../../shared/coinReasons');
const { clampLimit } = require('../../shared/clampLimit');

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
  // ด่านสุดท้ายของโหมดปล่อย (design.md RM-4 ค): economy ปิด = ปฏิเสธทุกการเขียน ทุก reason รวม admin_adjust
  if (!features.economy) throw new FeatureDisabledError();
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

// เหรียญฟรีที่ได้ไปแล้ว "วันนี้" ตามวันปฏิทินไทย — นับจากสมุดบัญชี ไม่ใช่ตัวนับแยก (design.md §3.9)
// ตัวนับแยกคือแหล่งความจริงที่สองซึ่งจะไม่ตรงกันวันหนึ่ง · รับ client ของทรานแซกชันได้เพื่อให้นับ+ให้เหรียญอยู่ในก้อนเดียวกัน
// วันปฏิทิน Asia/Bangkok ไม่ใช่ 24 ชม. หมุน (CF-5) — โควตาโฆษณาเดิมยังเป็นแบบหมุน ต้องแก้ตอนเปิด rewarded กลับ (R-11)
async function earnedFreeToday(userId, client = { query }) {
  const { rows } = await client.query(
    `SELECT COALESCE(sum(amount), 0)::int AS earned_today
       FROM coin_transactions
      WHERE user_id = $1
        AND amount > 0
        AND reason = ANY($2::text[])
        AND created_at >= (now() AT TIME ZONE 'Asia/Bangkok')::date AT TIME ZONE 'Asia/Bangkok'`,
    [userId, FREE_COIN_REASONS]
  );
  return rows[0].earned_today;
}

// ประวัติเหรียญของเจ้าตัว แบ่งหน้าด้วย cursor บน (created_at, id) ไม่ใช่ OFFSET (CH-4)
// index coin_transactions_user_created_idx รองรับ · cursor = แถวสุดท้ายของหน้าก่อน
// cursor เก็บเวลาเป็นข้อความระดับไมโครวินาทีที่ฐานให้ (cursor_at) ไม่ใช่ created_at ที่ driver แปลงเป็น Date —
// Date เก็บแค่มิลลิวินาที ปัดเศษทิ้งแล้วแถวที่อยู่ในมิลลิวินาทีเดียวกับแถวสุดท้ายของหน้าจะตกหล่นไปเงียบ ๆ
// ไม่คืน reference — มีรูปแบบ user:<id>:frame:<code> / ticket:<token> ที่เปิดเผยโครงภายใน (CH-2) ผู้เรียกต้องไม่ส่งออกไปเอง
async function listHistory(userId, { limit = 20, cursor = null } = {}) {
  const size = clampLimit(limit, { def: 20, max: 100 }); // จำนวนเต็มเสมอ — `1.5` / `limit[toString]=1` ไม่ทำให้ 500 (review.md #109)
  const params = [userId, size + 1];
  let where = 'user_id = $1';
  if (cursor) {
    params.push(cursor.createdAt, cursor.id);
    where += ' AND (created_at, id) < ($3::timestamptz, $4::bigint)';
  }
  const { rows } = await query(
    `SELECT id, amount, balance_after, reason, created_at,
            to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_at
       FROM coin_transactions
      WHERE ${where}
      ORDER BY created_at DESC, id DESC
      LIMIT $2`,
    params
  );
  const items = rows.slice(0, size);
  const last = items[items.length - 1];
  return {
    items,
    nextCursor: rows.length > size && last ? { createdAt: last.cursor_at, id: String(last.id) } : null,
  };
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
    [userId, clampLimit(limit, { def: 50, max: 200 })]
  );
  return rows;
}

module.exports = { credit, debit, getBalance, listTransactions, listHistory, earnedFreeToday, applyDelta };

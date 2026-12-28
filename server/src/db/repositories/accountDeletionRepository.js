const { query } = require('../pool');

// SQL ของการลบบัญชีและคำขอลบทางเว็บ (design.md §2.19 · §3.21 DL-* · WD-*) — กติกาอยู่ที่ account/accountDeletion.js
// ฟังก์ชันที่รับ client ต้องถูกเรียกภายในทรานแซกชันของผู้เรียก
// การเพิ่ม token_version ไม่อยู่ที่นี่ (auth/sessionRevocation.js ที่เดียว · MA-16)

// ตารางของผู้เล่นที่หายตาม ON DELETE CASCADE — นับไว้ลง log หลังลบ (DL-5) · [ชื่อใน log, ตาราง, คอลัมน์]
const OWNED_TABLES = [
  ['coin_transactions', 'coin_transactions', 'user_id'],
  ['ad_reward_tickets', 'ad_reward_tickets', 'user_id'],
  ['player_season_stats', 'player_season_stats', 'user_id'],
  ['season_game_results', 'season_game_results', 'user_id'],
  ['user_frames', 'user_frames', 'user_id'],
  ['user_items', 'user_items', 'user_id'],
  ['blocks_made', 'user_blocks', 'blocker_user_id'],
  ['blocks_received', 'user_blocks', 'blocked_user_id'],
];

// บัญชีที่มีประวัติซื้อ (ตัวมันเองหรือ guest ที่รวมเข้า) — ยังไม่ตัดสินว่าเก็บอย่างไร (ST-11) จึงไม่ลบ (DL-5)
const hasPurchasesSql = (accountId) => `EXISTS (
  SELECT 1 FROM users m
   WHERE (m.id = ${accountId} OR m.merged_into_user_id = ${accountId})
     AND (EXISTS (SELECT 1 FROM iap_purchases p WHERE p.user_id = m.id)
          OR EXISTS (SELECT 1 FROM payments pm WHERE pm.user_id = m.id)))`;

async function lockAccount(client, id) {
  const { rows } = await client.query(
    `SELECT id, apple_id, is_active, merged_into_user_id, token_version, deletion_due_at, (deletion_due_at <= now()) AS deletion_due
       FROM users WHERE id = $1 FOR UPDATE`,
    [id]
  );
  return rows[0] || null;
}

// 7 วัน = ตัวเลขของผู้ใช้ (ST-12) ไม่ใช่ค่าตั้ง
async function markPending(client, id, source) {
  const { rows } = await client.query(
    `UPDATE users
        SET deletion_requested_at = now(), deletion_due_at = now() + interval '7 days', deletion_source = $2, updated_at = now()
      WHERE id = $1
      RETURNING deletion_due_at`,
    [id, source]
  );
  return rows[0].deletion_due_at;
}

// ยกเลิกได้เฉพาะก่อนครบกำหนด · tokenVersion ของ cancelToken ต้องยังตรง และบัญชีต้องไม่ถูกปิด
async function clearPending(client, id, tokenVersion) {
  const { rowCount } = await client.query(
    `UPDATE users
        SET deletion_requested_at = NULL, deletion_due_at = NULL, deletion_source = NULL, updated_at = now()
      WHERE id = $1 AND token_version = $2 AND is_active AND deletion_due_at > now()`,
    [id, tokenVersion]
  );
  return rowCount === 1;
}

// guest ทุกแถวที่รวมเข้าบัญชีนี้ = คนเดียวกัน (DL-5 · GA-14 รวมชั้นเดียว)
async function lockMergedGuestIds(client, accountId) {
  const { rows } = await client.query('SELECT id FROM users WHERE merged_into_user_id = $1 ORDER BY id FOR UPDATE', [accountId]);
  return rows.map((r) => String(r.id));
}

async function hasPurchases(client, accountId) {
  const { rows } = await client.query(`SELECT ${hasPurchasesSql('$1::bigint')} AS found`, [accountId]);
  return rows[0].found;
}

/** @returns {Promise<Record<string, number>>} จำนวนแถวต่อตารางของชุดบัญชีนี้ */
async function countOwnedRows(client, ids) {
  /** @type {Record<string, number>} */
  const counts = {};
  for (const [label, table, column] of OWNED_TABLES) {
    const { rows } = await client.query(`SELECT count(*)::int AS n FROM ${table} WHERE ${column} = ANY($1::bigint[])`, [ids]);
    counts[label] = rows[0].n;
  }
  return counts;
}

// รายงานคือของอย่างเดียวที่เก็บต่อ (ST-13) — ตัดตัวตนทั้งฝั่งผู้ถูกรายงานและผู้รายงาน · tag สุ่มใหม่ต่อการลบหนึ่งครั้ง
// context_text คงไว้แล้วถูกล้างที่ 90 วันตาม MD-12
async function anonymiseReports(client, ids, tag, deletedName) {
  const reported = await client.query(
    `UPDATE player_reports SET reported_user_id = NULL, reported_pid = $2, reported_name = $3
      WHERE reported_user_id = ANY($1::bigint[])`,
    [ids, tag, deletedName]
  );
  const reporter = await client.query(
    'UPDATE player_reports SET reporter_user_id = NULL, reporter_pid = $2 WHERE reporter_user_id = ANY($1::bigint[])',
    [ids, tag]
  );
  return { reports_about: reported.rowCount, reports_made: reporter.rowCount };
}

// คำขอจากเว็บที่ค้างของชุดนี้ถือว่าเสร็จ — ต้องทำก่อนลบแถว users (หลังลบ user_id เป็น NULL)
async function completeRequests(client, ids) {
  await client.query(
    `UPDATE account_deletion_requests SET status = 'completed', decided_at = now()
      WHERE user_id = ANY($1::bigint[]) AND status = 'pending'`,
    [ids]
  );
}

async function cancelPendingRequests(client, userId) {
  await client.query(
    `UPDATE account_deletion_requests SET status = 'cancelled', decided_at = now()
      WHERE user_id = $1 AND status = 'pending'`,
    [userId]
  );
}

async function deleteUsers(client, ids) {
  const { rowCount } = await client.query('DELETE FROM users WHERE id = ANY($1::bigint[])', [ids]);
  return rowCount;
}

// ครบกำหนดและลบได้ เรียงตามกำหนด — บัญชีที่ติดประวัติซื้อไม่ถูกเลือก (ไม่งั้นจะค้างหัวแถวจนบัญชีอื่นไม่ถูกลบ)
async function dueAccountIds(limit) {
  const { rows } = await query(
    `SELECT u.id FROM users u
      WHERE u.deletion_due_at <= now() AND NOT ${hasPurchasesSql('u.id')}
      ORDER BY u.deletion_due_at, u.id
      LIMIT $1`,
    [limit]
  );
  return rows.map((r) => String(r.id));
}

async function dueCounts() {
  const { rows } = await query(
    `SELECT count(*) FILTER (WHERE NOT ${hasPurchasesSql('u.id')})::int AS due,
            count(*) FILTER (WHERE ${hasPurchasesSql('u.id')})::int AS blocked
       FROM users u WHERE u.deletion_due_at <= now()`
  );
  return rows[0];
}

// ได้บัญชีละ 1 คำขอค้าง (unique index) — คำขอซ้ำ/พร้อมกันไม่สร้างแถวใหม่ และไม่เลื่อนวันครบ 30 วัน
async function createWebRequest(userId) {
  const { rowCount } = await query(
    `INSERT INTO account_deletion_requests (user_id) VALUES ($1)
     ON CONFLICT (user_id) WHERE status = 'pending' DO NOTHING`,
    [userId]
  );
  return rowCount === 1;
}

async function listPendingRequests() {
  const { rows } = await query(
    `SELECT r.id::int AS id, u.id::int AS "userId", u.public_name AS "publicName", u.account_kind AS "accountKind",
            u.is_active AS "isActive", u.created_at AS "userCreatedAt", r.created_at AS "createdAt",
            r.created_at + interval '30 days' AS "deadlineAt", u.deletion_due_at AS "appDeletionDueAt",
            ${hasPurchasesSql('u.id')} AS "hasPurchases"
       FROM account_deletion_requests r
       JOIN users u ON u.id = r.user_id
      WHERE r.status = 'pending'
      ORDER BY r.created_at, r.id`
  );
  return rows;
}

async function listPendingAccounts() {
  const { rows } = await query(
    `SELECT u.id::int AS "userId", u.public_name AS "publicName", u.account_kind AS "accountKind", u.is_active AS "isActive",
            u.deletion_requested_at AS "requestedAt", u.deletion_due_at AS "dueAt", (u.deletion_due_at <= now()) AS due,
            ${hasPurchasesSql('u.id')} AS "hasPurchases"
       FROM users u
      WHERE u.deletion_due_at IS NOT NULL
      ORDER BY u.deletion_due_at, u.id
      LIMIT 500`
  );
  return rows;
}

async function findRequest(id) {
  const { rows } = await query('SELECT id, user_id, status FROM account_deletion_requests WHERE id = $1', [id]);
  return rows[0] || null;
}

// คำขอยังค้างจริงไหม — ล็อกแถวคำขอไว้จนจบทรานแซกชันของผู้เรียก
// ผู้เรียกต้องล็อกแถว users ก่อน (ลำดับเดียวกับการยกเลิกการลบ ไม่งั้น deadlock)
async function lockPendingRequest(client, requestId, userId) {
  const { rows } = await client.query(
    `SELECT id FROM account_deletion_requests WHERE id = $1 AND user_id = $2 AND status = 'pending' FOR UPDATE`,
    [requestId, userId]
  );
  return rows.length === 1;
}

async function rejectRequest(id, note) {
  const { rowCount } = await query(
    `UPDATE account_deletion_requests SET status = 'rejected', decided_at = now(), admin_note = $2
      WHERE id = $1 AND status = 'pending'`,
    [id, note || null]
  );
  return rowCount === 1;
}

module.exports = {
  lockAccount,
  lockPendingRequest,
  markPending,
  clearPending,
  lockMergedGuestIds,
  hasPurchases,
  countOwnedRows,
  anonymiseReports,
  completeRequests,
  cancelPendingRequests,
  deleteUsers,
  dueAccountIds,
  dueCounts,
  createWebRequest,
  listPendingRequests,
  listPendingAccounts,
  findRequest,
  rejectRequest,
};

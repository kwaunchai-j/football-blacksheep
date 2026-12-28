const { query } = require('../pool');
const { clampLimit } = require('../../shared/clampLimit');
const logger = require('../../shared/logger');

// รายงานผู้เล่น — player_reports (design.md §2.8 · §3.12 MD-3, MD-6…MD-8 · requirement.md F-12)
// เก็บเป็น log ให้คนดูเท่านั้น ไม่มีผลอัตโนมัติ (MD-6) · การปิดบัญชีทำด้วยมือผ่าน users.is_active (MD-7)

async function insert({ reporterUserId, reporterPid, reportedUserId, reportedPid, reportedName, roomCode, contextText }) {
  const { rows } = await query(
    `INSERT INTO player_reports
       (reporter_user_id, reporter_pid, reported_user_id, reported_pid, reported_name, room_code, context_text)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING id, created_at`,
    [reporterUserId ?? null, reporterPid ?? null, reportedUserId ?? null, reportedPid ?? null, reportedName, roomCode ?? null, contextText ?? null]
  );
  return rows[0];
}

// รายการสำหรับหน้าแอดมิน (MD-8 · MD-13 · MD-14) — พร้อมจำนวนครั้งที่ผู้ถูกรายงาน (ถ้ามีบัญชี) เคยถูกรายงานทั้งหมด
// และสถานะบัญชีปัจจุบัน เพื่อให้คนตัดสินเห็นครบในแถวเดียว · context_text (ค่าดิบ) ส่งให้แอดมินเท่านั้น
// **ตามสายการรวม (MD-14 · GA-14)**: แถว player_reports ไม่ถูกแก้ · ค่าที่เกี่ยวกับ "ตัวคน" อ่านจากบัญชีปัจจุบัน E = COALESCE(u.merged_into_user_id, reported_user_id)
// (ตามหนึ่งชั้นเท่านั้น) · reportedUserId คงเดิม = แถวที่ถูกรายงานจริง · reportedAccountId = E · reportedViaMergedGuest = (E ≠ reportedUserId)
// reportedTotal = รายงานทุกแถวที่ E เดียวกัน (รวมตอนเป็น guest ทุกตัวที่รวมเข้ามา) · reportedDistinctReporters = บัญชีปัจจุบันไม่ซ้ำของผู้รายงาน (ผู้รายงานก็ตามสาย)
// แถวเก่าที่ไม่มี reporter_user_id นับด้วย reporter_pid (MD-8) · ไม่ขึ้นกับว่า context_text ยังอยู่ไหม
// ไม่มี index บน merged_into_user_id (GA-14) → ไม่ค้นย้อน: join users ด้วย PK แล้วจัดกลุ่มตาม E ในคำสั่งเดียว (ส่วนรวมนับเฉพาะ E ที่อยู่ในหน้านี้)
// แถวที่ไม่มี reported_user_id (รายงานเก่าก่อน guest มีบัญชี): ฟิลด์บัญชี/ตัวนับเป็น NULL ทั้งหมด ไม่ใช่ 0 (MD-13) — ไม่นับด้วย reported_pid
async function list({ status = 'pending', limit = 100 } = {}) {
  const onlyPending = status !== 'all';
  const { rows } = await query(
    `WITH page AS (
       SELECT r.*, COALESCE(u.merged_into_user_id, r.reported_user_id) AS account_id
         FROM player_reports r
         LEFT JOIN users u ON u.id = r.reported_user_id
        WHERE ($1::boolean = false OR r.reviewed_at IS NULL)
        ORDER BY r.created_at DESC
        LIMIT $2),
     agg AS (
       SELECT COALESCE(ru.merged_into_user_id, x.reported_user_id) AS account_id,
              count(*)::int AS total,
              count(DISTINCT COALESCE('u:' || COALESCE(rr.merged_into_user_id, x.reporter_user_id)::text, 'p:' || x.reporter_pid))::int AS distinct_reporters
         FROM player_reports x
         JOIN users ru ON ru.id = x.reported_user_id
         LEFT JOIN users rr ON rr.id = x.reporter_user_id
        WHERE COALESCE(ru.merged_into_user_id, x.reported_user_id) IN (SELECT account_id FROM page WHERE account_id IS NOT NULL)
        GROUP BY 1)
     SELECT r.id, r.reporter_user_id AS "reporterUserId", r.reporter_pid AS "reporterPid",
            r.reported_user_id AS "reportedUserId", r.reported_pid AS "reportedPid", r.reported_name AS "reportedName",
            r.room_code AS "roomCode", r.context_text AS "contextText", r.created_at AS "createdAt",
            r.reviewed_at AS "reviewedAt", r.reviewed_note AS "reviewedNote",
            CASE WHEN r.reported_user_id IS NULL THEN NULL ELSE e.id END AS "reportedAccountId",
            CASE WHEN r.reported_user_id IS NULL THEN NULL ELSE (e.id IS DISTINCT FROM r.reported_user_id) END AS "reportedViaMergedGuest",
            e.public_name AS "reportedCurrentName", e.is_active AS "reportedIsActive",
            e.deletion_due_at AS "reportedDeletionDueAt",
            e.account_kind AS "reportedAccountKind",
            a.total AS "reportedTotal", a.distinct_reporters AS "reportedDistinctReporters",
            e.merged_into_user_id AS "accountMergedInto"
       FROM page r
       LEFT JOIN users e ON e.id = r.account_id
       LEFT JOIN agg a ON a.account_id = r.account_id
      ORDER BY r.created_at DESC`,
    [onlyPending, clampLimit(limit, { def: 100, max: 500 })]
  );
  return rows.map(({ accountMergedInto, ...row }) => {
    // GA-14: ปลายทางไม่ควรถูกรวมต่อ — ถ้าข้อมูลผิด ไม่ตามต่อ (ใช้ชั้นแรก) และบันทึก error ไว้ให้คนเห็น
    if (accountMergedInto !== null && accountMergedInto !== undefined) {
      logger.error(`merge chain depth > 1: บัญชี ${row.reportedAccountId} ถูกรวมเข้า ${accountMergedInto} อีกชั้น (รายงาน ${row.id})`);
    }
    return row;
  });
}

async function markReviewed(id, note) {
  const { rows } = await query(
    'UPDATE player_reports SET reviewed_at = now(), reviewed_note = $2 WHERE id = $1 RETURNING id, reviewed_at',
    [id, note || null]
  );
  return rows[0] || null;
}

// ล้างข้อความดิบที่ถูกรายงานเมื่อพ้นกำหนดเก็บ (design.md MD-12 · T-1010 · `security.md` #17)
// ล้างเฉพาะ context_text → NULL **ไม่ลบแถว** — จำนวนรายงาน/ผู้รายงานไม่ซ้ำ (MD-8) และ reviewed_at/reviewed_note ต้องยังอยู่
// นับจาก created_at = วันที่รายงาน (ผู้ใช้ตอบ Q-28 ข) · reviewed_at ไม่มีผลกับเกณฑ์ · พอดีเกณฑ์ (<=) ถูกล้าง
// `now` ใส่เพื่อเทสต์ขอบเกณฑ์เท่านั้น (สคริปต์ไม่ส่งมา = ใช้เวลาของฐาน)
// dryRun: นับอย่างเดียว ไม่เขียนอะไร · คืน { cutoff, rows } (ไม่คืนข้อความ — ห้ามหลุดไปอยู่ใน log)
async function purgeContext({ retentionDays, dryRun = false, now = null }) {
  const params = [retentionDays, now];
  const cutoffSql = 'COALESCE($2::timestamptz, now()) - make_interval(days => $1::int)';
  if (dryRun) {
    const { rows } = await query(
      `SELECT ${cutoffSql} AS cutoff,
              (SELECT count(*)::int FROM player_reports
                WHERE created_at <= ${cutoffSql} AND context_text IS NOT NULL) AS rows`,
      params
    );
    return { cutoff: rows[0].cutoff, rows: rows[0].rows };
  }
  // คำสั่งเดียว (อะตอมมิก) — เกณฑ์เดียวกันกับ dry-run ทุกตัวอักษร
  const { rows } = await query(
    `WITH cut AS (SELECT ${cutoffSql} AS cutoff),
          purged AS (
            UPDATE player_reports SET context_text = NULL
             WHERE created_at <= (SELECT cutoff FROM cut) AND context_text IS NOT NULL
            RETURNING 1)
     SELECT (SELECT cutoff FROM cut) AS cutoff, (SELECT count(*)::int FROM purged) AS rows`,
    params
  );
  return { cutoff: rows[0].cutoff, rows: rows[0].rows };
}

module.exports = { insert, list, markReviewed, purgeContext };

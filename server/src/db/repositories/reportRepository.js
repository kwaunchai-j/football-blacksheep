const { query } = require('../pool');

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

// รายการสำหรับหน้าแอดมิน (MD-8 · MD-13) — พร้อมจำนวนครั้งที่ผู้ถูกรายงาน (ถ้ามีบัญชี) เคยถูกรายงานทั้งหมด
// และสถานะบัญชีปัจจุบัน เพื่อให้คนตัดสินเห็นครบในแถวเดียว · context_text (ค่าดิบ) ส่งให้แอดมินเท่านั้น
// แถวที่ไม่มี reported_user_id (รายงานเก่าก่อน guest มีบัญชี): ตัวนับและข้อมูลบัญชีเป็น NULL ทั้งหมด ไม่ใช่ 0 (MD-13) — ไม่นับด้วย reported_pid
async function list({ status = 'pending', limit = 100 } = {}) {
  const onlyPending = status !== 'all';
  const { rows } = await query(
    `SELECT r.id, r.reporter_user_id AS "reporterUserId", r.reporter_pid AS "reporterPid",
            r.reported_user_id AS "reportedUserId", r.reported_pid AS "reportedPid", r.reported_name AS "reportedName",
            r.room_code AS "roomCode", r.context_text AS "contextText", r.created_at AS "createdAt",
            r.reviewed_at AS "reviewedAt", r.reviewed_note AS "reviewedNote",
            u.public_name AS "reportedCurrentName", u.is_active AS "reportedIsActive",
            u.account_kind AS "reportedAccountKind",
            CASE WHEN r.reported_user_id IS NULL THEN NULL
                 ELSE (SELECT count(*)::int FROM player_reports x WHERE x.reported_user_id = r.reported_user_id) END AS "reportedTotal",
            -- ผู้รายงานไม่ซ้ำ (MD-8 · T-1009): นับด้วย reporter_user_id · แถวเก่าที่ไม่มีใช้ reporter_pid แทน · ไม่ขึ้นกับว่า context_text ยังอยู่ไหม
            CASE WHEN r.reported_user_id IS NULL THEN NULL
                 ELSE (SELECT count(DISTINCT COALESCE('u:' || x.reporter_user_id::text, 'p:' || x.reporter_pid))::int
                         FROM player_reports x WHERE x.reported_user_id = r.reported_user_id) END AS "reportedDistinctReporters"
       FROM player_reports r
       LEFT JOIN users u ON u.id = r.reported_user_id
      WHERE ($1::boolean = false OR r.reviewed_at IS NULL)
      ORDER BY r.created_at DESC
      LIMIT $2`,
    [onlyPending, Math.min(Math.max(Math.trunc(Number(limit)) || 100, 1), 500)]
  );
  return rows;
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

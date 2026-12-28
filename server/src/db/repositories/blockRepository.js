const { query } = require('../pool');

// การบล็อกผู้เล่น — user_blocks (design.md §2.19 (2) · §3.21 BL-*) · แถวผูกกับ "บัญชีปัจจุบัน" เสมอ (GA-14):
// การรวม guest ย้ายแถวตาม (moveToMember) · การลบบัญชีลบแถวเองด้วย ON DELETE CASCADE

/** @returns {Promise<boolean>} true = เพิ่งสร้าง · false = บล็อกอยู่แล้ว */
async function add(blockerId, blockedId) {
  const { rowCount } = await query(
    'INSERT INTO user_blocks (blocker_user_id, blocked_user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
    [blockerId, blockedId]
  );
  return rowCount === 1;
}

// ลบได้เฉพาะแถวที่ผู้เรียกเป็นคนบล็อก
/** @returns {Promise<boolean>} true = มีแถวถูกลบจริง */
async function remove(blockerId, blockedId) {
  const { rowCount } = await query('DELETE FROM user_blocks WHERE blocker_user_id = $1 AND blocked_user_id = $2', [blockerId, blockedId]);
  return rowCount === 1;
}

// รายการของผู้บล็อกเอง พร้อมชื่อ/รูป ณ ปัจจุบันของคนที่บล็อก (BL-2)
async function listFor(blockerId) {
  const { rows } = await query(
    `SELECT u.id, u.public_name, u.avatar_kind, u.avatar_ref, u.equipped_frame_code
       FROM user_blocks b JOIN users u ON u.id = b.blocked_user_id
      WHERE b.blocker_user_id = $1
      ORDER BY b.created_at DESC, u.id`,
    [blockerId]
  );
  return rows;
}

// บัญชีที่ "จับคู่ด้วยกันไม่ได้" กับคนนี้ — ทั้งสองทิศ (BL-3) · ใช้กับคิวเท่านั้น ห้ามส่งออกให้ผู้เล่น
async function relatedIds(userId) {
  const { rows } = await query(
    `SELECT blocked_user_id AS id FROM user_blocks WHERE blocker_user_id = $1
     UNION
     SELECT blocker_user_id FROM user_blocks WHERE blocked_user_id = $1`,
    [userId]
  );
  return new Set(rows.map((r) => String(r.id)));
}

// ในที่นั่งเหล่านี้ (seatUserIds) ใครบ้างที่ผู้ชมแต่ละคนบล็อกไว้ — ทิศเดียว (BL-4) · ที่นั่งของ guest ที่รวมแล้วเทียบที่บัญชีปลายทาง
async function blockedSeats(viewerIds, seatUserIds) {
  const { rows } = await query(
    `SELECT b.blocker_user_id AS "viewerId", u.id AS "seatUserId"
       FROM users u
       JOIN user_blocks b ON b.blocked_user_id = COALESCE(u.merged_into_user_id, u.id)
      WHERE u.id = ANY($1::bigint[]) AND b.blocker_user_id = ANY($2::bigint[])`,
    [seatUserIds, viewerIds]
  );
  return rows.map((r) => ({ viewerId: String(r.viewerId), seatUserId: String(r.seatUserId) }));
}

// BL-6 · GA-6: ย้ายบล็อกทั้งสองทิศจาก guest ไปสมาชิก — แถวที่จะกลายเป็นบล็อกตัวเองทิ้ง · รับ client ของทรานแซกชันรวมบัญชี
async function moveToMember(client, guestId, memberId) {
  await client.query(
    `INSERT INTO user_blocks (blocker_user_id, blocked_user_id, created_at)
       SELECT $2, blocked_user_id, created_at FROM user_blocks WHERE blocker_user_id = $1 AND blocked_user_id <> $2
       ON CONFLICT DO NOTHING`,
    [guestId, memberId]
  );
  await client.query(
    `INSERT INTO user_blocks (blocker_user_id, blocked_user_id, created_at)
       SELECT blocker_user_id, $2, created_at FROM user_blocks WHERE blocked_user_id = $1 AND blocker_user_id <> $2
       ON CONFLICT DO NOTHING`,
    [guestId, memberId]
  );
  await client.query('DELETE FROM user_blocks WHERE blocker_user_id = $1 OR blocked_user_id = $1', [guestId]);
}

module.exports = { add, remove, listFor, relatedIds, blockedSeats, moveToMember };

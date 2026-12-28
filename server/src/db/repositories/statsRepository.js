const { query } = require('../pool');
const { readDifficulty } = require('../entityDifficulty');

// ตัวเลขสำหรับ dashboard แอดมิน — อ่านจากตารางที่ beta เขียนอยู่จริงเท่านั้น (users · games · game_rounds) · ไม่มีการเขียน
// วัน = วันปฏิทิน Asia/Bangkok (เหมือน CF-5) · ช่วงวันที่ไม่มีข้อมูลได้ 0 (ไม่ใช่หายไปจากกราฟ)
// ถ้ามีบัญชีที่ถูกรวมเข้าบัญชีอื่น (merged_into_user_id) ไม่นับ — เป็นคนเดียวกับบัญชีปลายทาง

const BKK_TODAY = "(now() AT TIME ZONE 'Asia/Bangkok')::date";
const BKK_DAY = (column) => `(${column} AT TIME ZONE 'Asia/Bangkok')::date`;
const DAYS_CTE = `WITH days AS (SELECT generate_series(${BKK_TODAY} - ($1::int - 1), ${BKK_TODAY}, interval '1 day')::date AS day)`;

async function accountTotals() {
  const { rows } = await query(
    `SELECT count(*)::int AS total,
            (count(*) FILTER (WHERE account_kind = 'member'))::int AS members,
            (count(*) FILTER (WHERE account_kind = 'guest'))::int AS guests,
            (count(*) FILTER (WHERE NOT is_active))::int AS deactivated,
            (count(*) FILTER (WHERE ${BKK_DAY('created_at')} = ${BKK_TODAY}))::int AS "newToday"
       FROM users WHERE merged_into_user_id IS NULL`
  );
  return rows[0];
}

async function newAccountsPerDay(days) {
  const { rows } = await query(
    `${DAYS_CTE}
     SELECT to_char(d.day, 'YYYY-MM-DD') AS day,
            (count(u.id) FILTER (WHERE u.account_kind = 'member'))::int AS members,
            (count(u.id) FILTER (WHERE u.account_kind = 'guest'))::int AS guests
       FROM days d
       LEFT JOIN users u ON ${BKK_DAY('u.created_at')} = d.day AND u.merged_into_user_id IS NULL
      GROUP BY d.day ORDER BY d.day`,
    [days]
  );
  return rows;
}

// เกมต่อวัน: games ถูกเขียนตอนเริ่มเกมทุกโหมด (blacksheep · quiz · whoami) ทั้ง beta และ full · **Heads Up ไม่นับ** (เครื่องเดียว ไม่มีห้อง ไม่มีแถว games — RM-19 ข้อ 4) · ตารางไม่มีคอลัมน์โหมด/จำนวนผู้เล่น
// จึงแยกตามโหมดหรือนับคนเล่นต่อเกมไม่ได้ · rooms = จำนวนรหัสห้องที่เริ่มเกมอย่างน้อยหนึ่งครั้งในวันนั้น (ห้องเดียวเล่นหลายเกมได้)
async function gamesPerDay(days) {
  const { rows } = await query(
    `${DAYS_CTE}
     SELECT to_char(d.day, 'YYYY-MM-DD') AS day, count(g.id)::int AS games, count(DISTINCT g.room_code)::int AS rooms
       FROM days d
       LEFT JOIN games g ON ${BKK_DAY('g.created_at')} = d.day
      GROUP BY d.day ORDER BY d.day`,
    [days]
  );
  return rows;
}

async function gameTotals() {
  const { rows } = await query(
    `SELECT count(*)::int AS total,
            (count(*) FILTER (WHERE ${BKK_DAY('created_at')} = ${BKK_TODAY}))::int AS today
       FROM games`
  );
  return rows[0];
}

// สรุปคลังเนื้อหาต่อโหมด/หมวด — active = เปิดใช้งาน · playable (แกะดำ) = คู่ที่เปิด และ entity ทั้งสองฝั่งเปิด (เงื่อนไขเดียวกับตอนสุ่มคู่)
async function contentSummary() {
  const [whoami, blacksheep, quiz] = await Promise.all([
    query(
      // แถว 'กลาง' ออกเป็น 'ยาก' และรวมกับแถว 'ยาก' เป็นกลุ่มเดียว (§2.16 · R-26) — GROUP BY ด้วยนิพจน์เดียวกัน ไม่ใช่ชื่อ alias (alias ชนกับคอลัมน์ดิบ)
      `SELECT entity_type AS "entityType", category, ${readDifficulty('difficulty')} AS difficulty, count(*)::int AS total, (count(*) FILTER (WHERE is_active))::int AS active
         FROM entities GROUP BY entity_type, category, ${readDifficulty('difficulty')} ORDER BY entity_type, category NULLS LAST, difficulty`
    ),
    query(
      `SELECT a.entity_type AS "entityType", a.category, count(*)::int AS total,
              (count(*) FILTER (WHERE ep.is_active AND a.is_active AND b.is_active))::int AS playable
         FROM entity_pairs ep JOIN entities a ON a.id = ep.entity_a_id JOIN entities b ON b.id = ep.entity_b_id
        GROUP BY a.entity_type, a.category ORDER BY a.entity_type, a.category NULLS LAST`
    ),
    query(
      `SELECT category, difficulty, count(*)::int AS total, (count(*) FILTER (WHERE is_active))::int AS active
         FROM quiz_questions GROUP BY category, difficulty ORDER BY category NULLS LAST, difficulty`
    ),
  ]);
  return { whoami: whoami.rows, blacksheep: blacksheep.rows, quiz: quiz.rows };
}

// รายงานที่ค้างตรวจเกิน 3 วัน (design.md PP-4 · ST-18)
async function overdueReports() {
  const { rows } = await query(
    "SELECT count(*)::int AS n FROM player_reports WHERE reviewed_at IS NULL AND created_at < now() - interval '3 days'"
  );
  return rows[0].n;
}

module.exports = { accountTotals, newAccountsPerDay, gamesPerDay, gameTotals, contentSummary, overdueReports };

// คิวรีอันดับของฤดูกาล — "สัญญา" ที่ design.md §3.4 กำหนด (RK-1…RK-4) มีอยู่ที่นี่ที่เดียว
//
// ผู้ใช้สองที่ต้อง import ตัวนี้ ห้ามคัดลอก SQL ไปแก้เอง:
//   · playerRepository.findLeaderboard  — อันดับที่ผู้เล่นเห็นบนตารางคะแนน
//   · seasonRepository.rollover         — อันดับที่ใช้แจกกรอบตอนปิดฤดูกาล
// เกณฑ์ทั้งสี่อย่างต้องตรงกันทุกตัวอักษร (ลำดับ · ตัวตัดเสมอ · ตัวตัดสุดท้าย · AND u.is_active)
// ไม่งั้นคนเห็นตัวเองอันดับ 3 บนจอแล้วไม่ได้กรอบ โดยไม่มีทางรู้ว่าทำไม — นั่นคือ Open Issue #20 และการมี
// คิวรีอยู่สองที่คือสาเหตุของมัน (design.md R-2)
//
// เกณฑ์ (RK-1):
//   1. games_won DESC
//   2. games_played DESC
//   3. RK-2 — ใครไปถึงยอดชนะปัจจุบันของตัวเอง "ก่อน" ได้อันดับดีกว่า: finished_at ของแถว won=true ลำดับที่
//      games_won ใน season_game_results ของคนนั้น (เรียงตาม finished_at แล้ว id) · น้อยกว่า = ดีกว่า
//      คนที่ยังไม่ชนะเลยไม่มีแถวใน tie จึง LEFT JOIN และ NULLS LAST
//   4. RK-3 — user_id ASC เป็นตัวตัดสุดท้ายเพื่อให้ผลคงที่เมื่อรันซ้ำ (สองคนจบเกมเดียวกันได้ finished_at
//      เท่ากันระดับไมโครวินาทีจริง) ไม่ใช่เพื่อความเป็นธรรม
//   · RK-5 — บัญชี is_active=false ถูกคัดออกทั้งตอนแสดงและตอนแจก · บัญชีรอลบ (deletion_due_at) เช่นกัน (DL-2)
//   · LB-5 / RK-12 (T-1402) — เฉพาะ account_kind='member' (guest ไม่ขึ้นตารางและไม่ได้กรอบ แม้จะมีแถวสถิติค้าง)
//
// ใช้เป็น CTE: `WITH ${RANKED_SEASON_CTE} SELECT ... FROM ranked r JOIN ...` โดย $1 = season_id
// คืนคอลัมน์ (user_id, rank) เท่านั้น — ข้อมูลแสดงผลอื่น ๆ ผู้เรียก JOIN เอาเองจะได้ไม่ผูกคิวรีอันดับกับหน้าจอ
const RANKED_SEASON_CTE = `
win_times AS (
  SELECT user_id,
         finished_at,
         row_number() OVER (PARTITION BY user_id ORDER BY finished_at, id) AS win_no
    FROM season_game_results
   WHERE season_id = $1 AND won
),
tie AS (
  SELECT w.user_id, w.finished_at AS reached_at
    FROM win_times w
    JOIN player_season_stats s
      ON s.user_id = w.user_id AND s.season_id = $1 AND s.games_won = w.win_no
),
ranked AS (
  SELECT s.user_id,
         row_number() OVER (
           ORDER BY s.games_won DESC,
                    s.games_played DESC,
                    t.reached_at ASC NULLS LAST,
                    s.user_id ASC
         )::int AS rank
    FROM player_season_stats s
    JOIN users u ON u.id = s.user_id
    LEFT JOIN tie t ON t.user_id = s.user_id
   WHERE s.season_id = $1 AND u.is_active AND u.deletion_due_at IS NULL AND u.account_kind = 'member'
)`;

// คิวรีสอบทาน invariant ของ design.md §2.3 — player_season_stats ต้องเท่ากับยอดนับจาก log เสมอ
// ต้องได้ 0 แถว · อยู่ในชุดเทสต์ (tests/ranking.test.js) ไม่ใช่รันมือครั้งเดียว (design.md R-3)
const STATS_LOG_MISMATCH_SQL = `
SELECT s.user_id, s.season_id, s.games_played, s.games_won, l.played, l.won
  FROM player_season_stats s
  JOIN (SELECT season_id, user_id,
               count(*)::int AS played,
               count(*) FILTER (WHERE won)::int AS won
          FROM season_game_results GROUP BY 1, 2) l
    ON l.season_id = s.season_id AND l.user_id = s.user_id
 WHERE s.games_played <> l.played OR s.games_won <> l.won`;

module.exports = { RANKED_SEASON_CTE, STATS_LOG_MISMATCH_SQL };

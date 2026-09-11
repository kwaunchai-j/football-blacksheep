const { query } = require('../pool');

// สถิติผูกกับ "บัญชี + ฤดูกาล" ไม่ใช่ "ชื่อเล่น" อีกต่อไป (ดูเหตุผลเต็มใน profile-frames.sql)
// guest ไม่มี user_id จึงไม่มีสถิติเลย — ตรงกับกติกาเดิมที่ guest ไม่ขึ้นตารางคะแนน
// ต่างจากของเดิมตรงที่เมื่อก่อนเขียนสถิติ guest ลง DB แล้วค่อยลบทิ้งตอนปิด session ซึ่งไม่มีใครเคยอ่าน

async function currentSeasonId() {
  const { rows } = await query('SELECT id FROM seasons WHERE ended_at IS NULL LIMIT 1');
  return rows[0]?.id ?? null;
}

// ไม่มีฤดูกาลเปิดอยู่ = ยังไม่ถึงเวลาเก็บสถิติ (เช่นระหว่างสลับฤดูกาล) — ข้ามไปเงียบๆ ดีกว่าโยน error
// ใส่กลางเกมของผู้เล่น เพราะสถิติหายหนึ่งรอบเจ็บน้อยกว่าเกมพัง
async function upsertStats(userId, { won, wasBlacksheep, blacksheepWon }) {
  if (!userId) return;
  const seasonId = await currentSeasonId();
  if (!seasonId) return;

  await query(
    `INSERT INTO player_season_stats
       (user_id, season_id, games_played, games_won, times_as_blacksheep, blacksheep_wins)
     VALUES ($1, $2, 1, $3, $4, $5)
     ON CONFLICT (user_id, season_id) DO UPDATE SET
       games_played        = player_season_stats.games_played + 1,
       games_won           = player_season_stats.games_won + $3,
       times_as_blacksheep = player_season_stats.times_as_blacksheep + $4,
       blacksheep_wins     = player_season_stats.blacksheep_wins + $5`,
    [
      userId,
      seasonId,
      won ? 1 : 0,
      wasBlacksheep ? 1 : 0,
      wasBlacksheep && blacksheepWon ? 1 : 0,
    ]
  );
}

// ตารางคะแนนของฤดูกาลที่กำลังเดินอยู่ — ผูกกับบัญชี ไม่ใช่ชื่อเล่นที่พิมพ์ตอนเข้าห้อง
//
// หน้านี้เป็น **หน้าสาธารณะ** (guest เปิดดูได้โดยไม่ต้องล็อกอิน) จึงมีสองกฎที่ห้ามละเมิด:
//   1. ชื่อที่ส่งออกคือ `public_name` ที่ผู้ใช้ตั้งเอง **ห้ามเป็น `display_name`** ซึ่งเป็นชื่อจริงจาก Google
//   2. URL รูปโปรไฟล์ Google ส่งให้เฉพาะคนที่ล็อกอินแล้ว (`viewerIsMember`) — คนที่ไม่ล็อกอิน
//      เห็นแค่กรอบกับอวาตาร์ตัวอักษร/preset · เป็นข้อเสนอขั้นต่ำของ `security` (security.md #7)
//      guest ยังเปิดดูตารางได้ตามเดิม ไม่ได้ถูกกันออกจากหน้านี้
// เกณฑ์การเรียงต้องตรงกับ seasonRepository.rollover() เป๊ะทั้งสามอย่าง (ลำดับ · ตัวตัดเสมอ · is_active)
// ไม่งั้นอันดับที่ผู้เล่นเห็นกับอันดับที่ใช้แจกกรอบตอนปิดฤดูกาลจะไม่ใช่อันเดียวกัน
async function findLeaderboard(limit = 20, { viewerIsMember = false } = {}) {
  const seasonId = await currentSeasonId();
  if (!seasonId) return [];

  const { rows } = await query(
    `SELECT u.public_name  AS "publicName",
            u.avatar_kind  AS "avatarKind",
            CASE WHEN u.avatar_kind = 'google'
                 THEN CASE WHEN $3 THEN u.google_picture ELSE NULL END
                 ELSE u.avatar_ref END AS "avatarRef",
            u.equipped_frame_code AS "frameCode",
            s.games_played AS "gamesPlayed",
            s.games_won    AS "gamesWon",
            s.times_as_blacksheep AS "timesAsBlacksheep",
            s.blacksheep_wins     AS "blacksheepWins"
       FROM player_season_stats s
       JOIN users u ON u.id = s.user_id
      WHERE s.season_id = $1 AND u.is_active
      ORDER BY s.games_won DESC, s.games_played DESC, s.user_id ASC
      LIMIT $2`,
    [seasonId, limit, viewerIsMember]
  );
  return rows;
}

module.exports = { upsertStats, findLeaderboard, currentSeasonId };

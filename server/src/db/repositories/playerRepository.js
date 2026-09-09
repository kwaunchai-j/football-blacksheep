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

// ตารางคะแนนของฤดูกาลที่กำลังเดินอยู่ — ชื่อที่แสดงมาจากบัญชี ไม่ใช่ชื่อเล่นที่พิมพ์ตอนเข้าห้อง
async function findLeaderboard(limit = 20) {
  const seasonId = await currentSeasonId();
  if (!seasonId) return [];

  const { rows } = await query(
    `SELECT u.display_name AS "displayName",
            u.avatar_kind  AS "avatarKind",
            u.avatar_ref   AS "avatarRef",
            u.equipped_frame_code AS "frameCode",
            s.games_played AS "gamesPlayed",
            s.games_won    AS "gamesWon",
            s.times_as_blacksheep AS "timesAsBlacksheep",
            s.blacksheep_wins     AS "blacksheepWins"
       FROM player_season_stats s
       JOIN users u ON u.id = s.user_id
      WHERE s.season_id = $1 AND u.is_active
      ORDER BY s.games_won DESC, s.games_played DESC
      LIMIT $2`,
    [seasonId, limit]
  );
  return rows;
}

module.exports = { upsertStats, findLeaderboard, currentSeasonId };

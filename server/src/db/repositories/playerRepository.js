const { query } = require('../pool');

async function upsertStats(nickname, { won, wasBlacksheep, blacksheepWon, isGuest }) {
  await query(
    `INSERT INTO players (nickname, games_played, games_won, times_as_blacksheep, blacksheep_wins, is_guest)
     VALUES ($1, 1, $2, $3, $4, $5)
     ON CONFLICT (nickname) DO UPDATE SET
       games_played = players.games_played + 1,
       games_won = players.games_won + $2,
       times_as_blacksheep = players.times_as_blacksheep + $3,
       blacksheep_wins = players.blacksheep_wins + $4,
       -- ครั้งไหนเป็นบัญชีจริง ให้เคลียร์ธง guest ทิ้งถาวร (ครั้งต่อไปจะได้ไม่ตกตารางคะแนน) —
       -- แต่ห้ามให้ guest ทับกลับเป็น true ถ้าแถวนี้เคยเป็นบัญชีจริงมาก่อน ไม่งั้น guest ที่ตั้งชื่อชนกับ
       -- บัญชีจริงเป๊ะๆ จะทำให้ deleteGuestPlayer() มาลบสถิติสะสมของบัญชีจริงทิ้งได้ตอน guest ออกจากห้อง
       is_guest = players.is_guest AND $5`,
    [nickname, won ? 1 : 0, wasBlacksheep ? 1 : 0, wasBlacksheep && blacksheepWon ? 1 : 0, Boolean(isGuest)]
  );
}

// guest ไม่ขึ้นตารางคะแนน — สถิติของเขาจะถูกเก็บชั่วคราวแล้วลบทิ้งตอนปิด session (ดู deleteGuestPlayer)
async function findLeaderboard(limit = 20) {
  const { rows } = await query(
    `SELECT nickname, games_played, games_won, times_as_blacksheep, blacksheep_wins
     FROM players
     WHERE is_guest = false
     ORDER BY games_won DESC, games_played DESC
     LIMIT $1`,
    [limit]
  );
  return rows;
}

// เรียกตอน guest ออกจากห้อง/หลุดการเชื่อมต่อเกิน grace period จริง (ปิด session แล้ว)
// จำกัดด้วย is_guest = true กันเผลอลบ record ของผู้เล่นจริงที่บังเอิญชื่อชนกัน
async function deleteGuestPlayer(nickname) {
  await query('DELETE FROM players WHERE nickname = $1 AND is_guest = true', [nickname]);
}

module.exports = { upsertStats, findLeaderboard, deleteGuestPlayer };

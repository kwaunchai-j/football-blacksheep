const { query } = require('../pool');

async function createGame(roomCode) {
  const { rows } = await query('INSERT INTO games (room_code) VALUES ($1) RETURNING id', [roomCode]);
  return rows[0].id;
}

// ไม่เก็บชื่อผู้เล่นในบันทึกรอบ (design.md DL-8): ชื่อไม่ผูกบัญชีจึงลบตามบัญชีไม่ได้ และไม่มีโค้ดใดอ่าน
async function recordRound({ gameId, roundNumber, entityPairId, playerCount, outcome }) {
  await query(
    `INSERT INTO game_rounds (game_id, round_number, entity_pair_id, player_count, outcome)
     VALUES ($1, $2, $3, $4, $5)`,
    [gameId, roundNumber, entityPairId, playerCount, outcome]
  );
}

module.exports = { createGame, recordRound };

const { query } = require('../pool');

async function createGame(roomCode) {
  const { rows } = await query('INSERT INTO games (room_code) VALUES ($1) RETURNING id', [roomCode]);
  return rows[0].id;
}

async function recordRound({
  gameId,
  roundNumber,
  entityPairId,
  playerCount,
  blacksheepNickname,
  eliminatedNickname,
  outcome,
}) {
  await query(
    `INSERT INTO game_rounds
      (game_id, round_number, entity_pair_id, player_count, blacksheep_nickname, eliminated_nickname, outcome)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [gameId, roundNumber, entityPairId, playerCount, blacksheepNickname, eliminatedNickname, outcome]
  );
}

module.exports = { createGame, recordRound };

const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

async function getRandomEntityPair() {
  const { rows } = await pool.query(
    `SELECT ep.id, a.category, a.name_th AS a_name, b.name_th AS b_name
     FROM entity_pairs ep
     JOIN entities a ON a.id = ep.entity_a_id
     JOIN entities b ON b.id = ep.entity_b_id
     WHERE ep.is_active AND a.is_active AND b.is_active
     ORDER BY random() LIMIT 1`
  );
  const row = rows[0];
  if (!row) return null;
  const swap = Math.random() < 0.5;
  return {
    id: row.id,
    category: row.category,
    majority_word: swap ? row.b_name : row.a_name,
    blacksheep_word: swap ? row.a_name : row.b_name,
  };
}

async function getAllEntities() {
  const { rows } = await pool.query(
    `SELECT id, entity_type, name_en, name_th, category, difficulty, is_active
     FROM entities ORDER BY id DESC`
  );
  return rows;
}

async function insertEntity({ entityType, nameEn, nameTh, category, difficulty }) {
  const { rows } = await pool.query(
    `INSERT INTO entities (entity_type, name_en, name_th, category, difficulty)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, entity_type, name_en, name_th, category, difficulty, is_active`,
    [entityType, nameEn, nameTh, category, difficulty]
  );
  return rows[0];
}

async function deleteEntity(id) {
  await pool.query('DELETE FROM entities WHERE id = $1', [id]);
}

async function getAllEntityPairs() {
  const { rows } = await pool.query(
    `SELECT ep.id, ep.is_active,
       a.id AS entity_a_id, a.name_th AS entity_a_name_th, a.name_en AS entity_a_name_en,
       b.id AS entity_b_id, b.name_th AS entity_b_name_th, b.name_en AS entity_b_name_en,
       a.entity_type, a.category
     FROM entity_pairs ep
     JOIN entities a ON a.id = ep.entity_a_id
     JOIN entities b ON b.id = ep.entity_b_id
     ORDER BY ep.id DESC`
  );
  return rows;
}

async function insertEntityPair({ entityAId, entityBId }) {
  const [lowId, highId] = [entityAId, entityBId].sort((x, y) => x - y);
  const { rows } = await pool.query(
    `INSERT INTO entity_pairs (entity_a_id, entity_b_id)
     VALUES ($1, $2)
     RETURNING id, entity_a_id, entity_b_id, is_active`,
    [lowId, highId]
  );
  return rows[0];
}

async function deleteEntityPair(id) {
  await pool.query('DELETE FROM entity_pairs WHERE id = $1', [id]);
}

async function ensureGame(roomCode) {
  const { rows } = await pool.query(
    'INSERT INTO games (room_code) VALUES ($1) RETURNING id',
    [roomCode]
  );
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
  await pool.query(
    `INSERT INTO game_rounds
      (game_id, round_number, entity_pair_id, player_count, blacksheep_nickname, eliminated_nickname, outcome)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [gameId, roundNumber, entityPairId, playerCount, blacksheepNickname, eliminatedNickname, outcome]
  );
}

async function upsertPlayerStats(nickname, { won, wasBlacksheep, blacksheepWon }) {
  await pool.query(
    `INSERT INTO players (nickname, games_played, games_won, times_as_blacksheep, blacksheep_wins)
     VALUES ($1, 1, $2, $3, $4)
     ON CONFLICT (nickname) DO UPDATE SET
       games_played = players.games_played + 1,
       games_won = players.games_won + $2,
       times_as_blacksheep = players.times_as_blacksheep + $3,
       blacksheep_wins = players.blacksheep_wins + $4`,
    [nickname, won ? 1 : 0, wasBlacksheep ? 1 : 0, wasBlacksheep && blacksheepWon ? 1 : 0]
  );
}

async function getLeaderboard(limit = 20) {
  const { rows } = await pool.query(
    `SELECT nickname, games_played, games_won, times_as_blacksheep, blacksheep_wins
     FROM players
     ORDER BY games_won DESC, games_played DESC
     LIMIT $1`,
    [limit]
  );
  return rows;
}

module.exports = {
  pool,
  getRandomEntityPair,
  getAllEntities,
  insertEntity,
  deleteEntity,
  getAllEntityPairs,
  insertEntityPair,
  deleteEntityPair,
  ensureGame,
  recordRound,
  upsertPlayerStats,
  getLeaderboard,
};

const { query, withTransaction } = require('../pool');
const { RANKED_SEASON_CTE } = require('../rankingQuery');
const { features } = require('../../config/features');
const { FeatureDisabledError } = require('../../shared/errors');

// สถิติผูกกับ "บัญชี + ฤดูกาล" ไม่ใช่ "ชื่อเล่น" อีกต่อไป (ดูเหตุผลเต็มใน profile-frames.sql)
// **guest เป็นแถวใน users (มี user_id) แล้ว — จึงกรองด้วย account_kind='member' ใน recordGameResults** (RK-12 · R-16 · T-1402):
// guest เล่นได้แต่ไม่มีแถวในตารางฤดูกาล จึงไม่ขึ้นตารางคะแนนและไม่ได้กรอบ top 3
// ต่างจากของเดิมตรงที่เมื่อก่อนเขียนสถิติ guest ลง DB แล้วค่อยลบทิ้งตอนปิด session ซึ่งไม่มีใครเคยอ่าน

async function currentSeasonId() {
  const { rows } = await query('SELECT id FROM seasons WHERE ended_at IS NULL LIMIT 1');
  return rows[0]?.id ?? null;
}

// บันทึกผลของเกมที่จบหนึ่งเกมให้สมาชิกทุกคนที่อยู่ในเกมนั้น — ทรานแซกชันเดียวทั้งก้อน
//
// สองตารางต้องเขียนพร้อมกันเสมอ (design.md §2.3 invariant ข้อ 1):
//   · season_game_results = แหล่งความจริง (log รายเกม · ตัวตัดเสมอ RK-2 อ่านจากนี่เท่านั้น)
//   · player_season_stats = read model ของมัน (games_played ต้องเท่ากับ count(*) ของ log เสมอ)
// ถ้าเขียนตัวใดตัวเดียวสำเร็จ อันดับที่แสดงจะมาจากยอดที่ผิด และ reached_at จับคู่กับ games_won ไม่ได้ (R-3)
//
// results = [{ userId, won, wasBlacksheep, blacksheepWon }] · แถวที่ userId เป็น null หรือบัญชีไม่ใช่ member (guest) ถูกข้าม
// gameId = games.id ของเกมนั้น (null ได้ — วันนี้ไม่ใช่ทุกโหมดที่เขียนแถวลง games)
//
// เล่นเกมจบ **ไม่ได้เหรียญ** (design.md CF-10/CF-11 · เคาะ 2026-11-25): ท่อเหรียญฟรีเหลือท่อเดียวคือ rewarded (`ad_reward`)
// ฟังก์ชันนี้จึงบันทึกแต่สถิติ ห้ามแตะ coin_transactions / users.coin_balance เด็ดขาด · ค่า `game_reward` คงอยู่ใน CHECK
// ของ coin_transactions.reason เพราะมีแถวเก่า แต่ **ห้ามเขียนใหม่**
// "เล่นจบ" และ "อยู่ในห้องตอนประกาศผล" เป็นหน้าที่ของผู้เรียก: ส่งมาเฉพาะคนที่อยู่ในเกมตอนจบรอบจริง
// เกมที่ถูกยกเลิกกลางคันต้องไม่เรียกฟังก์ชันนี้เลย
//
// คืน [{ userId, resultId }] — resultId = season_game_results.id ของแถวที่เพิ่งเขียน
// เรียงตาม userId ขึ้น **ไม่ใช่** ลำดับที่ผู้เรียกส่งมา (turnOrder) — ผู้เรียกต้องไม่พึ่งลำดับของผลลัพธ์ ให้จับคู่ด้วย userId
//
// เรียงตาม userId ก่อนเขียนเสมอ (Open Issue #35): สองเกมที่จบพร้อมกันและมีสมาชิกซ้ำกัน ≥2 คน ถ้าต่างเขียนตามลำดับ turnOrder
// ของตัวเอง ก็จะล็อกแถว player_season_stats ของ A→B กับ B→A สลับกัน แล้ว Postgres ตัดทรานแซกชันหนึ่งด้วย 40P01
// (โรลแบ็กทั้งก้อน → สถิติของเกมนั้นหายเงียบ ๆ เพราะ persistOutcome แค่ log) · ทุกทรานแซกชันล็อกตามลำดับเดียวกัน = ไม่มีวงรอ
// ห้ามเอาการเรียงนี้ออก และห้ามแตกเป็นหลายทรานแซกชัน (จะพัง invariant §2.3)
//
// ไม่มีฤดูกาลเปิดอยู่ = ยังไม่ถึงเวลาเก็บสถิติ (เช่นระหว่างสลับฤดูกาล) — คืน [] เงียบๆ ดีกว่าโยน error
// ใส่กลางเกมของผู้เล่น เพราะสถิติหายหนึ่งเกมเจ็บน้อยกว่าเกมพัง
async function recordGameResults(gameId, results) {
  // ด่านชั้นข้อมูล (design.md RM-4 ค · T-2718): seasonStats ปิด = ห้ามเขียน season_game_results / player_season_stats
  // ผู้เรียก (persistOutcome ของ 3 โหมด) ต้องข้ามเองก่อนถึงตรงนี้ — การถูกโยนคือสัญญาณว่ามีเส้นที่ลืม
  if (!features.seasonStats) throw new FeatureDisabledError();
  // userId เป็น BIGINT (pg อาจคืนเป็น string) — เทียบด้วย BigInt ไม่ใช่เทียบสตริง ไม่งั้น '10' < '9'
  const withAccount = results
    .filter((r) => r.userId)
    .sort((a, b) => {
      const x = BigInt(a.userId);
      const y = BigInt(b.userId);
      return x < y ? -1 : x > y ? 1 : 0;
    });
  if (withAccount.length === 0) return [];
  const seasonId = await currentSeasonId();
  if (!seasonId) return [];

  return withTransaction(async (client) => {
    // RK-12 / T-1402: "มี userId" ไม่ได้แปลว่าเป็นสมาชิก — ถามฐานว่าใครเป็น member (fail-closed: id ที่ไม่พบ = ไม่บันทึก)
    // อ่านในทรานแซกชันเดียวกับที่เขียน · ลำดับการเขียนยังเรียงตาม userId เหมือนเดิม (กัน deadlock)
    const { rows: memberRows } = await client.query(
      "SELECT id FROM users WHERE id = ANY($1::bigint[]) AND account_kind = 'member'",
      [withAccount.map((r) => String(r.userId))]
    );
    const memberIds = new Set(memberRows.map((r) => String(r.id)));
    const members = withAccount.filter((r) => memberIds.has(String(r.userId)));
    const written = [];
    for (const { userId, won, wasBlacksheep, blacksheepWon } of members) {
      const wonBs = Boolean(wasBlacksheep && blacksheepWon);
      const { rows } = await client.query(
        `INSERT INTO season_game_results (season_id, user_id, game_id, won, was_blacksheep, blacksheep_won)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id`,
        [seasonId, userId, gameId ?? null, Boolean(won), Boolean(wasBlacksheep), wonBs]
      );
      await client.query(
        `INSERT INTO player_season_stats
           (user_id, season_id, games_played, games_won, times_as_blacksheep, blacksheep_wins)
         VALUES ($1, $2, 1, $3, $4, $5)
         ON CONFLICT (user_id, season_id) DO UPDATE SET
           games_played        = player_season_stats.games_played + 1,
           games_won           = player_season_stats.games_won + $3,
           times_as_blacksheep = player_season_stats.times_as_blacksheep + $4,
           blacksheep_wins     = player_season_stats.blacksheep_wins + $5`,
        [userId, seasonId, won ? 1 : 0, wasBlacksheep ? 1 : 0, wonBs ? 1 : 0]
      );
      const resultId = rows[0].id;
      written.push({ userId, resultId });
    }
    return written;
  });
}

// ตารางคะแนนของฤดูกาลที่กำลังเดินอยู่ — ผูกกับบัญชี ไม่ใช่ชื่อเล่นที่พิมพ์ตอนเข้าห้อง
//
// หน้านี้เป็น **หน้าสาธารณะ** (guest เปิดดูได้โดยไม่ต้องล็อกอิน) — กฎที่ห้ามละเมิด (design.md §3.5 LB-1…LB-6):
//   1. ชื่อที่ส่งออกคือ `public_name` ที่ผู้ใช้ตั้งเอง **ห้ามเป็น `display_name`** ซึ่งเป็นชื่อจริงจาก Google · ห้ามมี email
//   2. อวาตาร์มีแค่ letter/preset — ไม่มี URL รูปจาก Google ในระบบให้รั่วอีก (AV-2) ด่าน viewerIsMember เดิมจึงถูกถอด (LB-6)
//      guest ยังเปิดดูตารางได้ตามเดิม ไม่ได้ถูกกันออกจากหน้านี้
// อันดับมาจาก db/rankingQuery.js ตัวเดียวกับที่ seasonRepository.rollover() ใช้แจกกรอบ (RK-4)
// ห้ามใส่ ORDER BY ของตัวเองซ้อนทับ — เรียงตาม r.rank ที่ CTE คำนวณมาแล้วเท่านั้น
async function findLeaderboard(limit = 20) {
  const seasonId = await currentSeasonId();
  if (!seasonId) return [];

  const { rows } = await query(
    `WITH ${RANKED_SEASON_CTE}
     SELECT r.rank          AS "rank",
            u.public_name  AS "publicName",
            u.avatar_kind  AS "avatarKind",
            u.avatar_ref   AS "avatarRef",
            u.equipped_frame_code AS "frameCode",
            s.games_played AS "gamesPlayed",
            s.games_won    AS "gamesWon",
            s.times_as_blacksheep AS "timesAsBlacksheep",
            s.blacksheep_wins     AS "blacksheepWins"
       FROM ranked r
       JOIN player_season_stats s ON s.user_id = r.user_id AND s.season_id = $1
       JOIN users u ON u.id = r.user_id
      ORDER BY r.rank
      LIMIT $2`,
    [seasonId, limit]
  );
  return rows;
}

module.exports = { recordGameResults, findLeaderboard, currentSeasonId };

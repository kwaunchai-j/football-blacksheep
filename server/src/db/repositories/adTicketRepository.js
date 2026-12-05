const { query } = require('../pool');

// ตั๋วดูโฆษณาแลกเหรียญ (ad_reward_tickets) — ticket = custom_data ที่ส่งไปกับ SSV (design.md AD-3)
// user_id ชี้แถวสมาชิกหรือ guest ก็ได้ (AD-13 · FK เดิมไม่ต้องแก้)
//
// ที่นี่ไม่มี "ขึ้นเงินตั๋ว" และไม่มีโควตารายวัน: เหรียญมาจาก SSV callback เท่านั้น (AD-2 · T-1603) และเพดานรายวันนับจากสมุดบัญชี
// (walletRepository.earnedFreeToday · §3.9) — ฟังก์ชัน claimTicket และตัวนับ 24 ชม. หมุนเดิมถอดแล้ว (T-1602 · CF-5)

async function insertTicket({ ticket, userId, provider, coins, ttlSeconds, ip, userAgent }) {
  const { rows } = await query(
    `INSERT INTO ad_reward_tickets (ticket, user_id, provider, coins, expires_at, ip, user_agent)
     VALUES ($1, $2, $3, $4, now() + ($5 * interval '1 second'), $6, $7)
     RETURNING id, ticket, coins, issued_at, expires_at`,
    [ticket, userId, provider, coins, ttlSeconds, ip || null, userAgent || null]
  );
  return rows[0];
}

// ตั๋วของเจ้าของเท่านั้น (เงื่อนไข user_id อยู่ใน WHERE) — ใช้ตอบ poll สถานะ
async function findTicket({ ticket, userId }) {
  const { rows } = await query(
    `SELECT id, ticket, coins, status, issued_at, expires_at, rewarded_at,
            expires_at <= now() AS expired
       FROM ad_reward_tickets
      WHERE ticket = $1 AND user_id = $2`,
    [ticket, userId]
  );
  return rows[0] || null;
}

// ใช้กับ cooldown เท่านั้น (AD_REWARD_COOLDOWN_SECONDS default 0 · AD-9)
async function secondsSinceLastReward(userId) {
  const { rows } = await query(
    `SELECT EXTRACT(EPOCH FROM (now() - max(rewarded_at)))::int AS seconds
       FROM ad_reward_tickets
      WHERE user_id = $1 AND status = 'rewarded'`,
    [userId]
  );
  return rows[0].seconds === null ? null : rows[0].seconds;
}

module.exports = { insertTicket, findTicket, secondsSinceLastReward };

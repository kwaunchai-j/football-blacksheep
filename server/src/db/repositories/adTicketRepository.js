const { query } = require('../pool');

// ตั๋วดูโฆษณาแลกเหรียญของ "สมาชิก" เท่านั้น (ตาราง ad_reward_tickets ผูก user_id NOT NULL)
// guest ไม่มีบัญชีจึงไม่มีแถวในตารางนี้ — ใช้บัตรผ่านในหน่วยความจำแทน ดู ads/guestPassStore.js

async function insertTicket({ ticket, userId, provider, coins, ttlSeconds, ip, userAgent }) {
  const { rows } = await query(
    `INSERT INTO ad_reward_tickets (ticket, user_id, provider, coins, expires_at, ip, user_agent)
     VALUES ($1, $2, $3, $4, now() + ($5 * interval '1 second'), $6, $7)
     RETURNING id, ticket, coins, issued_at, expires_at`,
    [ticket, userId, provider, coins, ttlSeconds, ip || null, userAgent || null]
  );
  return rows[0];
}

// ขึ้นเงินได้ครั้งเดียวจริงๆ แม้ยิงซ้อนกันสองคำขอ เพราะเงื่อนไข status = 'issued' อยู่ใน UPDATE เอง
// (ถ้าอ่านมาเช็คก่อนแล้วค่อย UPDATE จะมีช่องว่างให้สองคำขออ่านเจอ 'issued' พร้อมกัน)
//
// เงื่อนไขเวลาดูขั้นต่ำอยู่ใน WHERE ด้วย เพื่อไม่ให้ต้องกลับรายการทีหลังถ้าดูไม่ครบ —
// ตั๋วที่ยังไม่ครบเวลาจะไม่ถูกแตะเลย ผู้ใช้กดใหม่ได้เมื่อดูครบ
async function claimTicket({ ticket, userId, minWatchSeconds }) {
  const { rows } = await query(
    `UPDATE ad_reward_tickets
        SET status = 'rewarded', rewarded_at = now()
      WHERE ticket = $1
        AND user_id = $2
        AND status = 'issued'
        AND expires_at > now()
        AND issued_at <= now() - ($3 * interval '1 second')
      RETURNING id, ticket, coins, issued_at, rewarded_at`,
    [ticket, userId, minWatchSeconds]
  );
  return rows[0] || null;
}

// ใช้บอกสาเหตุที่ claim ไม่ผ่านให้ผู้ใช้เข้าใจ (หมดอายุ / ยังดูไม่ครบ / ขึ้นเงินไปแล้ว)
async function findTicket({ ticket, userId }) {
  const { rows } = await query(
    `SELECT id, ticket, coins, status, issued_at, expires_at, rewarded_at,
            expires_at <= now() AS expired,
            EXTRACT(EPOCH FROM (now() - issued_at))::int AS watched_seconds
       FROM ad_reward_tickets
      WHERE ticket = $1 AND user_id = $2`,
    [ticket, userId]
  );
  return rows[0] || null;
}

// โควตาเป็นหน้าต่างเลื่อน 24 ชั่วโมง ไม่ใช่ "ตั้งแต่เที่ยงคืน" — จงใจ เพราะเที่ยงคืนของใครยัง
// ไม่เคยถูกกำหนด (โซนเวลาเป็นกติกาธุรกิจที่ต้องให้คนตัดสิน) และหน้าต่างเลื่อนกันฟาร์มได้แน่นกว่า
async function countRewardedWithin(userId, windowSeconds) {
  const { rows } = await query(
    `SELECT count(*)::int AS count
       FROM ad_reward_tickets
      WHERE user_id = $1 AND status = 'rewarded' AND rewarded_at > now() - ($2 * interval '1 second')`,
    [userId, windowSeconds]
  );
  return rows[0].count;
}

async function secondsSinceLastReward(userId) {
  const { rows } = await query(
    `SELECT EXTRACT(EPOCH FROM (now() - max(rewarded_at)))::int AS seconds
       FROM ad_reward_tickets
      WHERE user_id = $1 AND status = 'rewarded'`,
    [userId]
  );
  return rows[0].seconds === null ? null : rows[0].seconds;
}

module.exports = { insertTicket, claimTicket, findTicket, countRewardedWithin, secondsSinceLastReward };

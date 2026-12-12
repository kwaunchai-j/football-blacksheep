const { query, withTransaction } = require('../pool');
const { applyDelta } = require('./walletRepository');
const { GameError, NotFoundError, ConflictError, FeatureDisabledError } = require('../../shared/errors');
const { features } = require('../../config/features');

// กรอบรูปโปรไฟล์: แคตตาล็อก + ความเป็นเจ้าของ + การซื้อด้วยเหรียญ
// เพิ่มกรอบใหม่ = INSERT แถวใน frames ไม่ต้องแตะโค้ดนี้เลย (ดู ตาราง frames ใน server/src/db/migrations/0001_baseline.sql — profile-frames.sql ย้ายไป migrations/legacy/ แล้ว ห้ามแก้)

// ทุกคอลัมน์ต้องนำหน้าด้วย f. — คิวรีด้านล่าง LEFT JOIN user_frames ที่มีคอลัมน์ชื่อ source เหมือนกัน
// ถ้าเขียน source เปล่าๆ Postgres ตอบ "column reference source is ambiguous" ทั้งคิวรีล้ม
const FRAME_COLUMNS = `f.code, f.name_th AS "nameTh", f.source, f.price_coins AS "priceCoins",
  f.rank_min AS "rankMin", f.rank_max AS "rankMax", f.asset_url AS "assetUrl"`;

// แคตตาล็อกทั้งหมด + ธงว่าผู้ใช้คนนี้เป็นเจ้าของกรอบไหนแล้วบ้าง
// userId เป็น null ได้ (ยังไม่ล็อกอิน) — ได้แคตตาล็อกเปล่าๆ ที่ owned เป็น false หมด
async function listWithOwnership(userId) {
  const { rows } = await query(
    `SELECT ${FRAME_COLUMNS},
            (uf.frame_code IS NOT NULL) AS owned,
            uf.source AS "ownedVia"
       FROM frames f
       LEFT JOIN user_frames uf ON uf.frame_code = f.code AND uf.user_id = $1
      WHERE f.is_active
      ORDER BY f.source, f.price_coins NULLS FIRST, f.code`,
    [userId || null]
  );
  return rows;
}

async function owns(userId, frameCode) {
  const { rows } = await query(
    'SELECT 1 FROM user_frames WHERE user_id = $1 AND frame_code = $2',
    [userId, frameCode]
  );
  return rows.length > 0;
}

// ซื้อกรอบด้วยเหรียญ — หักเหรียญกับบันทึกความเป็นเจ้าของอยู่ใน transaction เดียวกัน
// ถ้าอย่างใดอย่างหนึ่งล้ม ต้องไม่มีอะไรเกิดขึ้นเลย (เสียเหรียญแล้วไม่ได้กรอบ = เรื่องที่รับไม่ได้)
async function purchase(userId, frameCode) {
  if (!features.shop) throw new FeatureDisabledError(); // user_frames source='purchase' ต้องมี shop (RM-4 ค · RM-17)
  return withTransaction(async (client) => {
    // ล็อกแถวกรอบไว้ก่อน กันราคาถูกแก้กลางคัน (แอดมิน UPDATE ตอนนี้พอดี)
    const { rows } = await client.query(
      'SELECT code, source, price_coins, is_active FROM frames WHERE code = $1 FOR SHARE',
      [frameCode]
    );
    const frame = rows[0];
    if (!frame || !frame.is_active) throw new NotFoundError('ไม่พบกรอบนี้');
    if (frame.source !== 'coin') throw new GameError('กรอบนี้ซื้อด้วยเหรียญไม่ได้ ต้องได้จากอันดับตอนปิดฤดูกาล');

    // เช็คก่อนหักเหรียญ ไม่ใช่หลัง — ไม่งั้นคนที่กดซ้ำจะโดนหักเหรียญแล้วค่อยเจอ error
    const already = await client.query(
      'SELECT 1 FROM user_frames WHERE user_id = $1 AND frame_code = $2 FOR UPDATE',
      [userId, frameCode]
    );
    if (already.rows.length > 0) throw new ConflictError('คุณมีกรอบนี้อยู่แล้ว');

    // reference ต้องมี user_id ด้วย — unique index (reason, reference) เป็นของทั้งระบบ
    // ถ้าใช้ frame_code เปล่าๆ คนที่สองที่ซื้อกรอบเดิมจะได้ของฟรี (applyDelta มองว่าเป็นรายการซ้ำ)
    const { balance } = await applyDelta(client, {
      userId,
      amount: -frame.price_coins,
      reason: 'frame_purchase',
      reference: `user:${userId}:frame:${frameCode}`,
    });

    await client.query(
      `INSERT INTO user_frames (user_id, frame_code, source) VALUES ($1, $2, 'purchase')`,
      [userId, frameCode]
    );

    return { balance, frameCode, price: frame.price_coins };
  });
}

// แจกกรอบกิจกรรม (source='event' · design.md RM-17 · plan.md T-2715) — idempotent ด้วย PK (user_id, frame_code) · ไม่แตะเหรียญ
// SELECT จาก frames ที่ source='event' เท่านั้น: เส้นนี้แจกกรอบร้าน/อันดับไม่ได้ · บัญชีที่ปิด (is_active=false) ไม่ได้
// guest: ใส่กรอบให้ในทรานแซกชันเดียวกันถ้ายังไม่มีกรอบใส่อยู่ (guest เลือกเองไม่ได้ GA-4) · สมาชิกไม่ใส่ให้ (เลือกเอง)
// คืน { granted, newlyGranted, frameCode, equipped } — INSERT ... RETURNING frame_code: ได้แถวกลับ = เพิ่งได้ครั้งแรกในการเรียกนี้ (T-2722 · RM-17)
// (granted = newlyGranted เสมอ — คงชื่อเดิมให้ผู้เรียกเก่า) · ได้แล้วครั้งก่อน/ไม่มีกรอบนี้/บัญชีปิด = false และ frameCode = null
// ผู้เรียกที่จะแจ้งผู้เล่นต้องส่งหลังฟังก์ชันนี้คืนค่า (= หลัง COMMIT ของ withTransaction) เท่านั้น
async function grantEventFrame(userId, frameCode) {
  if (!features.betaFrame) throw new FeatureDisabledError(); // user_frames source='event' ต้องมี betaFrame (RM-4 ค)
  return withTransaction(async (client) => {
    const user = (await client.query('SELECT is_active FROM users WHERE id = $1 FOR UPDATE', [userId])).rows[0];
    if (!user?.is_active) return { granted: false, newlyGranted: false, frameCode: null, equipped: false };
    const inserted = await client.query(
      `INSERT INTO user_frames (user_id, frame_code, source)
       SELECT $1, f.code, 'event' FROM frames f WHERE f.code = $2 AND f.source = 'event'
       ON CONFLICT (user_id, frame_code) DO NOTHING
       RETURNING frame_code`,
      [userId, frameCode]
    );
    const equipped = await client.query(
      `UPDATE users SET equipped_frame_code = $2, updated_at = now()
        WHERE id = $1 AND account_kind = 'guest' AND equipped_frame_code IS NULL
          AND EXISTS (SELECT 1 FROM user_frames WHERE user_id = $1 AND frame_code = $2)`,
      [userId, frameCode]
    );
    const newlyGranted = inserted.rows.length === 1;
    return { granted: newlyGranted, newlyGranted, frameCode: newlyGranted ? inserted.rows[0].frame_code : null, equipped: equipped.rowCount === 1 };
  });
}

module.exports = { listWithOwnership, owns, purchase, grantEventFrame };

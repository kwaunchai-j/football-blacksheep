const { query, withTransaction } = require('../pool');
const { applyDelta } = require('./walletRepository');
const { NotFoundError, ConflictError, ValidationError, ForbiddenError, FeatureDisabledError } = require('../../shared/errors');
const { features } = require('../../config/features');
const { isMember } = require('../../auth/membership');

// ของที่ซื้อด้วยเหรียญที่ไม่ใช่กรอบ — item_catalog + user_items (design.md §2.4 · §3.8 IT-1…IT-7)
//
// รหัสของที่ระบบรู้จัก (แถวจริงอยู่ในฐาน — เพิ่มของใหม่ = INSERT แถว ไม่ต้อง deploy):
//   rename_card      การ์ดเปลี่ยนชื่อ · repeatable · กิน 1 ใบต่อการเปลี่ยนชื่อครั้งที่ 2 เป็นต้นไป (IT-5) · **ยังไม่มีแถว — ราคายังไม่เคาะ (UP-2)**
//   hard_mode_pass   โหมด hard ต่อครั้ง (ราคาอยู่ในแถวแคตตาล็อก — วันนี้ 5 · IT-9) · หักตอนเกมเริ่มจริง (ดู game/hardMode.js) — แถวนี้เป็น "ป้ายราคา" ไม่ได้ถือเป็น qty
//   hard_mode_unlock โหมด hard ถาวร 100 เหรียญ · repeatable=false · เจ้าของไม่ถูกหักต่อครั้งอีก (requirement.md F-10)
const ITEM = {
  RENAME_CARD: 'rename_card',
  HARD_MODE_PASS: 'hard_mode_pass',
  HARD_MODE_UNLOCK: 'hard_mode_unlock',
};

// ของที่เป็น "ป้ายราคา" เท่านั้น (มีแถวใน item_catalog เพื่อให้ hardMode.js#priceOf() อ่านราคาได้ ไม่ได้ตั้งใจให้
// ซื้อผ่าน endpoint นี้ตรง ๆ) — ShopModal.jsx ปิดปุ่มซื้อไว้แล้วฝั่ง client แต่ฝั่ง server ไม่เคยกันเลย
// (review.md Open Issue #28 — ตรวจโค้ดแล้วยืนยัน: ยิง POST ตรงหักเหรียญได้จริง ได้ qty ที่ไม่มีอะไรอ่านเลย)
const PRICE_TAG_ONLY = new Set([ITEM.HARD_MODE_PASS]);

// แคตตาล็อกที่เปิดขาย + จำนวนที่ผู้เรียกถืออยู่ (userId เป็น null = guest → owned = 0 ทุกชิ้น)
// หมวดของเกมทายนักเตะบนหัว (headsup_cat_*) ไม่แสดงในร้านนี้ — ขายในหน้าเลือกหมวดของเกมเอง (headsupRepository)
async function listCatalog(userId = null) {
  const { rows } = await query(
    `SELECT c.code, c.name_th AS "nameTh", c.price_coins AS "priceCoins", c.repeatable,
            COALESCE(u.qty, 0)::int AS "ownedQty"
       FROM item_catalog c
       LEFT JOIN user_items u ON u.item_code = c.code AND u.user_id = $1
      WHERE c.is_active AND left(c.code, 12) <> 'headsup_cat_'
      ORDER BY c.price_coins, c.code`,
    [userId]
  );
  return rows;
}

async function ownedQty(userId, code, client = { query }) {
  const { rows } = await client.query('SELECT qty FROM user_items WHERE user_id = $1 AND item_code = $2', [userId, code]);
  return rows[0]?.qty ?? 0;
}

// ซื้อ 1 ชิ้น — หักเหรียญ + เพิ่ม qty ในทรานแซกชันเดียว (IT-2) · idempotencyKey จาก header Idempotency-Key (IT-3)
// reference = 'user:<id>:item:<key>' — ต้องมี user id นำหน้าเสมอ เพราะ unique index (reason, reference) ใน
// applyDelta() เป็นของ "ทั้งระบบ" ไม่ได้กรอง user_id (ตรวจโค้ดจริงยืนยันแล้ว — walletRepository.js:20-27)
// **ของเดิมใช้ 'item:<key>' เฉย ๆ ซึ่งเป็นช่องโหว่**: ถ้าผู้ใช้สองคนส่ง Idempotency-Key ค่าเดียวกันโดยบังเอิญ
// หรือคนหนึ่งเดา/ลอกค่าของอีกคน คนที่สองจะได้ balance_after ของคนแรกกลับมาในคำตอบ (ข้อมูลรั่วข้ามบัญชี
// review.md Open Issue #27 — ตรวจโค้ดแล้วยืนยัน ไม่ใช่แค่ทฤษฎี) การไม่ใส่ user id เดิมตั้งใจไว้เพื่อให้
// ซื้อของ repeatable ซ้ำได้โดยไม่ชนตัวเอง (ทุกครั้งได้ key ใหม่จาก client อยู่แล้ว) — คงพฤติกรรมนั้นไว้ได้
// แค่เติม user id นำหน้า ไม่ต้องเปลี่ยนอย่างอื่น (design.md R-5 · บั๊ก #21 คลาสเดียวกัน แต่คนละจุด)
// กดซ้ำด้วย key เดิม (ของ user เดียวกัน) → applyDelta คืน applied=false → ไม่เพิ่ม qty และไม่หักซ้ำ คืนยอดเดิม (replayed=true)
function itemReference(userId, idempotencyKey) {
  return `user:${userId}:item:${idempotencyKey}`;
}
async function purchase(userId, code, idempotencyKey) {
  if (!features.shop) throw new FeatureDisabledError(); // ห้ามเขียน user_items เมื่อร้านปิด (RM-4 ค)
  if (!idempotencyKey) throw new ValidationError('ต้องมี header Idempotency-Key');
  if (PRICE_TAG_ONLY.has(code)) throw new ValidationError('สินค้านี้ไม่ได้ขายแยก — ราคาถูกหักอัตโนมัติตอนใช้งานจริง');
  return withTransaction(async (client) => {
    const { rows } = await client.query(
      'SELECT code, name_th, price_coins, repeatable, is_active, guest_allowed FROM item_catalog WHERE code = $1 FOR SHARE',
      [code]
    );
    const item = rows[0];
    if (!item || !item.is_active) throw new NotFoundError('ไม่พบสินค้านี้');

    const buyer = await client.query('SELECT account_kind FROM users WHERE id = $1 FOR UPDATE', [userId]);
    // key เดิมยิงซ้ำ (กดสองครั้ง/เน็ตกระตุกแล้ว retry) = คำขอเดิม ต้องตอบเหมือนครั้งแรก ไม่ใช่ 409 "มีแล้ว" — เช็คก่อนด่านอื่นทุกด่าน
    const reference = itemReference(userId, idempotencyKey);
    const replay = await client.query(
      'SELECT balance_after FROM coin_transactions WHERE reason = $1 AND reference = $2 AND user_id = $3',
      ['item_purchase', reference, userId]
    );
    if (replay.rows.length > 0) {
      return { balance: replay.rows[0].balance_after, code, price: item.price_coins, ownedQty: await ownedQty(userId, code, client), replayed: true };
    }
    // IT-8 (GA-4 · T-1402): ผู้ที่ไม่ใช่สมาชิกซื้อได้เฉพาะแถวที่ guest_allowed = true (วันนี้ headsup_cat_* · hard_mode_pass)
    // · fail-closed: เช็ก "เป็น member" จากแถวที่ล็อกแล้ว · มาก่อน 409/402 และก่อนหักเหรียญ ไม่มีผลข้างเคียง
    // (อยู่หลังด่าน replay: คำขอซ้ำด้วย key เดิมที่เคยหักสำเร็จแล้วต้องตอบเหมือนครั้งแรก — คำขอใหม่ถูกด่านนี้เสมอ)
    if (!isMember(buyer.rows[0]) && item.guest_allowed !== true) {
      throw new ForbiddenError('บัญชีผู้เล่นชั่วคราว (guest) ซื้อสินค้านี้ไม่ได้ — สมัครสมาชิกก่อน');
    }
    // ต้องเช็ค "มีแล้ว" ของ non-repeatable ก่อนหัก ไม่งั้นคนกดซื้อซ้ำด้วย key ใหม่โดนหักแล้วค่อยเจอ 409
    if (!item.repeatable && (await ownedQty(userId, code, client)) > 0) {
      throw new ConflictError('คุณมีสิ่งนี้อยู่แล้ว');
    }

    const { balance, applied } = await applyDelta(client, {
      userId,
      amount: -item.price_coins,
      reason: 'item_purchase',
      reference,
    });
    if (!applied) {
      return { balance, code, price: item.price_coins, ownedQty: await ownedQty(userId, code, client), replayed: true };
    }

    const upsert = await client.query(
      `INSERT INTO user_items (user_id, item_code, qty) VALUES ($1, $2, 1)
       ON CONFLICT (user_id, item_code) DO UPDATE SET qty = user_items.qty + 1, updated_at = now()
       RETURNING qty`,
      [userId, code]
    );
    return { balance, code, price: item.price_coins, ownedQty: upsert.rows[0].qty, replayed: false };
  });
}

// ใช้ของ 1 ชิ้น — ลด qty แบบมีเงื่อนไข (IT-4): UPDATE ... WHERE qty > 0 แล้วดูจำนวนแถว ห้ามอ่านแล้วเขียน
// ไม่แตะเหรียญ จึงไม่มีบรรทัดใน coin_transactions · คืน true เมื่อใช้ได้ / false เมื่อไม่มีของ
async function consumeOne(userId, code, client = { query }) {
  // ร้านปิด = ไม่เขียน user_items · คืน false เหมือน "ไม่มีของ" → ตั้งชื่อครั้งที่สองได้ 402 ตาม IT-5 (RM-10 · ตั้งได้ครั้งเดียวในช่วง beta)
  if (!features.shop) return false;
  const result = await client.query(
    `UPDATE user_items SET qty = qty - 1, updated_at = now()
      WHERE user_id = $1 AND item_code = $2 AND qty > 0`,
    [userId, code]
  );
  return result.rowCount === 1;
}

// guest ซื้อ/จ่ายแถวนี้ได้ไหม (IT-8) — แถวไม่มี/ปิดอยู่ = false (fail-closed)
async function guestAllowed(code, client = { query }) {
  const { rows } = await client.query('SELECT guest_allowed FROM item_catalog WHERE code = $1 AND is_active', [code]);
  return rows[0]?.guest_allowed === true;
}

async function priceOf(code, client = { query }) {
  const { rows } = await client.query('SELECT price_coins FROM item_catalog WHERE code = $1 AND is_active', [code]);
  return rows[0]?.price_coins ?? null;
}

module.exports = { ITEM, listCatalog, ownedQty, purchase, consumeOne, priceOf, guestAllowed };

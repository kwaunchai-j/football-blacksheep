const { query, withTransaction } = require('../pool');
const { NotFoundError, ConflictError, ForbiddenError } = require('../../shared/errors');
const { features } = require('../../config/features');

// เกม "ทายนักเตะบนหัว" — หมวดนักเตะ (design: 2026-11-24-headsup.sql)
//
// ราคาของหมวดที่เสียเหรียญอยู่ที่ item_catalog (code = 'headsup_cat_<code>') ที่เดียว — ตารางหมวดไม่มีคอลัมน์ราคา
// ผู้ใช้ปลดล็อคด้วยการซื้อผ่านระบบสินค้าเดิม (itemRepository.purchase) แล้วถือ user_items.qty > 0

const ITEM_PREFIX = 'headsup_cat_';
const itemCodeOf = (code) => `${ITEM_PREFIX}${code}`;

const CATEGORY_COLUMNS = `c.id, c.code, c.name_th AS "nameTh", c.subtitle, c.is_free AS "isFree", c.is_active AS "isActive",
  c.sort_order AS "sortOrder", c.kit_color AS "kitColor", c.trim_color AS "trimColor", c.skin_color AS "skinColor",
  c.hair_color AS "hairColor", c.hair_style AS "hairStyle", c.shirt_no AS "shirtNo"`;

// รายการหมวดที่เปิดอยู่สำหรับหน้าเลือกหมวด — userId = null (guest) → owned เฉพาะหมวดฟรี
// หมวดเสียเหรียญที่ยังไม่มีสินค้าขาย/ไม่มีนักเตะ ซ่อนไว้ ไม่ใช่โชว์แล้วกดซื้อไม่ได้/เล่นไม่ได้
// หมวดที่ยังไม่ได้ซื้ออยู่ในรายการด้วย owned=false ทั้ง beta และ full (ผู้ใช้ตัดสิน 2026-12-19 — แทน RM-19 ข้อ 1 ที่ซ่อนช่วง beta): แอปแสดงเป็นหมวดล็อก
// shop ปิด (beta) → priceCoins = null: ร้านยังไม่เปิด จึงไม่ส่งราคา · ด่านเล่นจริงอยู่ที่ drawDeck (403) ไม่ใช่ที่รายการนี้
async function listForPlayer(userId = null) {
  const { rows } = await query(
    `SELECT ${CATEGORY_COLUMNS},
            (SELECT count(*)::int FROM headsup_category_players p JOIN entities e ON e.id = p.entity_id
              WHERE p.category_id = c.id AND e.is_active) AS "playerCount",
            CASE WHEN $2::boolean THEN i.price_coins END AS "priceCoins",
            (c.is_free OR COALESCE(u.qty, 0) > 0) AS owned
       FROM headsup_categories c
       LEFT JOIN item_catalog i ON i.code = '${ITEM_PREFIX}' || c.code AND i.is_active
       LEFT JOIN user_items u ON u.item_code = '${ITEM_PREFIX}' || c.code AND u.user_id = $1
      WHERE c.is_active AND (c.is_free OR i.code IS NOT NULL)
      ORDER BY c.sort_order, c.id`,
    [userId, features.shop]
  );
  return rows.filter((r) => r.playerCount > 0);
}

// แจกชุดนักเตะสุ่มจากหมวดที่เลือก — ตรวจสิทธิ์ที่นี่เสมอ ไม่เชื่อ client ว่าปลดล็อคแล้ว
// (ถ้าเชื่อ ใครก็ยิง POST ตรงเอานักเตะของหมวดเสียเหรียญไปเล่นฟรี)
// validator รับครั้งละ 1 หมวด (ผู้ใช้ตัดสิน 2026-12-19) — SQL ยังรับเป็นอาร์เรย์ตามรูปเดิม · hint = ชื่อหมวดที่เลือก
async function drawDeck(userId, codes, count) {
  const unique = [...new Set(codes)];
  const found = await listForPlayer(userId);
  const byCode = new Map(found.map((c) => [c.code, c]));
  for (const code of unique) {
    const cat = byCode.get(code);
    if (!cat) throw new NotFoundError('ไม่พบหมวดที่เลือก');
    if (!cat.owned) throw new ForbiddenError(`ยังไม่ได้ปลดล็อคหมวด “${cat.nameTh}”`);
  }
  const { rows } = await query(
    `SELECT e.id, e.name_th AS "nameTh",
            (array_agg(c.name_th ORDER BY c.sort_order, c.id))[1] AS hint
       FROM entities e
       JOIN headsup_category_players p ON p.entity_id = e.id
       JOIN headsup_categories c ON c.id = p.category_id
      WHERE e.is_active AND c.is_active AND c.code = ANY($1::text[])
      GROUP BY e.id
      ORDER BY random()
      LIMIT $2`,
    [unique, count]
  );
  return rows;
}

// ----- แอดมิน -----

// itemActive = สินค้าของหมวดเปิดขายอยู่ (หน้าแอดมิน T-2407 ใช้บอกว่าผู้เล่นเห็นหมวดที่ต้องซื้อเป็นหมวดล็อกไหม — ตรงเงื่อนไขของ listForPlayer)
async function listForAdmin() {
  const { rows } = await query(
    `SELECT ${CATEGORY_COLUMNS},
            i.price_coins AS "priceCoins",
            COALESCE(i.is_active, false) AS "itemActive",
            COALESCE((SELECT array_agg(p.entity_id ORDER BY p.entity_id) FROM headsup_category_players p
                       WHERE p.category_id = c.id), '{}') AS "entityIds"
       FROM headsup_categories c
       LEFT JOIN item_catalog i ON i.code = '${ITEM_PREFIX}' || c.code
      ORDER BY c.sort_order, c.id`
  );
  return rows;
}

// หมวดที่เสียเหรียญ = แถว item_catalog ที่เปิดอยู่ · ฟรี = ปิดแถวนั้น (ไม่ลบ: user_items อ้างอยู่ และคนที่ซื้อไปแล้วต้องไม่เสียสิทธิ์
// ถ้าแอดมินเปิดเสียเหรียญใหม่ภายหลัง — ใครถือสิทธิ์เดิมยังถือต่อ)
async function syncItem(client, { code, nameTh, isFree, priceCoins }) {
  if (isFree) {
    await client.query('UPDATE item_catalog SET is_active = false WHERE code = $1', [itemCodeOf(code)]);
    return;
  }
  // guest_allowed = true เสมอสำหรับหมวด headsup_cat_* (IT-8 · UQ-12 · plan.md T-1503) — ค่าตั้งต้นของคอลัมน์คือ false
  // ถ้าไม่ใส่ หมวดที่แอดมินสร้างใหม่จะถูกด่าน guest_allowed ของ itemRepository.purchase ปฏิเสธ guest (403)
  await client.query(
    `INSERT INTO item_catalog (code, name_th, price_coins, repeatable, is_active, guest_allowed)
     VALUES ($1, $2, $3, false, true, true)
     ON CONFLICT (code) DO UPDATE SET name_th = EXCLUDED.name_th, price_coins = EXCLUDED.price_coins, is_active = true, guest_allowed = true`,
    [itemCodeOf(code), `หมวดทายนักเตะ: ${nameTh}`, priceCoins]
  );
}

async function replacePlayers(client, categoryId, entityIds) {
  await client.query('DELETE FROM headsup_category_players WHERE category_id = $1', [categoryId]);
  if (entityIds.length === 0) return;
  // เฉพาะ entity ที่มีจริงและเป็นนักเตะ — id ที่ไม่มี/ผิดประเภทถูกข้ามเงียบ ๆ ไม่ใช่ทำให้ทั้งหมวดล้ม
  await client.query(
    `INSERT INTO headsup_category_players (category_id, entity_id)
     SELECT $1, e.id FROM entities e WHERE e.id = ANY($2::int[]) AND e.entity_type = 'player'
     ON CONFLICT DO NOTHING`,
    [categoryId, entityIds]
  );
}

const WRITE_COLUMNS = ['code', 'nameTh', 'subtitle', 'isFree', 'isActive', 'sortOrder', 'kitColor', 'trimColor', 'skinColor', 'hairColor', 'hairStyle', 'shirtNo'];

async function create(data) {
  return withTransaction(async (client) => {
    const dup = await client.query('SELECT 1 FROM headsup_categories WHERE code = $1', [data.code]);
    if (dup.rows.length > 0) throw new ConflictError('รหัสหมวดนี้ถูกใช้แล้ว');
    const { rows } = await client.query(
      `INSERT INTO headsup_categories (code, name_th, subtitle, is_free, is_active, sort_order, kit_color, trim_color, skin_color, hair_color, hair_style, shirt_no)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
      WRITE_COLUMNS.map((k) => data[k])
    );
    await syncItem(client, data);
    await replacePlayers(client, rows[0].id, data.entityIds);
    return rows[0].id;
  });
}

// code เปลี่ยนไม่ได้หลังสร้าง — มันเป็นส่วนหนึ่งของรหัสสินค้าที่ user_items อ้างอยู่
async function update(id, data) {
  return withTransaction(async (client) => {
    const cur = await client.query('SELECT code FROM headsup_categories WHERE id = $1 FOR UPDATE', [id]);
    if (cur.rows.length === 0) throw new NotFoundError('ไม่พบหมวดนี้');
    const code = cur.rows[0].code;
    await client.query(
      `UPDATE headsup_categories SET name_th=$2, subtitle=$3, is_free=$4, is_active=$5, sort_order=$6,
              kit_color=$7, trim_color=$8, skin_color=$9, hair_color=$10, hair_style=$11, shirt_no=$12
        WHERE id = $1`,
      [id, data.nameTh, data.subtitle, data.isFree, data.isActive, data.sortOrder, data.kitColor, data.trimColor, data.skinColor, data.hairColor, data.hairStyle, data.shirtNo]
    );
    await syncItem(client, { ...data, code });
    if (data.entityIds) await replacePlayers(client, id, data.entityIds);
  });
}

async function remove(id) {
  return withTransaction(async (client) => {
    const cur = await client.query('SELECT code FROM headsup_categories WHERE id = $1 FOR UPDATE', [id]);
    if (cur.rows.length === 0) throw new NotFoundError('ไม่พบหมวดนี้');
    await client.query('UPDATE item_catalog SET is_active = false WHERE code = $1', [itemCodeOf(cur.rows[0].code)]);
    await client.query('DELETE FROM headsup_categories WHERE id = $1', [id]);
  });
}

module.exports = { ITEM_PREFIX, itemCodeOf, listForPlayer, drawDeck, listForAdmin, create, update, remove };

const { query } = require('../pool');

// บันทึกทุก callback ของ AdMob SSV (design.md §2.11 · AD-6) — รวมที่ถูกปฏิเสธ ไว้ไล่เคส "ดูจบแล้วไม่ได้เหรียญ"
// ไม่มี UNIQUE บน transaction_id โดยเจตนา: callback ซ้ำต้องได้แถวใหม่ ไม่ใช่ทำให้ INSERT ล้ม

// ลงแถวก่อนตัดสินทุกครั้ง ด้วยค่าที่ปลอดภัยที่สุดไว้ก่อน (signature_valid = false · invalid_signature)
// ถ้ากระบวนการตายระหว่างตรวจ แถวจะอ่านได้ว่า "ไม่ผ่าน" ไม่ใช่ "ผ่านแล้วค้าง" — ผู้ตัดสินค่อยเขียนทับเมื่อรู้ผลจริง
async function insertReceived({ transactionId, keyId, customData, adUnit }) {
  const { rows } = await query(
    `INSERT INTO ad_ssv_callbacks (transaction_id, key_id, custom_data, ad_unit, signature_valid, outcome)
     VALUES ($1, $2, $3, $4, false, 'invalid_signature')
     RETURNING id`,
    [transactionId, keyId, customData, adUnit]
  );
  return rows[0];
}

async function recordDecision(id, { signatureValid, outcome }) {
  await query('UPDATE ad_ssv_callbacks SET signature_valid = $2, outcome = $3 WHERE id = $1', [id, signatureValid, outcome]);
}

module.exports = { insertReceived, recordDecision };

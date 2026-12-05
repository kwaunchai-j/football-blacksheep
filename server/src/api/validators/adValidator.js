const { ValidationError } = require('../../shared/errors');
const { asTrimmedString } = require('./common');

// ตั๋วเป็น hex ที่ server ออกให้เอง (generateSecretToken) — ปฏิเสธรูปแบบอื่นตั้งแต่ประตูแรก
// จะได้ไม่เอาค่าที่ผู้ใช้แต่งเองไปยิงฐานข้อมูล/ค้นใน Map โดยไม่จำเป็น
const TICKET_PATTERN = /^[a-f0-9]{16,128}$/;

function parseTicket(body = {}) {
  const ticket = asTrimmedString(body.ticket);
  if (!TICKET_PATTERN.test(ticket)) throw new ValidationError('ตั๋วรับรางวัลไม่ถูกต้อง');
  return ticket;
}

// ค่าที่เก็บลง ad_ssv_callbacks มาจาก endpoint ที่ไม่มี auth (AD-6) — ตัดความยาวก่อน INSERT กันผู้โจมตียัดค่าใหญ่เติมตาราง
// (security.md เช็กลิสต์เฟส 16 ข้อ 3) · 256 เป็นเพดานที่ engineer เลือก: ticket ≤ 128 ตัว ส่วน id ของ AdMob สั้นกว่านั้นมาก
const SSV_LOG_VALUE_MAX = 256;

function safeDecode(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

// อ่านฟิลด์สำหรับ "บันทึก" เท่านั้น — ผ่อนปรนกว่าตัวตรวจลายเซ็นโดยเจตนา เพราะต้องลงแถวให้ได้แม้ query เพี้ยน
// ค่าจากที่นี่ห้ามใช้ตัดสินให้เหรียญ (ใช้เฉพาะ params ที่ผ่านตัวตรวจลายเซ็นแล้ว)
// ตัด NUL ทิ้ง: Postgres TEXT เก็บ \u0000 ไม่ได้ → INSERT ล้ม → 500 ที่ผู้โจมตีสั่งได้ด้วย %00
function extractSsvLogFields(rawQuery) {
  const fields = { transaction_id: null, key_id: null, custom_data: null, ad_unit: null };
  if (typeof rawQuery !== 'string') return { transactionId: null, keyId: null, customData: null, adUnit: null };
  for (const part of rawQuery.slice(0, 4096).split('&')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const name = safeDecode(part.slice(0, eq));
    if (name in fields && fields[name] === null) {
      fields[name] = safeDecode(part.slice(eq + 1)).replaceAll('\u0000', '').slice(0, SSV_LOG_VALUE_MAX);
    }
  }
  return { transactionId: fields.transaction_id, keyId: fields.key_id, customData: fields.custom_data, adUnit: fields.ad_unit };
}

module.exports = { parseTicket, extractSsvLogFields, SSV_LOG_VALUE_MAX };

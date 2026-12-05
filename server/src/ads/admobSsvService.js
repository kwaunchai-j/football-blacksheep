const adSsvCallbackRepository = require('../db/repositories/adSsvCallbackRepository');
const { verifySsvQuery } = require('./admobSsvVerifier');
const { extractSsvLogFields } = require('../api/validators/adValidator');
const logger = require('../shared/logger');

// ตัวประมวลผล callback ของ AdMob SSV (design.md AD-4…AD-7 · plan T-1601)
// ลำดับที่ห้ามสลับ: (1) ลงแถว ad_ssv_callbacks (2) ตรวจลายเซ็น (3) ตัดสิน
//
// ขอบเขต T-1601 = (1) + (2) · ส่วน (3) การจับคู่ตั๋ว/โควตา/ให้เหรียญเป็นของ T-1603 (ต้องมีโควตาจาก T-1602 ก่อน)
// จึงเหลือ "ตะเข็บ" decideVerifiedCallback ไว้ให้ T-1603 แทนที่ — ระหว่างนี้ไม่มีทางให้เหรียญเลย

// T-1603 แทนที่ฟังก์ชันนี้: รับ callback ที่ลายเซ็นผ่านแล้ว คืน outcome ใน
// 'credited' | 'duplicate' | 'unknown_ticket' | 'quota_full' | 'expired' (และต้องให้เหรียญในทรานแซกชันเดียวกับการตัดสิน)
// ค่าชั่วคราว 'unknown_ticket' = ยังไม่มีตัวจับคู่ตั๋ว จึงไม่มีตั๋วใบไหนถูกรับรู้ → ไม่ให้เหรียญ (ปลอดภัยไว้ก่อน)
// ผลข้างเคียงที่ QA/ops ต้องรู้: callback จริงที่ลายเซ็นถูกจะขึ้น 'unknown_ticket' จนกว่า T-1603 จะเสร็จ
// eslint-disable-next-line no-unused-vars
async function defaultDecideVerifiedCallback({ callbackId, params }) {
  return 'unknown_ticket';
}

const hooks = { decideVerifiedCallback: defaultDecideVerifiedCallback };

/**
 * @param {{ rawQuery: string }} input query ดิบตามที่ได้รับ
 * @returns {Promise<{ outcome: string }>}
 */
async function handleCallback({ rawQuery }) {
  // (1) ลงแถวก่อน — ถ้า INSERT ล้ม (ฐานล่ม) ปล่อย error ขึ้นไป → 5xx → AdMob ลองใหม่เอง
  const row = await adSsvCallbackRepository.insertReceived(extractSsvLogFields(rawQuery));

  // (2) ตรวจลายเซ็น — โยน error เฉพาะเมื่อดึง public key ไม่ได้ (server ล้มจริง) แถวที่ลงไว้ยังเป็น invalid_signature
  const verdict = await verifySsvQuery(rawQuery);
  if (verdict.valid !== true) {
    // log เหตุผลเท่านั้น ไม่ log query/ลายเซ็น
    logger.warn(`AdMob SSV callback ถูกปฏิเสธ (callback #${row.id}): ${verdict.reason}`);
    return { outcome: 'invalid_signature' };
  }

  // (3) ตัดสิน — ตะเข็บของ T-1603
  const outcome = await hooks.decideVerifiedCallback({ callbackId: row.id, params: verdict.params });
  await adSsvCallbackRepository.recordDecision(row.id, { signatureValid: true, outcome });
  return { outcome };
}

module.exports = { handleCallback, hooks };

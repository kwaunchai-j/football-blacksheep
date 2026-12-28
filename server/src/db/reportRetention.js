// กำหนดเก็บข้อความที่ถูกรายงาน (design.md MD-12 · T-1010) — ใช้ร่วมกันสองทาง:
// สคริปต์สั่งมือ server/scripts/reports-purge-context.js และตัวกวาดของ server (account/accountDeletion.js#maybeSweep)
//
// env REPORT_CONTEXT_RETENTION_DAYS: จำนวนเต็มบวก · ไม่ตั้ง/ว่าง = 90 · ค่าผิดรูป = **ไม่ล้าง** (ข้อความที่ล้างแล้วกู้ไม่ได้ จึงดังแทนเดา)
//   อ่านในไฟล์นี้เอง ไม่ผ่าน config/env.js
const reportRepository = require('./repositories/reportRepository');

const DEFAULT_RETENTION_DAYS = 90;
const MAX_RETENTION_DAYS = 1000000; // เพดานทางเทคนิค (~2,700 ปี): เกินนี้ now() − interval ตกนอกช่วง timestamptz ของ Postgres (4713 BC) · ไม่ใช่กติกาธุรกิจ

// คืนจำนวนวัน หรือโยน Error ภาษาไทยเมื่อผิดรูป — รับเฉพาะเลขจำนวนเต็มบวกล้วน ("0" "-1" "abc" "1.5" "5abc" " " ไม่ผ่าน)
function parseRetentionDays(value) {
  if (value === undefined || value === '') return DEFAULT_RETENTION_DAYS;
  const text = String(value);
  const days = /^[1-9]\d*$/.test(text) ? Number(text) : NaN;
  if (!Number.isSafeInteger(days) || days > MAX_RETENTION_DAYS) {
    throw new Error(`REPORT_CONTEXT_RETENTION_DAYS ต้องเป็นจำนวนเต็มตั้งแต่ 1 ถึง ${MAX_RETENTION_DAYS} (ได้รับ "${text}") — ไม่ได้ล้างอะไร`);
  }
  return days;
}

/** @returns {Promise<number>} จำนวนแถวที่ล้างข้อความ (ไม่ลบแถว) · `now` ใส่เพื่อเทสต์ขอบเกณฑ์เท่านั้น */
async function purgeExpiredReportText({ now = null } = {}) {
  const retentionDays = parseRetentionDays(process.env.REPORT_CONTEXT_RETENTION_DAYS);
  const { rows } = await reportRepository.purgeContext({ retentionDays, now });
  return rows;
}

module.exports = { parseRetentionDays, purgeExpiredReportText };

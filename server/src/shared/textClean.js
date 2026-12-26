// ตัดอักขระควบคุมที่ไม่มีความหมายในข้อความของผู้ใช้ออก — โดยเฉพาะ NUL (\u0000) ที่ Postgres ปฏิเสธในคอลัมน์ text (error 22021) แล้วทำให้เขียนฐานไม่ได้
// (review.md #124: คำใบ้ที่มี NUL ทำให้รายงานผู้เล่นคนนั้นไม่ได้ · `?q=%00` ฝั่งแอดมิน → 500)
// เก็บ tab / ขึ้นบรรทัดใหม่ไว้ (\t \n \r) — ตัดเฉพาะ C0 ที่เหลือกับ DEL เพื่อไม่เปลี่ยนข้อความปกติของผู้เล่น
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

function stripControlChars(text) {
  return String(text).replace(CONTROL_CHARS, '');
}

module.exports = { stripControlChars };

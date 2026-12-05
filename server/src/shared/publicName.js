// กติกาชื่อสาธารณะที่เป็น "สัญญา" (design.md §3.2) — ค่าเดียวกันนี้ถูกคัดลอกไว้ที่ client/src/publicName.js
// เพราะ client เป็น ESM ใน bundle ของ vite และ server เป็น CJS ไม่ได้แชร์ไฟล์กันตรง ๆ
// แก้ที่ไหนต้องแก้อีกที่ให้ตรง — เทสต์ tests/public-name.test.js เทียบสองไฟล์นี้ให้ (PN-11: client กับ server ต้องนับวิธีเดียวกัน)
const PUBLIC_NAME_MIN = 3;
const PUBLIC_NAME_MAX = 20;
// ไทย (U+0E00–U+0E7F) · a–z A–Z · 0–9 · _ · ความยาวนับ code point — ช่วงอักขระทั้งหมดอยู่ใน BMP จึง .length ก็ได้ (PN-11)
const PUBLIC_NAME_PATTERN = /^[\u0E00-\u0E7Fa-zA-Z0-9_]{3,20}$/;
// ชื่อที่ระบบออกให้ guest — สมาชิกตั้งรูปนี้ไม่ได้ (PN-5)
const GUEST_NAME_PATTERN = /^guest\d+$/i;

module.exports = { PUBLIC_NAME_MIN, PUBLIC_NAME_MAX, PUBLIC_NAME_PATTERN, GUEST_NAME_PATTERN };

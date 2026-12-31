// สำเนาของ server/src/shared/publicName.js (design §3.2 PN-1…PN-5 · PN-11) — client กับ server ต้องนับ/ตรวจวิธีเดียวกัน
// ใช้เพื่อบอกผู้ใช้ก่อนกดส่ง · คำตัดสินจริงอยู่ที่ server เสมอ (คำหยาบและชื่อซ้ำ server เป็นคนตัดสิน — 400/409 แสดงข้อความที่ server ส่งมา)
// เทสต์ (__tests__/public-name-test.ts) เทียบค่ากับไฟล์ฝั่ง server ให้
export const PUBLIC_NAME_MIN = 3;
export const PUBLIC_NAME_MAX = 20;
// ไทย (U+0E00–U+0E7F) · a–z A–Z · 0–9 · _ · ไม่มีช่องว่าง
export const PUBLIC_NAME_PATTERN = /^[฀-๿a-zA-Z0-9_]{3,20}$/;
// ชื่อที่ระบบออกให้ guest — ผู้เล่นตั้งรูปนี้เองไม่ได้ (PN-5)
export const GUEST_NAME_PATTERN = /^guest\d+$/i;

// นับ code point เหมือน server (PN-11) — "น้ำ" = 3 · ห้ามใช้ Intl.Segmenter
export function publicNameLength(name: string): number {
  return [...name].length;
}

// ข้อความเตือนของด่านที่เช็กได้ฝั่งนี้ · null = ผ่าน
export function publicNameProblem(raw: string): string | null {
  const value = raw.trim();
  const length = publicNameLength(value);
  if (length < PUBLIC_NAME_MIN || length > PUBLIC_NAME_MAX) {
    return `ชื่อต้องยาว ${PUBLIC_NAME_MIN}–${PUBLIC_NAME_MAX} ตัวอักษร (ตัวอักษรไทยนับสระและวรรณยุกต์ด้วย)`;
  }
  if (!PUBLIC_NAME_PATTERN.test(value)) return 'ใช้ได้แค่ตัวอักษรไทย อังกฤษ ตัวเลข และ _ (ไม่มีช่องว่าง)';
  if (GUEST_NAME_PATTERN.test(value)) return 'ชื่อแบบ guest ตามด้วยตัวเลข ระบบใช้ตั้งให้เอง กรุณาเลือกชื่ออื่น';
  return null;
}

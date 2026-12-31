// สำเนาของ server/src/shared/publicName.js — ต้องตรงกันทุกค่า (เทสต์ tests/public-name.test.js เทียบให้)
// client ใช้เพื่อบอกผู้ใช้ก่อนกดส่ง ส่วนคำตัดสินจริงอยู่ที่ server เสมอ
export const PUBLIC_NAME_MIN = 3;
export const PUBLIC_NAME_MAX = 20;
export const PUBLIC_NAME_PATTERN = /^[\u0E00-\u0E7Fa-zA-Z0-9_]{3,20}$/;
export const GUEST_NAME_PATTERN = /^guest\d+$/i;

// นับ code point เหมือน server (design.md PN-11) — "น้ำ" = 3 · ห้ามใช้ Intl.Segmenter
export function publicNameLength(name) {
  return [...String(name || '')].length;
}

// ข้อความเตือนฝั่ง client (ไม่รวมคำหยาบและชื่อซ้ำ — สองอย่างนั้น server ตัดสิน) · null = ผ่านด่านที่เช็คได้ที่นี่
export function publicNameProblem(name) {
  const value = String(name || '');
  const length = publicNameLength(value);
  if (length < PUBLIC_NAME_MIN || length > PUBLIC_NAME_MAX) {
    return `ชื่อต้องยาว ${PUBLIC_NAME_MIN}–${PUBLIC_NAME_MAX} ตัวอักษร (ตัวอักษรไทยนับสระและวรรณยุกต์ด้วย)`;
  }
  if (!PUBLIC_NAME_PATTERN.test(value)) return 'ใช้ได้แค่ตัวอักษรไทย อังกฤษ ตัวเลข และ _ (ไม่มีช่องว่าง)';
  if (GUEST_NAME_PATTERN.test(value)) return 'ชื่อแบบ guest ตามด้วยตัวเลข ระบบใช้ตั้งให้เอง กรุณาเลือกชื่ออื่น';
  return null;
}

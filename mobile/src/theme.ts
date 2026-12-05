// ธีม "มืด นุ่มตา" — ค่าชุดเดียวกับ client/src/theme.js (T-1203 ย้ายพื้นผิว · T-1205 ย้ายส่วนที่เหลือ)
// เจตนา: เน้นอ่านง่าย/กดง่ายก่อนความหวือหวา สีถูกใช้เพื่อ "บอกสถานะ" เท่านั้น ที่เลือกอยู่/ถูก/ผิด/ต้องสังเกต อย่างละสี ที่เหลือเป็นกลาง
// ไม่ย้าย antdTheme — เป็นของ antd บนเว็บ แอปไม่มี antd

// --- สีบอกสถานะ ---
export const ACCENT = '#d9714a'; // ส้มดินเผา — ปุ่มหลัก + สิ่งที่เลือกอยู่
export const SUCCESS = '#7fae78'; // เขียวมะกอก — ถูก/สำเร็จ
export const HIGHLIGHT = '#d6a44a'; // เหลืองมัสตาร์ด — เหรียญ/สิ่งที่ต้องสังเกต
export const INFO = '#6fa3bd'; // ฟ้าหม่น
export const DANGER = '#d4685c'; // แดงอิฐ — ผิด/ถูกจับได้
export const PLUM = '#b085a0'; // ม่วงพลัม

// --- พื้นผิว (ไล่จากล่างสุดขึ้นมา) ---
export const BG_BASE = '#17181c'; // พื้นหลังทั้งหน้า
export const SURFACE = '#22242b'; // การ์ด
export const SURFACE_ALT = '#2b2e36'; // แถบ/ช่องย่อยในการ์ด
export const BORDER = '#2f323a'; // เส้นขอบมาตรฐาน

// --- ตัวอักษร ---
export const INK = '#e9eaee'; // ข้อความหลัก
export const INK_MUTED = '#a0a4ae'; // คำอธิบาย
export const INK_SUBTLE = '#6f747f'; // ข้อความรอง/ป้ายกำกับ

// ตัวอักษรบนพื้นสีทึบ (ปุ่มหลัก/tag) — พื้น accent สว่างเกินกว่าจะใช้ตัวอักษรขาว
export const ON_SOLID = '#17181c';

// ฟอนต์: เว็บใช้ Kanit ผ่าน CSS stack · แอปยังไม่ฝังไฟล์ฟอนต์ (ต้องตัดสินใจเรื่อง expo-font/asset ในเฟสจอ) จึงใช้ฟอนต์ของระบบ
// (undefined = ค่า default ของ platform — ไทยแสดงได้ทั้ง iOS และ Android) · FONT_FAMILY_WEB คงชื่อ stack เดิมไว้อ้างอิง
export const FONT_FAMILY: string | undefined = undefined;
export const FONT_FAMILY_WEB = "'Kanit', 'Segoe UI', 'Noto Sans Thai', system-ui, sans-serif";

// สีสำหรับ avatar ผู้เล่นแต่ละคน สุ่มจากชื่อเล่นให้คงที่ (คนเดิมสีเดิมเสมอ)
export const AVATAR_PALETTE: readonly string[] = [ACCENT, SUCCESS, INFO, PLUM, HIGHLIGHT, '#b08a63', '#7fa39d', '#c08268'];

export function colorForName(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
}

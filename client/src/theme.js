import { theme as antdThemeApi } from 'antd';

// ธีม "มืด นุ่มตา" — เทาอมน้ำเงินเข้ม ตัดกับสีดินเผาอุ่นๆ
// เจตนา: เน้นอ่านง่าย/กดง่ายก่อนความหวือหวา สีถูกใช้เพื่อ "บอกสถานะ" เท่านั้น
// ไม่ใช่เพื่อประดับ — ที่เลือกอยู่/ถูก/ผิด/ต้องสังเกต อย่างละสี ที่เหลือเป็นกลางหมด
// (ธีมเดิมมืดเหมือนกันแต่เป็นนีออนจัดจ้าน + พื้นหลังไล่สีที่ขยับตลอดเวลา ตัดทิ้งทั้งชุด 2026-09-10)

// --- สีบอกสถานะ ---
// ทุกตัวถูกดันให้สว่างพอสำหรับพื้นมืด แต่ยังไม่ถึงขั้นเรืองแสง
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

export const FONT_FAMILY = "'Kanit', 'Segoe UI', 'Noto Sans Thai', system-ui, sans-serif";

// สีสำหรับ avatar ผู้เล่นแต่ละคน สุ่มจากชื่อเล่นให้คงที่ (คนเดิมสีเดิมเสมอ)
// ทุกตัวคุมความสว่างให้ใกล้กัน ตัวอักษรเข้มทับได้หมด ไม่มีตัวไหนแย่งสายตาไปจากปุ่มหลัก
export const AVATAR_PALETTE = [ACCENT, SUCCESS, INFO, PLUM, HIGHLIGHT, '#b08a63', '#7fa39d', '#c08268'];

export function colorForName(name) {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
}

export const antdTheme = {
  algorithm: antdThemeApi.darkAlgorithm,
  token: {
    colorPrimary: ACCENT,
    colorInfo: INFO,
    colorLink: ACCENT,
    colorError: DANGER,
    colorWarning: HIGHLIGHT,
    colorSuccess: SUCCESS,
    colorBgBase: BG_BASE,
    colorBgContainer: SURFACE,
    colorBgElevated: SURFACE_ALT,
    colorBgLayout: BG_BASE,
    colorText: INK,
    colorTextSecondary: INK_MUTED,
    colorTextTertiary: INK_SUBTLE,
    colorBorder: BORDER,
    colorBorderSecondary: BORDER,
    // ตัวอักษรบนพื้นสีทึบทุกชนิด — ค่า default เป็นขาว ซึ่งบน ACCENT ได้ contrast ไม่ถึงเกณฑ์
    colorTextLightSolid: ON_SOLID,
    borderRadius: 14,
    fontFamily: FONT_FAMILY,
  },
  components: {
    Button: {
      controlHeight: 46,
      fontWeight: 600,
      // เงาเรืองแสงของธีมเดิมถูกตัดทิ้ง — ปุ่มหลักเด่นด้วยสีทึบพอแล้ว
      primaryShadow: 'none',
      defaultShadow: 'none',
    },
    Card: {
      borderRadiusLG: 18,
    },
    Segmented: {
      itemSelectedBg: SURFACE_ALT,
      itemSelectedColor: INK,
    },
    Tag: {
      borderRadiusSM: 999,
    },
  },
};

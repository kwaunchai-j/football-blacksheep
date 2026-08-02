import { theme as antdThemeApi } from 'antd';

// ธีม "ปาร์ตี้นีออนมืด" — จอมืดแบบ Kahoot/Jackbox ตัดกับสีนีออนสด
export const NEON_GREEN = '#39ff88';
export const NEON_GOLD = '#ffd60a';
export const NEON_PINK = '#ff3d81';
export const NEON_PURPLE = '#a78bfa';
export const NEON_BLUE = '#38bdf8';

export const BG_BASE = '#0a0e1a';
export const BG_ELEVATED = '#151b2e';
export const BG_CARD = '#1a2138';

export const FONT_FAMILY = "'Kanit', 'Segoe UI', 'Noto Sans Thai', system-ui, sans-serif";

// สีสำหรับ avatar ผู้เล่นแต่ละคน สุ่มจากชื่อเล่นให้คงที่ (คนเดิมสีเดิมเสมอ)
export const AVATAR_PALETTE = [NEON_GREEN, NEON_GOLD, NEON_PINK, NEON_PURPLE, NEON_BLUE, '#fb923c', '#22d3ee', '#f472b6'];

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
    colorPrimary: NEON_GREEN,
    colorInfo: NEON_BLUE,
    colorLink: NEON_GREEN,
    colorError: NEON_PINK,
    colorWarning: NEON_GOLD,
    colorSuccess: NEON_GREEN,
    colorBgBase: BG_BASE,
    colorBgContainer: BG_CARD,
    colorBgElevated: BG_ELEVATED,
    colorBgLayout: BG_BASE,
    borderRadius: 18,
    fontFamily: FONT_FAMILY,
  },
  components: {
    Button: {
      controlHeight: 46,
      fontWeight: 600,
      primaryShadow: `0 0 0 1px ${NEON_GREEN}, 0 4px 20px -4px ${NEON_GREEN}`,
    },
    Card: {
      borderRadiusLG: 22,
    },
    Tag: {
      borderRadiusSM: 999,
    },
  },
};

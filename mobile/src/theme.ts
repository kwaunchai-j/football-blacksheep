// ฐานดีไซน์ของแอป (T-2802 · F-15 · MA-17) — ธีมสองชุด: dark (ดำ + ฟ้า) และ light (ขาว + ฟ้า)
// ค่าสี/ฟอนต์/ทรงมาจากแบบที่ผู้ใช้อนุมัติ 2026-12-08 (`uxui/redesign-v2.html` · UX-21 · UX-22 · UX-30) ไม่ใช่ค่าที่ FE คิดเอง
//
// กติกา (MA-17):
// - ทุกจอ/คอมโพเนนต์อ่านสีผ่าน `useTheme()` (src/useTheme.tsx) — **ห้ามใส่ค่าสีตรงนอกไฟล์นี้และ config/frames.ts** (เทสต์ theme-guard ตรวจ)
// - token สองชุดต้องมีคีย์เหมือนกันทุกตัว (เทสต์ theme-tokens ตรวจ) · ตัวหนังสือ/พื้น ≥ 4.5:1 ทั้งสองธีม · ขอบ control (edge) ≥ 3:1
// - เขียวใช้เฉพาะความหมายถูก/สำเร็จ (success) · สีกรอบรูปและกรอบ beta ไม่ขึ้นกับธีม (อยู่ใน config/frames.ts)
//
// ชื่อ token ตามแบบร่าง: bg=พื้นหน้าจอ · surface=พื้นการ์ด/แถบ (`--s`) · pitch=พื้นยกขึ้น/ที่เลือกอยู่/เส้นสนาม · line=เส้นแบ่งเบา
// edge=ขอบ control (เข้มกว่า line) · ink=ตัวหนังสือหลัก · muted=คำอธิบาย · primary=ฟ้าหลัก · onPrimary=ตัวหนังสือบนพื้นทึบ (primary/success/danger/warn)

export type ThemeName = 'dark' | 'light';
/** ค่าที่ผู้ใช้ตั้ง (MA-17): `system` ตามเครื่อง (ค่าตั้งต้น) · `light` · `dark` */
export type ThemePreference = 'system' | ThemeName;

export const THEME_PREFERENCES: readonly ThemePreference[] = ['system', 'light', 'dark'];
export const DEFAULT_THEME_PREFERENCE: ThemePreference = 'system';

export type ThemeColors = {
  bg: string;
  surface: string;
  pitch: string;
  line: string;
  edge: string;
  ink: string;
  muted: string;
  primary: string;
  onPrimary: string;
  success: string;
  danger: string;
  warn: string;
  /** ฉากมัวหลังกล่องยืนยัน (แบบร่าง `.shade` เหมือนกันทั้งสองธีม) */
  scrim: string;
};

export const dark: ThemeColors = {
  bg: '#06090F',
  surface: '#101826',
  pitch: '#17263D',
  line: '#1F2C42',
  edge: '#5A7499',
  ink: '#F2F6FF',
  muted: '#A8B6CD',
  primary: '#41B8FF',
  onPrimary: '#03121F',
  success: '#58D18B',
  danger: '#FF7584',
  warn: '#FFC95C',
  scrim: 'rgba(0, 0, 0, 0.66)',
};

export const light: ThemeColors = {
  bg: '#FFFFFF',
  surface: '#EEF4FC',
  pitch: '#E1ECFA',
  line: '#D4E1F2',
  edge: '#6E86A6',
  ink: '#0A1322',
  muted: '#47586F',
  primary: '#0862C9',
  onPrimary: '#FFFFFF',
  success: '#12733F',
  danger: '#BC2136',
  warn: '#855600',
  scrim: 'rgba(0, 0, 0, 0.66)',
};

export const themes: Readonly<Record<ThemeName, ThemeColors>> = { dark, light };

// ฟอนต์ (UX-22 · MA-17): Chakra Petch (ชื่อจอ ปุ่ม ตัวเลข) + Bai Jamjuree (คำอธิบาย) — สัญญาอนุญาต SIL OFL 1.1 ฝังในแอปได้
// ไฟล์อยู่ใน assets/fonts (ใบอนุญาต OFL-*.txt อยู่ข้างไฟล์) ฝังตอน build ด้วย config plugin `expo-font` (รายการไฟล์ใน app.config.ts `FONT_FILES`) — ไม่ดึงจากเน็ต
// ชื่อ family = ชื่อไฟล์ (= PostScript name) · แต่ละน้ำหนักเป็นคนละ family จึง**ไม่ใส่ fontWeight คู่กับฟอนต์เหล่านี้**
// ฟอนต์ไม่อยู่ในเครื่อง (ยังไม่ build dev client ใหม่) = ระบบใช้ฟอนต์ของเครื่องแทนเอง ไม่ค้างจอ
export const fonts = {
  displaySemiBold: 'ChakraPetch-SemiBold',
  displayBold: 'ChakraPetch-Bold',
  body: 'BaiJamjuree-Regular',
  bodyMedium: 'BaiJamjuree-Medium',
  bodySemiBold: 'BaiJamjuree-SemiBold',
} as const;
export type ThemeFonts = typeof fonts;

// ทรง (UX-22 · UX-30): มุม 4 · ปุ่ม/ช่องรหัส/แถบเลือกธีมเอียง 10° — ชั้นพื้นหลังเอียง ตัวหนังสือตั้งตรง · พื้นที่กดสูง ≥ 44
export const SHAPE = {
  radius: 4,
  skew: '-10deg',
  unskew: '10deg',
  /** พื้นที่กดต่ำสุด */
  minTouch: 44,
} as const;

export type Theme = { name: ThemeName; colors: ThemeColors; fonts: ThemeFonts };

export function makeTheme(name: ThemeName): Theme {
  return { name, colors: themes[name], fonts };
}

/** อ่านค่าธีมที่เก็บไว้ — ค่าอื่นนอกจาก 'system' | 'light' | 'dark' (ว่าง/เสีย/ผิดรูป) = 'system' */
export function parseThemePreference(raw: unknown): ThemePreference {
  return raw === 'light' || raw === 'dark' || raw === 'system' ? raw : DEFAULT_THEME_PREFERENCE;
}

/** ธีมที่ใช้จริง: 'light'/'dark' ชนะค่าเครื่อง · 'system' ตามเครื่อง (เครื่องบอกไม่ได้ = dark ซึ่งเป็นหน้าตาเดิมของแอป) */
export function resolveThemeName(preference: ThemePreference, device: string | null | undefined): ThemeName {
  if (preference === 'light' || preference === 'dark') return preference;
  return device === 'light' ? 'light' : 'dark';
}

// ---- สีที่ไม่ขึ้นกับธีม (ตั้งใจให้เหมือนกันทั้งสองธีม) ----
// สีพื้นอวาตาร์ผู้เล่น: สุ่มจากชื่อให้คงที่ (คนเดิมสีเดิมเสมอ · ค่าเดิมของแอปก่อน redesign — แบบที่อนุมัติยังไม่กำหนดชุดสีอวาตาร์)
// ตัวหนังสือบนพื้นเหล่านี้ใช้ AVATAR_INK ตายตัวทั้งสองธีม (พื้นอ่อนกลางอ่านด้วยตัวเข้มได้)
export const AVATAR_PALETTE: readonly string[] = ['#d9714a', '#7fae78', '#6fa3bd', '#b085a0', '#d6a44a', '#b08a63', '#7fa39d', '#c08268'];
export const AVATAR_INK = '#17181c';
// เหรียญอันดับ 1–3 (ทอง/เงิน/ทองแดง) — ตัวเลขบนเหรียญใช้ AVATAR_INK
export const MEDAL_COLORS: readonly string[] = ['#d6a44a', '#a0a4ae', '#b07a52'];

// ---- ภาพประจำหมวด Heads Up (ไม่ขึ้นกับธีม): สีเสื้อมาจากหมวดที่ server ส่ง · เส้นขอบใช้ AVATAR_INK · ที่เหลือใช้ค่านี้ ----
export const ART_LIGHT = '#FFFFFF';
/** แถบรองชื่อหมวดบนรูปที่ใส่เอง — ตัวขาวต้องอ่านออกแม้รูปข้างใต้ขาวล้วน */
export const ART_NAME_BAND = 'rgba(0, 0, 0, 0.6)';

const channels = (hex: string): number[] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** ผสมสี #rrggbb สองสี — t = 0 ได้ a · t = 1 ได้ b */
export function mixHex(a: string, b: string, t: number): string {
  const y = channels(b);
  return `#${channels(a).map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
}

const luminance = (hex: string): number => {
  const [r, g, b] = channels(hex).map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrastRatio = (a: string, b: string): number => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
/** สีตัวหนังสือ (ขาวหรือเข้ม) ที่อ่านชัดกว่าบนพื้นสีใดก็ได้ */
export const inkOn = (bg: string): string => (contrastRatio(ART_LIGHT, bg) >= contrastRatio(AVATAR_INK, bg) ? ART_LIGHT : AVATAR_INK);

export function colorForName(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
}

// ---- สีที่ไม่ขึ้นกับธีมอีกสองกลุ่ม (T-2803 · ไฟล์นี้เป็นที่เดียวที่เก็บค่าสี — เทสต์ theme-guard) ----
// แกะในภาพประจำโหมด (UX-29): ดำ/ขาวคือความหมายของเกม จึงตายตัวทั้งสองธีม · มีเส้นขอบสีตรงข้ามจึงเห็นได้ทุกพื้น (ค่าตามร่าง `sheep()` ใน redesign-v2.html)
export const SHEEP_COLORS = { black: '#0A1322', white: '#F2F6FF' } as const;

// ปุ่ม Sign in with Google (UX-25 · UX-30 · TP-2803 ข้อ 2) — ค่าตามคู่มือแบรนด์ Google ฉบับที่ตรวจ 2026-12-08
// https://developers.google.com/identity/branding-guidelines · Light: พื้น #FFFFFF เส้น #747775 (1px ด้านใน) ตัวหนังสือ #1F1F1F · Dark: พื้น #131314 เส้น #8E918F ตัวหนังสือ #E3E3E3
// โลโก้ G ต้องเป็นสี 4 สีมาตรฐานและอยู่บนพื้นขาว · ห้ามเปลี่ยนสี/ขนาดอัตราส่วนของ G
export const GOOGLE_BUTTON = {
  light: { fill: '#FFFFFF', stroke: '#747775', text: '#1F1F1F' },
  dark: { fill: '#131314', stroke: '#8E918F', text: '#E3E3E3' },
  logoBackground: '#FFFFFF',
  logo: { red: '#EA4335', blue: '#4285F4', yellow: '#FBBC05', green: '#34A853' },
} as const;

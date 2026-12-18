// สูตรกรอบรูปโปรไฟล์ — ย้ายจาก client/src/frames.js (CSS) มาเป็นข้อมูลที่ RN วาดได้ (T-1205 · MA-12)
// คีย์ = `frames.code` ในฐานข้อมูลชุดเดียวกัน (server/src/db/migrations/0001_baseline.sql · แถวที่ seed ไว้ทั้ง 11 code) — ห้ามตั้งชื่อเอง
// แถวใน DB ที่มี asset_url → <ProfileFrame assetUrl> วาดรูปนั้นทับแทนสูตรนี้ (เปลี่ยนกรอบเป็นรูปทีละใบได้โดยไม่แก้ไฟล์นี้)
// code ที่ไม่รู้จัก (แถวใหม่ที่ยังไม่มีสูตรและยังไม่มีรูป) → ไม่วาดกรอบ ไม่ใช่พัง · อวาตาร์ยังแสดงปกติ
//
// ที่นี่เป็น "หน้าตา" เท่านั้น — กรอบไหนใส่ได้/ซื้อได้/ราคาเท่าไรตัดสินที่ server (MA-13)

import type { FrameArtCode } from './frameArt';

// สีของกรอบรูป **ไม่ขึ้นกับธีม** (MA-17 · brief: "สีเดิมดีแล้ว") — ค่าเหมือนกันทั้ง dark และ light จึงเป็นค่าคงที่ของไฟล์นี้ ไม่ผ่าน useTheme()
// ไฟล์นี้ (กับ theme.ts) เป็นที่เดียวนอก token ที่ยกเว้นเทสต์ห้ามสีตรง — ค่าเดียวกับที่ใช้ก่อน redesign
const ACCENT = '#d9714a'; // ส้มดินเผา
const SUCCESS = '#7fae78'; // เขียวมะกอก
const HIGHLIGHT = '#d6a44a'; // เหลืองมัสตาร์ด
const INFO = '#6fa3bd'; // ฟ้าหม่น
const PLUM = '#b085a0'; // ม่วงพลัม
const INK = '#e9eaee'; // ขาวนวล (แถบขาวของกรอบ beta)
/** พื้นมืดที่ใช้ตัดขอบนอกกรอบและขอบป้าย — ตายตัวทั้งสองธีม */
export const FRAME_BASE = '#17181c';
/** พื้นป้ายตัวหนังสือบนกรอบ (แบบ B) */
export const FRAME_BADGE_BG = INK;
/** ตัวหนังสือบนป้ายกรอบ */
export const FRAME_BADGE_TEXT = '#17181c';

export type FrameSpec =
  | { kind: 'ring'; color: string; glowColor: null }
  | { kind: 'gradient'; from: string; to: string; glowColor: string }
  // ลายทางเฉียงขอบคม + ป้ายตัวหนังสือ (กรอบ beta · UX-1/UX-2 แบบ B) — ไม่มีแสงเรือง
  | { kind: 'stripes'; colors: readonly [string, string]; count: number; label: string; a11yLabel: string; glowColor: null }
  // กรอบแบบภาพมีเอฟเฟกต์ (ผู้ใช้เลือกแบบ 2026-12-19) — ชิ้นภาพและการขยับอยู่ที่ config/frameArt.ts
  | { kind: 'art'; art: FrameArtCode; glowColor: null };

const ring = (color: string): FrameSpec => ({ kind: 'ring', color, glowColor: null });
const art = (code: FrameArtCode): FrameSpec => ({ kind: 'art', art: code, glowColor: null });
const glow = (from: string, to: string, glowColor: string): FrameSpec => ({ kind: 'gradient', from, to, glowColor });

export const FRAME_STYLES: Readonly<Record<string, FrameSpec>> = {
  ring_bronze: ring('#b08a63'),
  ring_silver: ring('#9aa1ad'),
  ring_forest: ring(SUCCESS),
  glow_sunset: glow(ACCENT, '#d9a14a', ACCENT),
  glow_ocean: glow(INFO, '#6fbdae', INFO),
  aura_gold: glow(HIGHLIGHT, '#f0d391', HIGHLIGHT),
  aura_storm: art('aura_storm'), // พายุสายฟ้าคลั่ง
  trophy_golden_ball: art('trophy_golden_ball'), // ลูกหนังทองคำ
  trophy_silver_cup: art('trophy_silver_cup'), // ถ้วยเงินสามสี
  // กรอบรางวัลฤดูกาลชุดเก่า (top 10) — ปิดแจกแล้ว แต่คนที่เคยได้ยังใส่ได้ จึงต้องวาดต่อ
  champion_s: glow(HIGHLIGHT, ACCENT, HIGHLIGHT),
  top_ten_s: glow(PLUM, INFO, PLUM),
  // กรอบรางวัลฤดูกาลชุดใหม่ — อันดับ 1/2/3 คนละแบบ ทอง/เงิน/ทองแดง
  rank_1_s: glow('#f3d77a', HIGHLIGHT, HIGHLIGHT),
  rank_2_s: glow('#d7dbe3', '#9aa1ad', '#c3c8d2'),
  rank_3_s: glow('#c9986c', '#8f6a4a', '#b08a63'),
  // กรอบ beta (design §2.15 · RM-17 · T-2716) — **แบบ B ที่ผู้ใช้เลือก 2026-12-05**: ลายทางส้ม/ขาว 9 แถบ + ป้าย "BETA"
  // วาดด้วยโค้ดจนกว่าผู้ใช้ส่งรูปจริง (T-2717 → `frames.asset_url` มีค่าแล้ว ProfileFrame ใช้รูปแทนทั้งวงและป้าย) · รหัส beta_tester คงถาวร
  beta_tester: { kind: 'stripes', colors: [ACCENT, INK], count: 9, label: 'BETA', a11yLabel: 'กรอบ Beta Tester', glowColor: null },
};

// ความหนาของวงแหวนต้องโตตามขนาดอวาตาร์ (ไม่งั้นบน 28px หนาเท่ากับบน 96px) · ขั้นต่ำ 3px
export function frameRingWidth(size: number): number {
  return Math.max(3, Math.round(size * 0.09));
}

// ลายทาง: แถบ i (0…count-1) สลับสี colors[i % 2] ขอบคมโดยใส่สี+ตำแหน่งซ้ำที่รอยต่อ · เริ่มและจบด้วยสีแรก (count ต้องเป็นเลขคี่)
export function stripeStops(colors: readonly [string, string], count: number): { colors: string[]; locations: number[] } {
  const outColors: string[] = [];
  const locations: number[] = [];
  for (let i = 0; i < count; i++) {
    const color = colors[i % 2];
    outColors.push(color, color);
    locations.push(i / count, (i + 1) / count);
  }
  return { colors: outColors, locations };
}

// ป้ายตัวหนังสือใต้อวาตาร์ (UX-2): ตัวอักษร max(8, 11.5% ของอวาตาร์) · padding ซ้ายขวา max(3, 7%)
export type FrameBadge = { text: string; a11yLabel: string; fontSize: number; paddingHorizontal: number };

export function frameBadge(spec: Extract<FrameSpec, { kind: 'stripes' }>, size: number): FrameBadge {
  return {
    text: spec.label,
    a11yLabel: spec.a11yLabel,
    fontSize: Math.max(8, Math.round(size * 0.115)),
    paddingHorizontal: Math.max(3, Math.round(size * 0.07)),
  };
}

// ค่าที่ใช้วาด "วงแหวน" ที่ครอบอวาตาร์ — null เมื่อไม่ต้องวาด (ไม่มี code หรือไม่รู้จัก)
export type FrameRing = {
  width: number;
  /** มีค่า = วาดด้วย <FrameArt> แทนวงแหวน (colors ว่าง) */
  art: FrameArtCode | null;
  /** ≥ 2 สี · ถ้ามี `locations` ต้องยาวเท่ากัน */
  colors: string[];
  locations: number[] | null;
  badge: FrameBadge | null;
  glowColor: string | null;
  glowRadius: number;
  glowOpacity: number;
  /** เส้นขอบนอกสีพื้นหลัง ตัดวงแหวนออกจากพื้นการ์ดที่อาจสีใกล้กัน */
  borderColor: string;
};

function ringColors(spec: Exclude<FrameSpec, { kind: 'art' }>, size: number): Pick<FrameRing, 'colors' | 'locations' | 'badge'> {
  if (spec.kind === 'ring') return { colors: [spec.color, spec.color], locations: null, badge: null };
  if (spec.kind === 'gradient') return { colors: [spec.from, spec.to], locations: null, badge: null };
  return { ...stripeStops(spec.colors, spec.count), badge: frameBadge(spec, size) };
}

export function frameRing(code: string | null | undefined, size: number): FrameRing | null {
  if (!code || !Object.prototype.hasOwnProperty.call(FRAME_STYLES, code)) return null;
  const spec = FRAME_STYLES[code];
  const width = frameRingWidth(size);
  return {
    width,
    ...(spec.kind === 'art' ? { art: spec.art, colors: [], locations: null, badge: null } : { art: null, ...ringColors(spec, size) }),
    glowColor: spec.glowColor,
    glowRadius: width * 3,
    glowOpacity: 0x55 / 0xff, // เทียบเท่า `${glowColor}55` ของ CSS เดิม
    borderColor: FRAME_BASE,
  };
}

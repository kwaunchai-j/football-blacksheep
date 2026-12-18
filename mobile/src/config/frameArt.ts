// กรอบแบบภาพมีเอฟเฟกต์ (ผู้ใช้เลือกแบบ 2026-12-19) — ลำดับชิ้นภาพ + วิธีขยับของแต่ละชิ้น · ไม่มีสีในไฟล์นี้ สีอยู่ในภาพแล้ว
// ภาพและพิกัดมาจาก frameArtLayers.ts (สร้างจาก design/frames/source) · ตัววาดคือ components/FrameArt.tsx
// พิกัดเป็นหน่วยของกรอบ 240×240 · ศูนย์กลาง (120,120) · ช่องกลางสำหรับหน้าอวาตาร์รัศมี 64
import { FRAME_ART_LAYERS, type ArtPiece } from './frameArtLayers';

export type FrameArtCode = keyof typeof FRAME_ART_LAYERS;
export const ART_BOX = 240;
/** เส้นผ่านศูนย์กลางช่องกลาง (หน้าอวาตาร์รวมขอบ) */
export const ART_HOLE = 128;
/** อวาตาร์ตั้งแต่ขนาดนี้ขึ้นไปถึงจะขยับ (UX-6) — ในห้อง/รายการเป็นภาพนิ่ง ไม่ให้เครื่องหน่วงเมื่อคนเต็มห้อง */
export const ART_MOTION_MIN_SIZE = 72;

/** [ตำแหน่งในรอบ 0…1][] คู่กับ [ค่า][] — ยาวเท่ากัน เริ่ม 0 จบ 1 */
export type Track = readonly [readonly number[], readonly number[]];
export type Motion = {
  opacity?: Track;
  scale?: Track;
  /** องศา */
  rotate?: Track;
  /** หน่วยของกรอบ 240 */
  x?: Track;
  y?: Track;
};

// แกว่งนุ่มไป-กลับ a → b → a (ตัวขับ native รับได้แค่เส้นตรงต่อช่วง จึงสุ่มจุดจากโคไซน์)
const swing = (a: number, b: number): Track => {
  const n = 12;
  const at = Array.from({ length: n + 1 }, (_, i) => i / n);
  return [at, at.map((t) => a + ((b - a) * (1 - Math.cos(2 * Math.PI * t))) / 2)];
};

export const MOTIONS = {
  breathe: { opacity: swing(1, 0.55), scale: swing(1, 1.05) },
  pulse: { opacity: swing(1, 0.35) },
  spin: { rotate: [[0, 1], [0, 360]] },
  spinBack: { rotate: [[0, 1], [0, -360]] },
  sway: { rotate: swing(-3, 4) },
  flap: { rotate: swing(-3, 7) },
  // ไฟฟ้าแลบ: ติด-ริบ-ดับ · 1 ครั้งต่อรอบ (ไม่เกิน 3 ครั้ง/วินาที — UX-5)
  flicker: { opacity: [[0, 0.02, 0.14, 0.2, 0.33, 1], [0, 1, 0.75, 1, 0, 0]] },
  // ฟ้าผ่า: พุ่งออกแล้วคืนตัว + แสงวาบ
  strike: { scale: [[0, 0.06, 0.14, 0.2, 0.4, 1], [0.9, 1.22, 1.02, 1.08, 0.9, 0.9]] },
  flash: { opacity: [[0, 0.05, 0.3, 1], [0, 0.95, 0, 0]] },
  wave: { opacity: [[0, 0.05, 0.32, 1], [0, 0.8, 0, 0]], scale: [[0, 0.32, 1], [0.92, 1.42, 1.42]] },
  sparks: { opacity: [[0, 0.12, 1], [0, 1, 0]], scale: [[0, 1], [0.8, 1.1]] },
  twinkle: { opacity: [[0, 0.3, 0.6, 1], [0, 1, 0, 0]], scale: [[0, 0.3, 0.6, 1], [0.2, 1, 0.2, 0.2]] },
  fall: { opacity: [[0, 0.2, 0.7, 1], [0, 1, 1, 0]], y: [[0, 1], [-12, 22]] },
  spray: { opacity: [[0, 0.12, 0.6, 1], [0, 1, 0.8, 0]], scale: [[0, 0.6, 1], [0.35, 1, 1.2]] },
  roll: { x: [[0, 1], [-24, 24]] },
  rollBack: { x: [[0, 1], [24, -24]] },
} satisfies Record<string, Motion>;

export type ArtLayer = {
  id: string;
  piece: ArtPiece;
  motion?: keyof typeof MOTIONS;
  /** มิลลิวินาทีต่อรอบ */
  period?: number;
  /** เริ่มที่ส่วนไหนของรอบ 0…<1 */
  phase?: number;
  /** จุดหมุน/ขยาย (ก่อนเลื่อนด้วย at) · ไม่ใส่ = กลางกรอบ */
  origin?: readonly [number, number];
  /** เลื่อนชิ้นทั้งชิ้น */
  at?: readonly [number, number];
  zoom?: number;
  /** กลับซ้ายขวาของภาพชิ้นนี้ (at/origin เป็นพิกัดหลังกลับ) */
  flip?: boolean;
  /** วาดเฉพาะในวงกลมนี้ (ลายลูกบอลที่หมุน) — ภาพชิ้นนี้วางกลางที่ (120,120) แล้วย้ายมากลางวง */
  window?: { cx: number; cy: number; r: number; tilt: number };
};

const storm = FRAME_ART_LAYERS.aura_storm;
const ball = FRAME_ART_LAYERS.trophy_golden_ball;
const cup = FRAME_ART_LAYERS.trophy_silver_cup;

const CORNERS = [
  { piece: storm.burst1, at: [175.15, 64.85], phase: 0 },
  { piece: storm.burst2, at: [175.15, 175.15], phase: 0.965 },
  { piece: storm.burst3, at: [64.85, 175.15], phase: 0.98 },
  { piece: storm.burst4, at: [64.85, 64.85], phase: 0.95 },
] as const;

const twinkles = (piece: ArtPiece, spots: readonly (readonly [number, number, number])[]): ArtLayer[] =>
  spots.map(([x, y, r], i) => ({ id: `twinkle${i}`, piece, motion: 'twinkle', period: 2800, phase: (i * 0.27) % 1, at: [x - 120, y - 120], zoom: r / 12 }));

const confetti = (pieces: readonly ArtPiece[]): ArtLayer[] => pieces.map((piece, i) => ({ id: `confetti${i}`, piece, motion: 'fall', period: 4000, phase: i / 3 }));

const mirrored = (p: ArtPiece): ArtPiece => ({ ...p, x: ART_BOX - p.x - p.w });

export const FRAME_ART: Readonly<Record<FrameArtCode, { still: ArtPiece; stillSmall: ArtPiece; layers: readonly ArtLayer[] }>> = {
  aura_storm: {
    still: storm.still,
    stillSmall: storm.stillSmall,
    layers: [
      { id: 'aura', piece: storm.aura, motion: 'breathe', period: 2000 },
      { id: 'wave', piece: storm.wave, motion: 'wave', period: 4000 },
      { id: 'back', piece: storm.back },
      { id: 'surge1', piece: storm.surge1, motion: 'spin', period: 2200 },
      { id: 'surge2', piece: storm.surge2, motion: 'spinBack', period: 3400 },
      { id: 'arc00', piece: storm.arc00, motion: 'flicker', period: 1350, phase: 0 },
      { id: 'arc01', piece: storm.arc01, motion: 'flicker', period: 1350, phase: 0.17 },
      { id: 'arc10', piece: storm.arc10, motion: 'flicker', period: 1350, phase: 0.33 },
      { id: 'arc11', piece: storm.arc11, motion: 'flicker', period: 1350, phase: 0.5 },
      { id: 'arc20', piece: storm.arc20, motion: 'flicker', period: 1350, phase: 0.67 },
      { id: 'arc21', piece: storm.arc21, motion: 'flicker', period: 1350, phase: 0.83 },
      { id: 'sparks0', piece: storm.sparks0, motion: 'sparks', period: 2000, phase: 0 },
      { id: 'sparks1', piece: storm.sparks1, motion: 'sparks', period: 2000, phase: 0.5 },
      ...CORNERS.map((c, i): ArtLayer => ({ id: `burst${i}`, piece: c.piece, motion: 'strike', period: 4000, phase: c.phase, origin: c.at })),
      ...CORNERS.map((c, i): ArtLayer => ({ id: `flash${i}`, piece: storm.hot, motion: 'flash', period: 4000, phase: c.phase, at: [c.at[0] - 120, c.at[1] - 120] })),
    ],
  },
  trophy_golden_ball: {
    still: ball.still,
    stillSmall: ball.stillSmall,
    layers: [
      { id: 'aura', piece: ball.aura, motion: 'breathe', period: 2800 },
      { id: 'rays', piece: ball.rays, motion: 'spin', period: 48000 },
      { id: 'back', piece: ball.back },
      { id: 'shine', piece: ball.shine, motion: 'spin', period: 3600 },
      { id: 'wingL', piece: ball.wingL, motion: 'flap', period: 1800, origin: [106, 42] },
      { id: 'wingR', piece: mirrored(ball.wingL), flip: true, motion: 'flap', period: 1800, origin: [134, 42] },
      { id: 'front', piece: ball.front },
      { id: 'ballL', piece: ball.band, motion: 'roll', period: 3200, window: { cx: 33, cy: 78, r: 22.6, tilt: -15 } },
      { id: 'ballR', piece: ball.band, motion: 'rollBack', period: 3200, window: { cx: 207, cy: 78, r: 22.6, tilt: 15 } },
      { id: 'shade', piece: ball.shade },
      ...confetti([ball.conf0, ball.conf1, ball.conf2]),
      ...twinkles(ball.spark, [[24, 60, 10], [212, 56, 10], [120, 16, 11], [120, 206, 7]]),
    ],
  },
  trophy_silver_cup: {
    still: cup.still,
    stillSmall: cup.stillSmall,
    layers: [
      { id: 'aura', piece: cup.aura, motion: 'breathe', period: 2800 },
      { id: 'rays', piece: cup.rays, motion: 'spin', period: 48000 },
      { id: 'glow', piece: cup.glow, motion: 'pulse', period: 2200 },
      { id: 'back', piece: cup.back },
      { id: 'shine', piece: cup.shine, motion: 'spin', period: 3600 },
      ...([cup.tailL1, cup.tailL2, cup.tailL3] as const).map((piece, i): ArtLayer => ({ id: `tailL${i}`, piece, motion: 'sway', period: 5200, phase: 0.06 + i * 0.16, origin: [38, 122] })),
      ...([cup.tailR1, cup.tailR2, cup.tailR3] as const).map((piece, i): ArtLayer => ({ id: `tailR${i}`, piece, motion: 'sway', period: 5200, phase: 0.06 + i * 0.16, origin: [202, 122] })),
      { id: 'front', piece: cup.front },
      ...([cup.spray0, cup.spray1, cup.spray2] as const).map((piece, i): ArtLayer => ({ id: `spray${i}`, piece, motion: 'spray', period: 2400, phase: i / 3, origin: [120, 12] })),
      ...confetti([cup.conf0, cup.conf1, cup.conf2]),
      ...twinkles(cup.spark, [[86, 12, 9], [170, 70, 8], [66, 160, 8], [160, 220, 8]]),
    ],
  },
};

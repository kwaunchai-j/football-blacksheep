import { ACCENT, SUCCESS, HIGHLIGHT, INFO, PLUM, BG_BASE } from './theme';

// สูตรกรอบรูปโปรไฟล์แบบวาดด้วย CSS ล้วน — ไม่ต้องมีไฟล์รูป ไม่ต้องรอ art
//
// ตัวไหนที่แถวใน DB มี asset_url อยู่ <PlayerAvatar> จะวาดรูปนั้นทับแทนสูตรที่นี่ทันที
// จึงเอากรอบที่ออกแบบเองมาแทนทีละใบได้โดยไม่ต้องแก้ไฟล์นี้และไม่ต้อง deploy:
//   1. วางไฟล์ PNG พื้นโปร่งใส สี่เหลี่ยมจัตุรัส ที่ client/public/frames/<code>.png
//   2. UPDATE frames SET asset_url = '/frames/<code>.png' WHERE code = '<code>';
// รูปจะถูกวาดเต็มกรอบสี่เหลี่ยมที่ครอบอวาตาร์อยู่ ให้เว้นขอบในไฟล์เผื่อวงกลมของรูปตรงกลางไว้
//
// code ที่ไม่รู้จัก (แถวใหม่ที่ยังไม่มีสูตรและยังไม่มีไฟล์) จะไม่วาดกรอบเลย ไม่ใช่พัง

const RING = (color) => ({ ring: color, glowColor: null });
const GLOW = (from, to, glowColor) => ({ gradient: `linear-gradient(135deg, ${from}, ${to})`, glowColor });

export const FRAME_STYLES = {
  ring_bronze: RING('#b08a63'),
  ring_silver: RING('#9aa1ad'),
  ring_forest: RING(SUCCESS),
  glow_sunset: GLOW(ACCENT, '#d9a14a', ACCENT),
  glow_ocean: GLOW(INFO, '#6fbdae', INFO),
  aura_gold: GLOW(HIGHLIGHT, '#f0d391', HIGHLIGHT),
  // กรอบรางวัลฤดูกาลชุดเก่า (top 10) — ปิดแจกแล้ว 2026-09-12 แต่คนที่เคยได้ยังใส่ได้ จึงต้องวาดต่อ
  champion_s: GLOW(HIGHLIGHT, ACCENT, HIGHLIGHT),
  top_ten_s: GLOW(PLUM, INFO, PLUM),
  // กรอบรางวัลฤดูกาลชุดใหม่ — อันดับ 1/2/3 คนละแบบ (requirement.md F-7 · design.md §2.5) ทอง/เงิน/ทองแดง
  rank_1_s: GLOW('#f3d77a', HIGHLIGHT, HIGHLIGHT),
  rank_2_s: GLOW('#d7dbe3', '#9aa1ad', '#c3c8d2'),
  rank_3_s: GLOW('#c9986c', '#8f6a4a', '#b08a63'),
};

// ความหนาของวงแหวนต้องโตตามขนาดอวาตาร์ ไม่งั้นกรอบบนอวาตาร์ 28px หนาเท่ากับบน 96px
// ขั้นต่ำ 2px เพราะต่ำกว่านั้นมองไม่เห็นบนจอความละเอียดปกติ
export function frameRingWidth(size) {
  return Math.max(3, Math.round(size * 0.09));
}

// สไตล์ของ "วงแหวน" ที่ครอบอวาตาร์ — คืน null เมื่อไม่ต้องวาดอะไร
export function frameRingStyle(code, size) {
  const spec = FRAME_STYLES[code];
  if (!spec) return null;
  const width = frameRingWidth(size);
  return {
    padding: width,
    borderRadius: '50%',
    background: spec.gradient || spec.ring,
    boxShadow: spec.glowColor ? `0 0 ${width * 3}px ${spec.glowColor}55` : 'none',
    // เส้นขอบนอกสีพื้นหลัง ตัดวงแหวนออกจากพื้นการ์ดที่อาจสีใกล้กัน
    // (ช่องว่างด้าน "ใน" ระหว่างวงแหวนกับหน้าอวาตาร์อยู่ที่ face.boxShadow ใน PlayerAvatar)
    border: `1px solid ${BG_BASE}`,
  };
}

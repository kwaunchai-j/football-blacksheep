// โหมดปล่อยฝั่งแอป (design §3.17 RM-8) — ค่าตั้งต้นที่ปลอดภัยและตัวตรวจรูปคำตอบของ server
// การซ่อนในแอปเป็นแค่ UX · ด่านจริงคือฝั่ง server (RM-4) · **ห้ามฝังผลของ features เป็นค่าคงที่ในจอ** — อ่านจาก store เสมอ (RM-8)
import { FEATURE_KEYS, type AppConfig, type Features, type FeatureKey } from '../api/appConfig';

// ตารางเดียวกับ `beta` ใน server/src/config/features.js (RM-3) — "เรียกไม่สำเร็จ/ยังไม่ได้คำตอบ → ทำตัวเป็น beta" (ล้มไปทางปลอดภัย)
// เทสต์เทียบกับไฟล์ฝั่ง server ให้ (ถ้าฝั่ง server เพิ่ม/เปลี่ยนค่า beta เทสต์แดง)
export const BETA_FEATURES: Features = Object.freeze({
  economy: false,
  ads: false,
  iap: false,
  shop: false,
  hard: false,
  queueFee: false,
  guestUpgrade: false,
  seasonFrames: false,
  headsup: true, // RM-19: เปิดใน beta (หมวดที่ต้องซื้อแสดงแบบล็อก) — T-2106 มีจอจริงแล้ว · #87
  betaFrame: true,
  leaderboard: false,
  seasonStats: false,
  whoami: false, // RM-18 — ยังไม่มีคำตอบจาก server = ซ่อนโหมด "ใครคือใคร"
  whoamiWeb: false, // โหมดเดียวกันบนเว็บ (GAME_MODE_WHOAMI=web เปิดเฉพาะเว็บ)
});

export const FALLBACK_APP_CONFIG: AppConfig = Object.freeze({ releaseMode: 'beta', features: BETA_FEATURES });

// รูปคำตอบต้องครบและเป็น boolean ทุกคีย์ที่แอปรู้จัก — ขาด/ผิดชนิดหนึ่งคีย์ = ใช้ไม่ได้ทั้งก้อน (คืน null → ผู้เรียกถือเป็น "เรียกไม่สำเร็จ")
// คีย์เกินที่แอปไม่รู้จักถูกทิ้ง (server เพิ่มความสามารถใหม่ได้โดยแอปรุ่นเก่าไม่พัง)
export function parseAppConfig(raw: unknown): AppConfig | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { releaseMode, features } = raw as { releaseMode?: unknown; features?: unknown };
  if (releaseMode !== 'beta' && releaseMode !== 'full') return null;
  if (typeof features !== 'object' || features === null) return null;
  const out = {} as Record<FeatureKey, boolean>;
  for (const key of FEATURE_KEYS) {
    const value = (features as Record<string, unknown>)[key];
    if (typeof value !== 'boolean') return null;
    out[key] = value;
  }
  return { releaseMode, features: Object.freeze(out) };
}

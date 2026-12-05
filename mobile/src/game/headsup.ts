// เกม "ทายนักเตะบนหัว" — ส่วนที่ไม่ใช่ UI (ย้ายจาก client/src/headsup.js · T-1205)
// เล่นบนเครื่องเดียว ไม่มีห้อง/socket · การสุ่มชุดและตรวจสิทธิ์หมวดอยู่ที่ server (MA-13) — ที่นี่มีแค่ตัวเรียก API กับตัวแปลงสัญญาณเซ็นเซอร์
// ส่วนที่ย้ายมาไม่ได้: requestMotionAccess() ของเว็บ (DeviceOrientationEvent) — แอปใช้ expo-sensors (DeviceMotion) ในเฟสจอ ไม่ใช่งานของชั้นนี้
import type { ApiClient } from '../api/client';

export const TIME_OPTIONS = [30, 60, 90] as const;
export const DECK_SIZE = 60;

// รหัสสินค้าของหมวดที่เสียเหรียญ — ซื้อผ่านเส้นร้านค้า (Idempotency-Key ตามเดิม)
export const headsItemCode = (code: string): string => `headsup_cat_${code}`;

export type HeadsCategory = { code: string; owned: boolean; priceCoins?: number | null; [key: string]: unknown };

// หมวดที่เปิดอยู่ พร้อม owned (ปลดล็อคแล้วหรือฟรี) และ priceCoins ของหมวดที่เสียเหรียญ — ต้องมี Bearer (MA-11)
export const fetchHeadsCategories = (api: ApiClient) => api.get<{ categories: HeadsCategory[] }>('/api/headsup/categories');

// สุ่มชุดนักเตะ — server ตรวจสิทธิ์หมวดเอง (หมวดที่ยังไม่ปลดล็อค → 403)
export const fetchHeadsDeck = (api: ApiClient, categories: string[], count: number) =>
  api.post<Record<string, unknown>>('/api/headsup/deck', { categories, count });

// ---------- ตรวจการเอียง ----------
// ก้มหัว = ถูก (หน้าจอหันลงพื้น) · เงยหัว = ผ่าน (หน้าจอหันขึ้นฟ้า)
// ใช้ "ส่วนประกอบแนวดิ่งของแกน z ของเครื่อง" = cos(beta)·cos(gamma): +1 หน้าจอหงายขึ้นฟ้า · -1 คว่ำหน้าลง · 0 ตั้งตรง
// ไม่ขึ้นกับว่าถือเครื่องแนวตั้งหรือนอน และไม่ขึ้นกับทิศเข็มทิศ (alpha)
export function screenUpness(beta: unknown, gamma: unknown): number | null {
  if (typeof beta !== 'number' || typeof gamma !== 'number') return null;
  const b = (beta * Math.PI) / 180;
  const g = (gamma * Math.PI) / 180;
  return Math.cos(b) * Math.cos(g);
}

export type TiltDetectorOptions = {
  onHit: () => void;
  onPass: () => void;
  hitAt?: number;
  passAt?: number;
  rearmAt?: number;
};

// ยิง onHit/onPass ได้ก็ต่อเมื่อ "กลับมาตั้งตรงแล้ว" (armed) — กันหนึ่งการก้มนับซ้ำรัว ๆ ตอนเครื่องยังคว่ำอยู่
// เริ่มต้นไม่ armed: เริ่มเกมตอนเครื่องเอียงอยู่ต้องตั้งตรงก่อนถึงจะนับ ไม่ให้การ์ดใบแรกถูกข้ามเอง
export function createTiltDetector({ onHit, onPass, hitAt = -0.6, passAt = 0.6, rearmAt = 0.3 }: TiltDetectorOptions) {
  let armed = false;
  return {
    feed(upness: number | null | undefined): void {
      if (upness == null || Number.isNaN(upness)) return;
      if (armed) {
        if (upness <= hitAt) {
          armed = false;
          onHit();
        } else if (upness >= passAt) {
          armed = false;
          onPass();
        }
      } else if (Math.abs(upness) <= rearmAt) {
        armed = true;
      }
    },
  };
}

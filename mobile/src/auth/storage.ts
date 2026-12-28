// พื้นที่เก็บ key-value แบบ async ที่ชั้น session/pid ต้องการ — แยกเป็น interface เพื่อให้เทสต์ไม่ต้องพึ่ง native module
export type KeyValueStore = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
};

// คีย์ที่ใช้ — secure-store รับเฉพาะ [A-Za-z0-9._-]
export const MEMBER_TOKEN_KEY = 'futdiva.member_token';
export const GUEST_TOKEN_KEY = 'futdiva.guest_token';
export const PID_KEY = 'futdiva.pid';
// ห้องที่นั่งอยู่ + rejoinToken (MA-6 · B-1301) — AsyncStorage · หมดความหมายเมื่อห้องปิด/ออกจากห้อง/ออกจากระบบ
export const ROOM_SESSION_KEY = 'futdiva.room';
// ธีมที่ผู้ใช้เลือก 'system' | 'light' | 'dark' (T-2802 · MA-17) — AsyncStorage ตัวเดียวกับที่แอปใช้ ไม่ใช่ SecureStore (ไม่ใช่ความลับ) · **ไม่ส่งไป server**
export const THEME_PREFERENCE_KEY = 'futdiva.theme';
// device secret 256 บิตของ guest (GA-2) — AsyncStorage เท่านั้น ไม่ใช่ SecureStore (Keychain ของ iOS รอดหลังลบแอป ซึ่งผิดกติกา "ลบแอป = ได้ guest ใหม่")
export const GUEST_DEVICE_SECRET_KEY = 'futdiva.guest_device_secret';
// คำตอบของ "อายุ 13 ปีขึ้นไปหรือไม่" (F-18 ST-19 · PP-3) 'adult' | 'under' — อยู่ในเครื่อง/เบราว์เซอร์เท่านั้น ไม่ส่งไป server · ออกจากระบบไม่ล้าง
export const AGE_ANSWER_KEY = 'futdiva.age_answer';
// คำตอบล่าสุดของ GET /api/app/config (T-2707) — ไว้ใช้ตอนออฟไลน์เท่านั้น · ไม่ใช่ความลับ
// RM-8: แคชแยกตาม API_BASE_URL — สลับ profile/server แล้วต้องไม่หยิบคำตอบของอีก server มาใช้ (หนึ่ง key ต่อหนึ่ง server)
export const APP_CONFIG_CACHE_KEY = 'futdiva.app_config';
export const appConfigCacheKey = (apiBaseUrl: string) => `${APP_CONFIG_CACHE_KEY}@${apiBaseUrl.replace(/\/+$/, '')}`;

export function createMemoryStore(): KeyValueStore & { dump(): Record<string, string> } {
  const map = new Map<string, string>();
  return {
    getItem: async (key) => map.get(key) ?? null,
    setItem: async (key, value) => void map.set(key, value),
    removeItem: async (key) => void map.delete(key),
    dump: () => Object.fromEntries(map),
  };
}

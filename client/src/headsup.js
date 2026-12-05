// เกม "ทายนักเตะบนหัว" — ส่วนที่ไม่ใช่ UI: เรียก API · ตรวจการเอียงของเครื่อง · ตัวช่วยเล็กๆ
// เล่นบนเครื่องเดียว ไม่มีห้อง/socket (ดู server/src/db/migrations/2026-11-24-headsup.sql)

async function api(path, options) {
  const res = await fetch(`/api/headsup${path}`, {
    credentials: 'same-origin',
    headers: options?.body ? { 'Content-Type': 'application/json' } : undefined,
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'เกิดข้อผิดพลาด');
  return data;
}

// หมวดที่เปิดอยู่ พร้อม owned (ปลดล็อคแล้วหรือฟรี) และ priceCoins ของหมวดที่เสียเหรียญ
export const fetchHeadsCategories = () => api('/categories');
// สุ่มชุดนักเตะ — server ตรวจสิทธิ์หมวดเอง (หมวดที่ยังไม่ปลดล็อค → 403)
export const fetchHeadsDeck = (categories, count) => api('/deck', { method: 'POST', body: JSON.stringify({ categories, count }) });

// รหัสสินค้าของหมวดที่เสียเหรียญ — ซื้อผ่าน purchaseItem() ของ wallet.js (Idempotency-Key ตามเดิม)
export const headsItemCode = (code) => `headsup_cat_${code}`;

export const TIME_OPTIONS = [30, 60, 90];
export const DECK_SIZE = 60;

// ---------- ตรวจการเอียง ----------
// ก้มหัว = ถูก (หน้าจอหันลงพื้น) · เงยหัว = ผ่าน (หน้าจอหันขึ้นฟ้า)
//
// ใช้ "ส่วนประกอบแนวดิ่งของแกน z ของเครื่อง" = cos(beta)·cos(gamma): +1 เมื่อหน้าจอหงายขึ้นฟ้า · -1 เมื่อคว่ำหน้าลง · 0 เมื่อตั้งตรง
// ค่านี้ไม่ขึ้นกับว่าถือเครื่องแนวตั้งหรือนอน (หมุนจอ) และไม่ขึ้นกับทิศเข็มทิศ (alpha) — ต่างจากการอ่านแกนเดียว
// (beta หรือ gamma) ซึ่งสลับแกนกันเมื่อหมุนจอ และเครื่อง iOS/Android เครื่องหมายกลับกัน
export function screenUpness(beta, gamma) {
  if (typeof beta !== 'number' || typeof gamma !== 'number') return null;
  const b = (beta * Math.PI) / 180;
  const g = (gamma * Math.PI) / 180;
  return Math.cos(b) * Math.cos(g);
}

// ตัวตรวจจับ: ยิง onHit/onPass ได้ก็ต่อเมื่อ "กลับมาตั้งตรงแล้ว" (armed) — กันหนึ่งการก้มนับซ้ำรัว ๆ ตอนเครื่องยังคว่ำอยู่
// เริ่มต้นไม่ armed: ถ้าเริ่มเกมตอนเครื่องเอียงอยู่แล้ว ต้องตั้งตรงก่อนถึงจะนับ ไม่ให้การ์ดใบแรกถูกข้ามเอง
export function createTiltDetector({ onHit, onPass, hitAt = -0.6, passAt = 0.6, rearmAt = 0.3 }) {
  let armed = false;
  return {
    feed(upness) {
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

// iOS 13+ ต้องขออนุญาตเซ็นเซอร์ "จากการแตะของผู้ใช้" เท่านั้น — เรียกจาก onClick ของปุ่มเริ่ม
// คืน true = ใช้เซ็นเซอร์ได้ · false = ใช้ไม่ได้/ไม่อนุญาต (เกมยังเล่นได้ด้วยปุ่มบนจอ)
export async function requestMotionAccess() {
  if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) return false;
  const Orientation = /** @type {any} */ (window.DeviceOrientationEvent);
  if (typeof Orientation.requestPermission === 'function') {
    try {
      return (await Orientation.requestPermission()) === 'granted';
    } catch {
      return false;
    }
  }
  return true;
}

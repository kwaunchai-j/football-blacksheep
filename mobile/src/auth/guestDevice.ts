// device secret ของ guest (GA-2): สุ่ม 256 บิตครั้งแรกที่ต้องใช้ แล้วเก็บใน AsyncStorage (ไม่ใช่ SecureStore — เหตุผลที่ storage.ts)
// ส่งให้ POST /api/auth/guest { deviceSecret } เท่านั้น · server เก็บแค่ sha256
// **ห้ามลบ** แม้ login Google/Apple สำเร็จหรือล้ม — ชะตาข้อมูล guest ตอนอัปเกรดยังไม่มีใครตัดสิน (PQ-22 · T-2006) · signOut ก็ไม่ลบ ("กลับเข้า guest เดิม" ตาม GA-2)
import { GUEST_DEVICE_SECRET_KEY, type KeyValueStore } from './storage';

export type RandomBytes = (length: number) => Promise<Uint8Array> | Uint8Array;

export const DEVICE_SECRET_BYTES = 32; // 256 บิต
export const DEVICE_SECRET_PATTERN = /^[0-9a-f]{64}$/;

export function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

// เรียกพร้อมกันได้ผลเดียวกัน (จำ promise ต่อ store) · ค่าที่เก็บไว้ผิดรูปถือว่าเสีย สร้างใหม่
const inFlight = new WeakMap<KeyValueStore, Promise<string>>();

export function getOrCreateDeviceSecret(store: KeyValueStore, randomBytes: RandomBytes): Promise<string> {
  let p = inFlight.get(store);
  if (!p) {
    p = (async () => {
      const existing = await store.getItem(GUEST_DEVICE_SECRET_KEY);
      if (existing && DEVICE_SECRET_PATTERN.test(existing)) return existing;
      const secret = toHex(await randomBytes(DEVICE_SECRET_BYTES));
      if (!DEVICE_SECRET_PATTERN.test(secret)) throw new Error('สุ่ม device secret ไม่สำเร็จ');
      await store.setItem(GUEST_DEVICE_SECRET_KEY, secret);
      return secret;
    })();
    p.catch(() => inFlight.delete(store));
    inFlight.set(store, p);
  }
  return p;
}

/** "เริ่มเป็น guest ใหม่" จากหน้าบัญชีรอลบ (DL-7): สร้าง secret ใบใหม่โดยยังไม่ทับของเดิม — เก็บ (storeDeviceSecret) หลัง server สร้าง guest ใหม่สำเร็จแล้วเท่านั้น
 *  ล้มกลางทาง = secret เดิมยังอยู่ ผู้ใช้ยังยกเลิกการลบบัญชีเดิมได้ */
export async function newDeviceSecret(randomBytes: RandomBytes): Promise<string> {
  const secret = toHex(await randomBytes(DEVICE_SECRET_BYTES));
  if (!DEVICE_SECRET_PATTERN.test(secret)) throw new Error('สุ่ม device secret ไม่สำเร็จ');
  return secret;
}

export async function storeDeviceSecret(store: KeyValueStore, secret: string): Promise<void> {
  await store.setItem(GUEST_DEVICE_SECRET_KEY, secret);
  inFlight.set(store, Promise.resolve(secret));
}

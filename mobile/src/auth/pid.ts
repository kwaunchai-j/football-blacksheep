// `pid` = id ของ session สำหรับ reconnect grace (MA-6) — สร้างที่ client เก็บใน AsyncStorage (ไม่ใช่ secure store: ไม่ใช่ความลับ
// server broadcast pid ของทุกคนใน playerList · ความลับของการ rejoin คือ rejoinToken ที่ server ออกให้) · server รับยาวไม่เกิน MAX_PID_LENGTH
import { PID_KEY, type KeyValueStore } from './storage';

function generatePid(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (typeof c?.randomUUID === 'function') return c.randomUUID();
  // Hermes รุ่นที่ไม่มี crypto.randomUUID — ใช้ expo-crypto (CSPRNG ของระบบ) ไม่ใช้ Math.random · โหลดตอนจำเป็นเพื่อไม่แตะ native module ในเทสต์
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return (require('expo-crypto') as typeof import('expo-crypto')).randomUUID();
}

// เรียกพร้อมกันหลายที่ตอนเปิดแอปต้องได้ pid เดียวกัน — จำ promise ต่อ store
const inFlight = new WeakMap<KeyValueStore, Promise<string>>();

export function getOrCreatePid(store: KeyValueStore): Promise<string> {
  let p = inFlight.get(store);
  if (!p) {
    p = (async () => {
      const existing = await store.getItem(PID_KEY);
      if (existing) return existing;
      const pid = generatePid();
      await store.setItem(PID_KEY, pid);
      return pid;
    })();
    // ล้มเหลว (เขียนที่เก็บไม่ได้) ต้องลองใหม่ได้ ไม่จำความล้มเหลวไว้
    p.catch(() => inFlight.delete(store));
    inFlight.set(store, p);
  }
  return p;
}

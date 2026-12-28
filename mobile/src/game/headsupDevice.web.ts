// ชั้นเครื่องของ Heads Up บนเว็บ — หน้าตาเดียวกับ headsupDevice.ts
// expo-sensors บนเว็บไม่ส่งมุมของเครื่อง จึงอ่าน DeviceOrientationEvent เอง (beta/gamma เป็นองศา → screenUpness)
// ไม่มีเซ็นเซอร์ (คอมตั้งโต๊ะ) / ไม่ได้สิทธิ์ (Safari บน iOS) / ไม่ใช่ https = คืน null → จอบอกให้แตะปุ่ม ข้าม/ถูก (กติกาเดิม)
import { AppState } from 'react-native';

import { screenUpness } from './headsup';
import type { HeadsUpDevice } from './headsupDevice';

const KEEP_AWAKE_TAG = 'headsup';
/** รอค่าจากเซ็นเซอร์ครั้งแรกนานเท่านี้ — เบราว์เซอร์บนคอมมี DeviceOrientationEvent แต่ไม่เคยส่งค่า */
export const FIRST_READING_TIMEOUT_MS = 1_000;

type OrientationCtor = { requestPermission?: () => Promise<string> };
const orientationEvent = (): OrientationCtor | null =>
  (globalThis as { DeviceOrientationEvent?: OrientationCtor }).DeviceOrientationEvent ?? null;

// Safari บน iOS ยอมขอสิทธิ์เฉพาะตอนผู้ใช้กด — จอเรียก prepare() ในตัวกดปุ่มเริ่ม แล้ว startTilt ใช้คำตอบนั้น
let permission: Promise<boolean> | null = null;
let granted = false;

function askPermission(): Promise<boolean> {
  const ctor = orientationEvent();
  if (!ctor) return Promise.resolve(false);
  if (typeof ctor.requestPermission !== 'function') return Promise.resolve(true);
  return ctor.requestPermission().then(
    (answer) => answer === 'granted',
    () => false,
  );
}

export const headsUpDevice: HeadsUpDevice = {
  prepare() {
    if (granted) return;
    permission = askPermission().then((ok) => {
      granted = ok;
      return ok;
    });
  },
  async startTilt(onUpness) {
    if (!orientationEvent() || typeof window === 'undefined') return null;
    if (!(await (permission ?? askPermission()))) return null;
    return new Promise((resolve) => {
      let seen = false;
      const stop = () => window.removeEventListener('deviceorientation', listener);
      const listener = (e: Event) => {
        const { beta, gamma } = e as unknown as { beta: unknown; gamma: unknown };
        const upness = screenUpness(beta, gamma);
        if (upness === null) return;
        if (!seen) {
          seen = true;
          clearTimeout(timer);
          resolve(stop);
        }
        onUpness(upness);
      };
      const timer = setTimeout(() => {
        stop();
        resolve(null);
      }, FIRST_READING_TIMEOUT_MS);
      window.addEventListener('deviceorientation', listener);
    });
  },
  // เบราว์เซอร์ล็อกแนวจอไม่ได้นอกโหมดเต็มจอ — ปล่อยตามเครื่อง
  async lockLandscape() {},
  async lockPortrait() {},
  async keepAwake(on) {
    try {
      const KA = await import('expo-keep-awake');
      if (on) await KA.activateKeepAwakeAsync(KEEP_AWAKE_TAG);
      else await KA.deactivateKeepAwake(KEEP_AWAKE_TAG);
    } catch {
      // เบราว์เซอร์ไม่มี Wake Lock — ข้าม
    }
  },
  watchActive(onChange) {
    const sub = AppState.addEventListener('change', (s) => onChange(s === 'active'));
    return () => sub.remove();
  },
};

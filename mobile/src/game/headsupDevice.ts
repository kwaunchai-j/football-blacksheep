// ชั้นเครื่องของ Heads Up (RM-19 3.6 · MA-12 รับรอง `expo-sensors` `expo-screen-orientation` `expo-keep-awake`) — ห่อ native module ไว้ที่เดียว
// เพื่อให้จอทดสอบด้วยของปลอมได้ และ native ที่ไม่มี/ปฏิเสธสิทธิ์ไม่ทำให้จอพัง: ทุกทางล้ม = ข้ามเงียบ ๆ แล้วเล่นด้วยปุ่มแตะต่อได้ (B-904 · B-908)
// import แบบ dynamic: ไม่โหลด native module จนกว่าจะเข้าเล่นจริง (เทสต์/จออื่นไม่แตะ) · ต้อง build dev client ใหม่หลังเพิ่ม module ทั้งสาม (MA-12)
// ทุกอย่างที่นี่ลองบนเครื่องจริงเท่านั้น (T-2603): การเอียง · การล็อกแนวนอน/คืนแนวตั้ง · กันจอดับ · AppState
import { AppState } from 'react-native';

import { upnessFromRadians } from './headsup';

const KEEP_AWAKE_TAG = 'headsup';
const TILT_INTERVAL_MS = 100;

export type HeadsUpDevice = {
  /** เรียกในตัวกดปุ่มเริ่ม (ก่อน await ใด ๆ) — เฉพาะเว็บ: Safari บน iOS ยอมขอสิทธิ์เซ็นเซอร์เฉพาะตอนผู้ใช้กด */
  prepare?(): void;
  /** เริ่มฟังการเอียง (ค่า "หน้าจอหงายแค่ไหน" -1…1) — คืนฟังก์ชันหยุด · คืน null ถ้าเครื่องไม่มีเซ็นเซอร์/ไม่ได้สิทธิ์ (ใช้ปุ่มแตะแทน) */
  startTilt(onUpness: (upness: number) => void): Promise<(() => void) | null>;
  /** ปลดแนวนอนเฉพาะจอนี้ (ทั้งสองทิศ) — ไม่ได้ก็ปล่อยตามเดิม */
  lockLandscape(): Promise<void>;
  /** ล็อกกลับแนวตั้งที่เหลือของแอป */
  lockPortrait(): Promise<void>;
  keepAwake(on: boolean): Promise<void>;
  /** แจ้งเมื่อแอปเปลี่ยนสถานะ — `active` เป็น false เมื่อ AppState ไม่ใช่ 'active' (สายเข้า · สลับแอป · ล็อกจอ) · คืนฟังก์ชันเลิกฟัง */
  watchActive(onChange: (active: boolean) => void): () => void;
};

export const headsUpDevice: HeadsUpDevice = {
  async startTilt(onUpness) {
    try {
      const { DeviceMotion } = await import('expo-sensors');
      if (!(await DeviceMotion.isAvailableAsync())) return null;
      let perm = await DeviceMotion.getPermissionsAsync();
      if (!perm.granted) perm = await DeviceMotion.requestPermissionsAsync();
      if (!perm.granted) return null;
      DeviceMotion.setUpdateInterval(TILT_INTERVAL_MS);
      const sub = DeviceMotion.addListener((m) => {
        const u = upnessFromRadians(m.rotation?.beta, m.rotation?.gamma);
        if (u !== null) onUpness(u);
      });
      return () => sub.remove();
    } catch {
      return null;
    }
  },
  async lockLandscape() {
    try {
      const SO = await import('expo-screen-orientation');
      await SO.lockAsync(SO.OrientationLock.LANDSCAPE);
    } catch {
      // ล็อกไม่ได้ (ไม่มี native/แพลตฟอร์มไม่รองรับ) — เล่นต่อตามทิศที่เครื่องอยู่
    }
  },
  async lockPortrait() {
    try {
      const SO = await import('expo-screen-orientation');
      await SO.lockAsync(SO.OrientationLock.PORTRAIT_UP);
    } catch {
      // ดูข้างบน
    }
  },
  async keepAwake(on) {
    try {
      const KA = await import('expo-keep-awake');
      if (on) await KA.activateKeepAwakeAsync(KEEP_AWAKE_TAG);
      else await KA.deactivateKeepAwake(KEEP_AWAKE_TAG);
    } catch {
      // ขอไม่ได้ก็ข้าม ไม่พัง (B-908)
    }
  },
  watchActive(onChange) {
    const sub = AppState.addEventListener('change', (s) => onChange(s === 'active'));
    return () => sub.remove();
  },
};

// splash ที่มีโลโก้ C ค้างจน JS บูตเสร็จ (T-2803 · MA-17 · TP-2803 ข้อ 1) — แล้วปล่อยให้ BootOverlay (จอโหลดของแอป) ทำต่อ
// "บูตเสร็จ" = อ่านค่าธีมที่เก็บไว้และอ่าน session จากเครื่องเสร็จ (ผลสำเร็จหรือล้มก็ตาม) — ส่วนที่รอ server (/me) เป็นหน้าที่ของ BootOverlay (ช้า · ล้ม · ลองใหม่)
// ห้ามค้างที่ splash: ทุกเส้นทางที่ล้มต้องปล่อย (releaseSplash ไม่โยน error) + มีตัวตั้งเวลากันเหนียวใน _layout (SPLASH_MAX_HOLD_MS)
import * as SplashScreen from 'expo-splash-screen';

/** กันเหนียว: ถ้า JS ยังไม่ปล่อย splash ภายในเวลานี้ให้ปล่อยเอง (ตัวเลขเป็นของ FE — ผู้ใช้ยังไม่ได้กำหนด) */
export const SPLASH_MAX_HOLD_MS = 6000;

/** เรียกที่ระดับโมดูลก่อน render แรก (คำแนะนำของ expo-splash-screen) — ไม่รอผล */
export function holdSplash(): void {
  try {
    void Promise.resolve(SplashScreen.preventAutoHideAsync()).catch(() => undefined);
  } catch {
    // ไม่มี native module (เช่น Expo Go / เทสต์) — ไม่มี splash ให้ค้าง ข้ามได้
  }
}

export function releaseSplash(): void {
  try {
    void Promise.resolve(SplashScreen.hideAsync()).catch(() => undefined);
  } catch {
    // ปล่อยไม่สำเร็จก็ไม่ทำให้แอปล้ม
  }
}

// การเข้าระบบ 3 ทาง (T-2001 · MA-7 · MA-8 · GA-2) — ทุกทางเรียก HTTP ผ่าน `services.login(() => ...)` เพื่อให้ hold ของ GA-5 ทำงาน
// (ระหว่างรอ การปฏิเสธ token เก่าไม่ล้าง session → ไม่มีหน้า login กระพริบ)
//
// ไม่ส่ง `guestToken` ที่เส้น Google/Apple เลย: การอัปเกรด/รวม guest = T-2006 (หลัง MVP) และชะตาข้อมูล guest ยังไม่มีใครตัดสิน (PQ-22)
// — ห้ามลบ device secret/token ของ guest และห้ามบอกผู้ใช้ว่าข้อมูลจะย้ายตาม · ใน `beta` (`guestUpgrade` ปิด) server เมิน guestToken อยู่แล้ว (RM-5)
import { ApiError } from '../api/client';
import { fetchAppleNonce, loginAsGuest, loginWithApple, loginWithGoogle, type LoginResponse } from '../api/auth';
import type { Services } from '../services';
import { getOrCreateDeviceSecret } from './guestDevice';
import type { AppleAdapter, CryptoAdapter, GoogleAdapter } from './nativeProviders';
import type { KeyValueStore } from './storage';

export type LoginActions = {
  guest(): Promise<LoginResponse>;
  /** null = ผู้ใช้ยกเลิก (ไม่ใช่ error) */
  google(): Promise<LoginResponse | null>;
  /** null = ผู้ใช้ยกเลิก (ไม่ใช่ error) */
  apple(): Promise<LoginResponse | null>;
};

class Cancelled extends Error {}

export function createLoginActions({
  services,
  local,
  google,
  apple,
  crypto,
}: {
  services: Pick<Services, 'api' | 'login'>;
  /** AsyncStorage ที่เก็บ device secret (GA-2) */
  local: KeyValueStore;
  google: GoogleAdapter;
  apple: AppleAdapter | null;
  crypto: CryptoAdapter;
}): LoginActions {
  const { api } = services;

  return {
    async guest() {
      const secret = await getOrCreateDeviceSecret(local, crypto.randomBytes);
      return services.login(() => loginAsGuest(api, secret));
    },

    async google() {
      const idToken = await google.getIdToken();
      if (!idToken) return null;
      return services.login(() => loginWithGoogle(api, { idToken }));
    },

    // MA-8 (3): ขอ nonce จาก server ก่อนเสมอ → ส่ง sha256(nonce) ให้ Apple → ส่ง nonce ดิบเป็น rawNonce · nonce ไม่ถูกสร้างฝั่งแอป
    // server ตอบ 401 (nonce หมดอายุ/ถูกใช้แล้ว/server รีสตาร์ต) → ขอ nonce ใหม่แล้วทำทั้งขั้นใหม่ **1 ครั้ง** (identityToken ผูกกับ nonce เดิม
    // จึงต้องเปิดหน้า Apple ใหม่) · ครั้งที่สองยัง 401 = โยน error ไม่วนซ้ำ
    async apple() {
      if (!apple) throw new Error('อุปกรณ์นี้ไม่รองรับการเข้าสู่ระบบด้วย Apple');
      const adapter = apple;
      try {
        return await services.login(async () => {
          for (let attempt = 0; ; attempt++) {
            const { nonce } = await fetchAppleNonce(api);
            const credential = await adapter.signIn(await crypto.sha256Hex(nonce));
            if (!credential) throw new Cancelled();
            try {
              return await loginWithApple(api, {
                identityToken: credential.identityToken,
                rawNonce: nonce,
                fullName: credential.fullName,
              });
            } catch (err) {
              if (attempt === 0 && err instanceof ApiError && err.status === 401) continue;
              throw err;
            }
          }
        });
      } catch (err) {
        if (err instanceof Cancelled) return null;
        throw err;
      }
    },
  };
}

// ข้อความให้ผู้ใช้เห็นเมื่อเข้าสู่ระบบไม่สำเร็จ — ข้อความจาก server/เครือข่ายอ่านรู้เรื่องอยู่แล้ว · error จาก native ไม่ส่งต่อดิบ ๆ
export function loginErrorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  return 'เข้าสู่ระบบไม่สำเร็จ กรุณาลองใหม่';
}

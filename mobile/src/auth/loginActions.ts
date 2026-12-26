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

/** หนึ่งครั้งของการกดเข้าระบบ (review.md #128) */
export type LoginAttempt = {
  /** ยกเลิกครั้งนี้ (จอกด "ลองใหม่") — คำตอบที่มาทีหลังจะไม่ถูกเก็บเป็น session */
  signal?: AbortSignal;
  /** true = กำลังรอ server · false = หน้าต่างของระบบ (Apple/Google) เปิดอยู่ ไม่นับเป็น "ช้า" */
  onServerWait?: (waiting: boolean) => void;
};

export type LoginActions = {
  guest(attempt?: LoginAttempt): Promise<LoginResponse>;
  /** null = ผู้ใช้ยกเลิก (ไม่ใช่ error) */
  google(attempt?: LoginAttempt): Promise<LoginResponse | null>;
  /** null = ผู้ใช้ยกเลิก (ไม่ใช่ error) */
  apple(attempt?: LoginAttempt): Promise<LoginResponse | null>;
};

class Cancelled extends Error {}

// คำตอบของครั้งที่ถูกยกเลิกไปแล้วห้ามถูกเก็บเป็น session — ต้องเช็ก **ก่อน** คืนให้ services.login
async function unlessAborted(signal: AbortSignal | undefined, request: Promise<LoginResponse>): Promise<LoginResponse> {
  const response = await request;
  if (signal?.aborted) throw new Cancelled();
  return response;
}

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
    // ลองใหม่ได้ guest คนเดิมเสมอ: secret ของเครื่องถูกเก็บก่อนยิงคำขอ และ server หาแถวจาก hash ของมัน (GA-2)
    async guest({ signal, onServerWait } = {}) {
      const secret = await getOrCreateDeviceSecret(local, crypto.randomBytes);
      onServerWait?.(true);
      return services.login(() => unlessAborted(signal, loginAsGuest(api, secret, signal)));
    },

    async google({ signal, onServerWait } = {}) {
      const idToken = await google.getIdToken();
      if (!idToken) return null;
      onServerWait?.(true);
      return services.login(() => unlessAborted(signal, loginWithGoogle(api, { idToken }, signal)));
    },

    // MA-8 (3): ขอ nonce จาก server ก่อนเสมอ → ส่ง sha256(nonce) ให้ Apple → ส่ง nonce ดิบเป็น rawNonce · nonce ไม่ถูกสร้างฝั่งแอป
    // server ตอบ 401 (nonce หมดอายุ/ถูกใช้แล้ว/server รีสตาร์ต) → ขอ nonce ใหม่แล้วทำทั้งขั้นใหม่ **1 ครั้ง** (identityToken ผูกกับ nonce เดิม
    // จึงต้องเปิดหน้า Apple ใหม่) · ครั้งที่สองยัง 401 = โยน error ไม่วนซ้ำ
    async apple({ signal, onServerWait } = {}) {
      if (!apple) throw new Error('อุปกรณ์นี้ไม่รองรับการเข้าสู่ระบบด้วย Apple');
      const adapter = apple;
      try {
        return await services.login(async () => {
          for (let attempt = 0; ; attempt++) {
            onServerWait?.(true);
            const { nonce } = await fetchAppleNonce(api, signal);
            onServerWait?.(false);
            const credential = await adapter.signIn(await crypto.sha256Hex(nonce));
            if (!credential) throw new Cancelled();
            onServerWait?.(true);
            try {
              return await unlessAborted(
                signal,
                loginWithApple(api, { identityToken: credential.identityToken, rawNonce: nonce, fullName: credential.fullName }, signal),
              );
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

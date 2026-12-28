// Google Sign-In บนเว็บ (Google Identity Services) — ใช้จากไฟล์ .web.* เท่านั้น
// GIS ไม่มีคำสั่ง "เปิดหน้าล็อกอิน" ให้ปุ่มของเราเรียก ต้องใช้ปุ่มที่ GIS วาดเอง แล้วได้ ID token มาทาง callback
// จึงพัก token ไว้ที่นี่ให้ GoogleAdapter.getIdToken() หยิบไป (ทางเดิมของแอป: actions.google())
//
// เปิด/ปิดที่ server ตัวเดียว (WEB_GOOGLE_SIGNIN) เพราะต้องผ่อน CSP ของหน้าเว็บให้ accounts.google.com และต้องเพิ่ม
// origin ใน Google Cloud ก่อน — ปิดอยู่/ถามไม่ได้ = ไม่มีปุ่ม
import type { GoogleAdapter } from './nativeProviders';

export const GSI_SCRIPT_URL = 'https://accounts.google.com/gsi/client';
export const WEB_CONFIG_PATH = '/web-config.json';

export type GsiCredential = { credential?: string };
export type GsiApi = {
  initialize(options: { client_id: string; callback: (response: GsiCredential) => void }): void;
  renderButton(parent: unknown, options: Record<string, unknown>): void;
};

let pending: string | null = null;

export function deliverCredential(idToken: string): void {
  pending = idToken;
}

export function createWebGoogleAdapter(webClientId: string | null): GoogleAdapter {
  return {
    configured: Boolean(webClientId),
    // ใช้ครั้งเดียว: เอาออกจากที่พักทันที (null = ยังไม่ได้กดปุ่มของ Google → ถือว่ายกเลิก)
    async getIdToken() {
      const token = pending;
      pending = null;
      return token;
    },
  };
}

export async function fetchGoogleSignInEnabled(fetchImpl: typeof fetch = fetch): Promise<boolean> {
  try {
    const res = await fetchImpl(WEB_CONFIG_PATH, { headers: { Accept: 'application/json' } });
    if (!res.ok) return false;
    const body = (await res.json()) as { googleSignIn?: unknown } | null;
    return body?.googleSignIn === true;
  } catch {
    return false;
  }
}

const gsi = (): GsiApi | null => (globalThis as { google?: { accounts?: { id?: GsiApi } } }).google?.accounts?.id ?? null;

let loading: Promise<GsiApi | null> | null = null;

/** โหลดสคริปต์ของ Google ครั้งเดียว — โหลดไม่ได้ (ออฟไลน์/ตัวบล็อก/CSP) = null และลองใหม่ได้ครั้งหน้า */
export function loadGsi(): Promise<GsiApi | null> {
  const ready = gsi();
  if (ready) return Promise.resolve(ready);
  if (loading) return loading;
  loading = new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = GSI_SCRIPT_URL;
    script.async = true;
    script.onload = () => resolve(gsi());
    script.onerror = () => {
      script.remove();
      loading = null;
      resolve(null);
    };
    document.head.appendChild(script);
  });
  return loading;
}

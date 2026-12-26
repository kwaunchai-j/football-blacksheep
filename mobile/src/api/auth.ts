// เส้น auth ของ server (design MA-4 · MA-8 · MA-11 · MA-14) — เครื่องมือเรียก · จอ login อยู่ที่ src/screens/LoginScreen.tsx (T-2001)
// เส้น login ทั้งหมดเรียกด้วย `auth: false` (ไม่แนบ Bearer): guestToken ถ้าจะอัปเกรด guest ส่งใน body ตาม MA-7/MA-8 ไม่ใช่ header
import type { ApiClient } from './client';

export type AccountKind = 'guest' | 'member';

export type AvatarInfo = { kind: 'letter' | 'preset'; ref: string | null; frameCode: string | null } | null;

// รูปเดียวกับ authService.toPublicUser ของ server · ไม่มี displayName (MA-14) — จอทุกจอแสดง publicName เท่านั้น
export type PublicUser = {
  id: number;
  kind: AccountKind;
  publicName: string;
  needsName: boolean;
  email: string | null;
  provider: 'google' | 'apple' | null;
  coins: number;
  avatar: AvatarInfo;
};

export type LoginResponse = { token: string; user: PublicUser };

export type AppleFullName = { givenName?: string | null; middleName?: string | null; familyName?: string | null } | string;

const NO_BEARER = { auth: false } as const;

// GET /api/auth/me → { user } (MA-14) — ใช้ตอนเปิดแอปเพื่อรู้ว่า token ที่เก็บไว้ยังใช้ได้ไหม (401 = ใช้ไม่ได้)
export const fetchMe = (api: ApiClient) => api.get<{ user: PublicUser }>('/api/auth/me');

// POST /api/auth/logout (ต้องมี Bearer) → 204 · เพิ่ม token_version → token ทุกเครื่องของบัญชีนี้ตาย + socket ถูกตัด (MA-16)
export const logoutRequest = (api: ApiClient) => api.post<void>('/api/auth/logout');

// `signal` ของเส้น login: จอกด "ลองใหม่" ระหว่างรอ server แล้วยกเลิกคำขอเก่า (review.md #128)
export const loginWithGoogle = (api: ApiClient, input: { idToken: string; guestToken?: string | null }, signal?: AbortSignal) =>
  api.post<LoginResponse>('/api/auth/google', stripNullish(input), { ...NO_BEARER, signal });

// MA-8: ขอ nonce จาก server ก่อน → ส่ง sha256(nonce) ให้ Apple → ส่ง nonce ดิบกลับมาเป็น rawNonce
export const fetchAppleNonce = (api: ApiClient, signal?: AbortSignal) =>
  api.post<{ nonce: string; expiresInSeconds: number }>('/api/auth/apple/nonce', undefined, { ...NO_BEARER, signal });

export const loginWithApple = (
  api: ApiClient,
  input: { identityToken: string; rawNonce: string; fullName?: AppleFullName | null; guestToken?: string | null },
  signal?: AbortSignal,
) => api.post<LoginResponse>('/api/auth/apple', stripNullish(input), { ...NO_BEARER, signal });

// POST /api/auth/guest { deviceSecret } (MA-11 ข้อ 2 · GA-2) → { token, user } · server หาแถวที่ guest_device_hash = sha256(deviceSecret) ไม่เจอก็สร้าง guest ใหม่
// ฝั่ง server เป็นงาน T-1401 (session อื่นกำลังทำ) — รูปคำขอยึดตาม GA-2 · รูปคำตอบยึดตาม MA-4 ({ token, user })
export const loginAsGuest = (api: ApiClient, deviceSecret: string, signal?: AbortSignal) =>
  api.post<LoginResponse>('/api/auth/guest', { deviceSecret }, { ...NO_BEARER, signal });

function stripNullish<T extends Record<string, unknown>>(input: T): Partial<T> {
  return Object.fromEntries(Object.entries(input).filter(([, v]) => v != null)) as Partial<T>;
}

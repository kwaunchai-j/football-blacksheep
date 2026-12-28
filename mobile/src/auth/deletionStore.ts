// บัญชีที่กำลังรอลบ (F-18 · design.md DL-2 · DL-3 · DL-7) — อยู่ในหน่วยความจำเท่านั้น
// เปิดแอปใหม่ = กลับไปหน้าเข้าระบบ แล้วเข้าระบบอีกครั้ง server ตอบ ACCOUNT_DELETION_PENDING พร้อม cancelToken ใบใหม่
import { ACCOUNT_DISABLED_CODE, ApiError } from '../api/client';

export const DELETION_PENDING_CODE = 'ACCOUNT_DELETION_PENDING';
export const ACCOUNT_DELETED_CODE = 'ACCOUNT_DELETED';

export type LoginMethod = 'guest' | 'google' | 'apple';

export type PendingDeletion =
  | {
      status: 'pending';
      deletionDueAt: string;
      /** null = ยังไม่มี (เพิ่งกดลบ server ตอบแค่กำหนดลบ) หรือใช้ไม่ได้แล้ว → ต้องเข้าระบบอีกครั้งก่อนยกเลิก */
      cancelToken: string | null;
      guest: boolean;
      /** รหัสบัญชีที่ขอลบ — ใช้เทียบว่าเข้าระบบอีกครั้งแล้วได้บัญชีเดิม (ไม่ใช่ guest ใหม่ที่สร้างหลังลบ) */
      userId?: number;
    }
  | {
      // บัญชีถูกปิด (MD-7) — เข้าเล่นไม่ได้ แต่ยังขอลบจากแอปได้ (DL-13) · ยกเลิกการลบเองไม่ได้
      status: 'disabled';
      /** มี = กดลบได้ · null พร้อม deletionDueAt = ส่งคำขอลบแล้ว · null ทั้งคู่ = หมดเวลายืนยันตัวตน */
      deletionToken: string | null;
      deletionDueAt: string | null;
      guest: boolean;
      provider: 'google' | 'apple' | null;
    }
  | { status: 'gone' };

export type DeletionStore = {
  get(): PendingDeletion | null;
  set(next: PendingDeletion | null): void;
  subscribe(listener: () => void): () => void;
};

export function createDeletionStore(): DeletionStore {
  let state: PendingDeletion | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => state,
    set(next) {
      if (next === state) return;
      state = next;
      for (const l of [...listeners]) l();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

/**
 * `sub` ของ cancelToken = รหัสบัญชี · อ่านไว้เทียบเท่านั้น สิทธิ์จริง server ตรวจเอง · อ่านไม่ได้ = undefined
 * `atob` มีในตัว Hermes ที่ RN ใช้ (`hermes-v260318099.0.5` · lib/VM/JSLib/GlobalObject.cpp) รับ base64 ที่ไม่เติม `=`
 */
export function accountIdFromToken(token: unknown): number | undefined {
  if (typeof token !== 'string') return undefined;
  try {
    const id = Number((JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))) as { sub?: unknown }).sub);
    return Number.isInteger(id) && id > 0 ? id : undefined;
  } catch {
    return undefined;
  }
}

/** คำตอบ 403 ของการเข้าระบบระหว่างรอลบ → สถานะรอลบ · error อื่น = null */
export function pendingFromError(err: unknown, guest: boolean): PendingDeletion | null {
  if (!(err instanceof ApiError) || err.code !== DELETION_PENDING_CODE) return null;
  const { deletionDueAt, cancelToken } = err.data ?? {};
  if (typeof deletionDueAt !== 'string') return null;
  return { status: 'pending', deletionDueAt, cancelToken: typeof cancelToken === 'string' ? cancelToken : null, guest, userId: accountIdFromToken(cancelToken) };
}

/** คำตอบ 403 `ACCOUNT_DISABLED` ของการเข้าระบบที่พกทางลบบัญชีมาด้วย (DL-13) · server รุ่นก่อนไม่ส่งอะไรมา = null (แสดงข้อความที่หน้าเข้าระบบตามเดิม) */
export function disabledFromError(err: unknown, method: LoginMethod): PendingDeletion | null {
  if (!(err instanceof ApiError) || err.code !== ACCOUNT_DISABLED_CODE) return null;
  const { deletionToken, deletionDueAt } = err.data ?? {};
  const token = typeof deletionToken === 'string' ? deletionToken : null;
  const dueAt = typeof deletionDueAt === 'string' ? deletionDueAt : null;
  if (!token && !dueAt) return null;
  return { status: 'disabled', deletionToken: token, deletionDueAt: dueAt, guest: method === 'guest', provider: method === 'guest' ? null : method };
}

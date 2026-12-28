// การลบบัญชีและยกเลิก (F-18 · design.md §3.21 DL-1 · DL-3 · DL-7) — จอเรียกที่นี่ที่เดียว
// **ห้ามลบ device secret ของ guest ตอนขอลบ** — เป็นทางเดียวที่ guest จะกลับมายกเลิกได้
import { cancelDeletionRequest, requestDeletionRequest, requestDisabledDeletionRequest } from '../api/account';
import { loginAsGuest } from '../api/auth';
import { ACCOUNT_DISABLED_CODE, ApiError } from '../api/client';
import type { Services } from '../services';
import { ACCOUNT_DELETED_CODE, accountIdFromToken, pendingFromError } from './deletionStore';
import { getOrCreateDeviceSecret, newDeviceSecret, storeDeviceSecret, type RandomBytes } from './guestDevice';
import type { KeyValueStore } from './storage';

export type CancelResult = 'cancelled' | 'gone' | 'expired' | 'disabled';

class OtherAccount extends Error {}

export type DeletionActions = {
  /** ส่งคำขอลบ → เข้าสถานะรอลบ (token ปกติตายทันที) */
  request(appleAuthorizationCode?: string): Promise<void>;
  /** ขอลบจากจอ "บัญชีถูกปิด" (DL-13) · token หมดอายุ = จอเปลี่ยนเป็น "หมดเวลายืนยันตัวตน" ไม่โยน error */
  requestDisabled(appleAuthorizationCode?: string): Promise<void>;
  /** 'expired' = สมาชิกต้องเข้าระบบอีกครั้งก่อน (cancelToken ไม่มี/หมดอายุ) · ล้มเพราะเหตุอื่น = โยน error */
  cancel(): Promise<CancelResult>;
  /** guest: ทิ้งบัญชีเดิม (ถูกลบตามกำหนด) แล้วเริ่ม guest ใหม่ด้วย secret ใบใหม่ */
  startNewGuest(): Promise<void>;
  /** ออกจากหน้าบัญชีรอลบกลับไปหน้าเข้าระบบ */
  leave(): void;
};

export function createDeletionActions({
  services,
  local,
  randomBytes,
}: {
  services: Pick<Services, 'api' | 'session' | 'deletion' | 'roomSession' | 'login' | 'acceptLogin' | 'user'>;
  local: KeyValueStore;
  randomBytes: RandomBytes;
}): DeletionActions {
  const { api, deletion } = services;

  // guest ไม่ต้องกดอะไร: เข้าระบบด้วย secret เดิมอีกครั้ง → server ตอบ 403 พร้อม cancelToken ใบใหม่
  // 'restored' = บัญชีเดิมไม่ได้รอลบแล้ว · 'gone' = บัญชีเดิมถูกลบไปแล้ว: secret เดิมได้ guest ใหม่ จึงไม่เก็บ session ของคนใหม่
  // และไม่บอกว่ายกเลิกสำเร็จ (review.md #151)
  async function freshGuestCancelToken(userId: number | undefined): Promise<{ token: string } | 'restored' | 'gone'> {
    const secret = await getOrCreateDeviceSecret(local, randomBytes);
    try {
      await services.login(async () => {
        const response = await loginAsGuest(api, secret);
        if (userId !== undefined && response.user.id !== userId) throw new OtherAccount();
        return response;
      });
      return 'restored';
    } catch (err) {
      if (err instanceof OtherAccount) return 'gone';
      const pending = pendingFromError(err, true);
      if (pending?.status !== 'pending' || !pending.cancelToken) throw err;
      deletion.set({ ...pending, userId: pending.userId ?? userId });
      return { token: pending.cancelToken };
    }
  }

  return {
    async request(appleAuthorizationCode) {
      const guest = services.session.get()?.kind === 'guest';
      // server ตัด socket ทันทีที่รับคำขอ — พัก "token ถูกปฏิเสธ" ไว้ก่อน ไม่ให้จอเด้งไปหน้าเข้าระบบก่อนคำตอบมาถึง
      const release = services.session.hold();
      const signedIn = services.user.get().user?.id; // อ่านก่อนล้าง session
      try {
        const { deletionDueAt, cancelToken } = await requestDeletionRequest(api, appleAuthorizationCode);
        deletion.set({ status: 'pending', deletionDueAt, cancelToken: cancelToken ?? null, guest, userId: accountIdFromToken(cancelToken) ?? signedIn });
        await services.roomSession.clear();
        await services.session.clear();
      } finally {
        await release();
      }
    },

    async requestDisabled(appleAuthorizationCode) {
      const current = deletion.get();
      if (current?.status !== 'disabled' || !current.deletionToken) return;
      try {
        const { deletionDueAt } = await requestDisabledDeletionRequest(api, current.deletionToken, appleAuthorizationCode);
        deletion.set({ ...current, deletionToken: null, deletionDueAt });
      } catch (err) {
        if (!(err instanceof ApiError) || err.status !== 401) throw err;
        deletion.set({ ...current, deletionToken: null });
      }
    },

    async cancel() {
      const current = deletion.get();
      if (current?.status !== 'pending') return 'cancelled';
      try {
        let token = current.cancelToken;
        if (!token) {
          if (!current.guest) return 'expired';
          const fresh = await freshGuestCancelToken(current.userId);
          if (fresh === 'restored') return 'cancelled';
          if (fresh === 'gone') {
            deletion.set({ status: 'gone' });
            return 'gone';
          }
          token = fresh.token;
        }
        await services.acceptLogin(await cancelDeletionRequest(api, token));
        return 'cancelled';
      } catch (err) {
        // ถูกปิดระหว่างรอลบ — ยกเลิกเองไม่ได้แล้ว (DL-13)
        if (err instanceof ApiError && err.code === ACCOUNT_DISABLED_CODE) {
          deletion.set({ status: 'disabled', deletionToken: null, deletionDueAt: current.deletionDueAt, guest: current.guest, provider: null });
          return 'disabled';
        }
        if (err instanceof ApiError && err.code === ACCOUNT_DELETED_CODE) {
          deletion.set({ status: 'gone' });
          return 'gone';
        }
        if (err instanceof ApiError && err.status === 401) {
          const latest = deletion.get();
          if (latest?.status === 'pending') deletion.set({ ...latest, cancelToken: null });
          return 'expired';
        }
        throw err;
      }
    },

    async startNewGuest() {
      const secret = await newDeviceSecret(randomBytes);
      await services.login(() => loginAsGuest(api, secret));
      await storeDeviceSecret(local, secret);
    },

    leave() {
      deletion.set(null);
    },
  };
}

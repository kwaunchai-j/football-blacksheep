// ผู้ใช้ปัจจุบัน (`PublicUser` รูปเดียวกับ login/`GET /api/auth/me` — MA-14) — จอใช้ตัดสินว่าต้องไปหน้าตั้งชื่อไหม (PN-7) และแสดงโปรไฟล์
//
// - มี token แต่ยังไม่มี user (เปิดแอปด้วย token ที่เก็บไว้) → ถาม GET /api/auth/me · 401 = token ตาย (ชั้น session ล้างเอง → user กลับเป็น null)
//   ล้มเพราะเหตุอื่น (เครือข่าย/5xx) = status 'error' ให้ผู้ใช้กดลองใหม่ — **ไม่ล้าง session และไม่พาไปหน้า login** (ไม่ใช่ความผิดของ token)
// - login สำเร็จ: services.login เรียก accept(user) **ก่อน** เก็บ token → จอไม่ต้องรอ /me อีกรอบ (ไม่มีหน้าโหลดกะพริบหลัง login)
// - ผลที่ช้าและมาตอน token เปลี่ยนแล้วถูกทิ้ง
import type { PublicUser } from '../api/auth';
import { fetchMe } from '../api/auth';
import { ApiError, type ApiClient } from '../api/client';
import type { SessionStore } from './session';

export type UserState =
  | { status: 'idle'; user: null; error: null } // ไม่มี session
  | { status: 'loading'; user: PublicUser | null; error: null }
  | { status: 'ready'; user: PublicUser; error: null }
  | { status: 'error'; user: PublicUser | null; error: string };

export type UserStore = {
  get(): UserState;
  subscribe(listener: () => void): () => void;
  refresh(): Promise<void>;
  /** ผลของ login ที่เพิ่งสำเร็จ — เรียกก่อน session.save(token) · token ถัดไปที่เข้ามาถือว่าเป็นของ user นี้ ไม่ต้องถาม /me */
  accept(user: PublicUser): void;
  /** ผลของการแก้โปรไฟล์ (PUT /api/profile/* ตอบ { user }) — server เป็นแหล่งความจริง */
  set(user: PublicUser): void;
  start(): () => void;
};

const IDLE: UserState = Object.freeze({ status: 'idle', user: null, error: null });

export function createUserStore({ api, session }: { api: ApiClient; session: SessionStore }): UserStore {
  let state: UserState = IDLE;
  const listeners = new Set<() => void>();
  let seq = 0;
  let lastToken: string | null = null;
  let adoptNextToken = false;

  const set = (next: UserState) => {
    state = next;
    for (const l of [...listeners]) l();
  };

  async function refresh() {
    const token = session.getToken();
    const mine = ++seq;
    if (!token) {
      set(IDLE);
      return;
    }
    set({ status: 'loading', user: state.user, error: null });
    try {
      const { user } = await fetchMe(api);
      if (mine !== seq || session.getToken() !== token) return;
      set({ status: 'ready', user, error: null });
    } catch (err) {
      if (mine !== seq || session.getToken() !== token) return;
      // 401: onUnauthorized ของ client ล้าง session แล้ว → onSession จะตั้ง idle ให้เอง
      if (err instanceof ApiError && err.status === 401) return;
      set({ status: 'error', user: state.user, error: err instanceof ApiError ? err.message : 'โหลดข้อมูลผู้ใช้ไม่สำเร็จ' });
    }
  }

  function onSession() {
    const token = session.getToken();
    if (token === lastToken) return;
    lastToken = token;
    if (!token) {
      adoptNextToken = false;
      seq++;
      set(IDLE);
      return;
    }
    if (adoptNextToken && state.status === 'ready') {
      adoptNextToken = false;
      seq++; // กัน /me ที่ค้างจาก session ก่อนหน้ามาเขียนทับ
      return;
    }
    adoptNextToken = false;
    void refresh();
  }

  return {
    get: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    refresh,
    accept(user) {
      adoptNextToken = true;
      set({ status: 'ready', user, error: null });
    },
    set(user) {
      set({ status: 'ready', user, error: null });
    },
    start() {
      const stop = session.subscribe(onSession);
      onSession();
      return stop;
    },
  };
}

// Session ของแอป (T-1204 · MA-4 · MA-5 · MA-16): token + ชนิดบัญชี · ที่เดียวที่รู้ว่า token อยู่ในพื้นที่ไหน
//   สมาชิก → secure store (MEMBER_TOKEN_KEY) · guest → AsyncStorage (GUEST_TOKEN_KEY) — ห้ามสลับ (เหตุผล GA-2)
// ชนิดบัญชีมาจาก "ที่ที่เก็บ" (ซึ่งตั้งจาก `user.kind` ที่ server ตอบตอน login) ไม่ถอด claim `kind` ใน JWT —
// ด่านสิทธิ์จริงอยู่ที่ server อ่าน account_kind จากฐาน (MA-4) ฝั่งแอปใช้แค่แสดง UI
import { GUEST_TOKEN_KEY, MEMBER_TOKEN_KEY, type KeyValueStore } from './storage';
import type { AccountKind } from '../api/auth';

export type SessionState = { token: string; kind: AccountKind } | null;
type Listener = (state: SessionState) => void;

export type SessionStore = {
  /** อ่านจากที่เก็บตอนเปิดแอป — สมาชิกก่อน guest · อ่าน secure store ไม่ได้ = ถือว่าไม่มี session (ไม่ลบอะไร) */
  load(): Promise<SessionState>;
  /** เก็บ token ใหม่ (ตั้งในหน่วยความจำทันที แล้วค่อยเขียนลงที่เก็บ) · ลบ token ของอีกชนิดทิ้ง — กัน guest เก่าค้างหลังอัปเกรด */
  save(token: string, kind: AccountKind): Promise<void>;
  /** logout / token ใช้ไม่ได้ — ลบทั้งสองที่ */
  clear(): Promise<void>;
  get(): SessionState;
  getToken(): string | null;
  /** token ของ guest ที่เก็บอยู่ในเครื่อง (ถึงตอนนี้ session จะเป็นอะไร) — ส่งเป็น `guestToken` ใน body ตอนสมัครสมาชิกจาก guest (GA-5/GA-6) */
  readGuestToken(): Promise<string | null>;
  /**
   * token ที่ส่งไปแล้วถูกปฏิเสธ (HTTP 401 · socket `unauthorized`) → ล้าง session **เฉพาะเมื่อ token นั้นยังเป็นปัจจุบัน**
   * (คำขอเก่าที่ตอบช้าห้ามล้าง token ใหม่ที่เพิ่ง login) · คืน true เมื่อมีการล้างจริง
   */
  invalidate(tokenRejected: string): Promise<boolean>;
  /**
   * #66 (GA-5): ระหว่างรอผล login/อัปเกรด การปฏิเสธ token เก่าจะ **ไม่ล้าง session ทันที** (กันหน้า login กระพริบ) —
   * เก็บไว้ก่อน · ถ้า login สำเร็จ (save token ใหม่) ถือว่าหมดความหมาย · ถ้า login ล้มเหลวแล้วปล่อย hold ก็ค่อยล้างถ้า token เดิมยังเป็นปัจจุบัน
   * คืนฟังก์ชันปล่อย hold (เรียกซ้ำได้) — ต้องเรียกเสมอ (ใช้ finally)
   */
  hold(): () => Promise<void>;
  subscribe(listener: Listener): () => void;
};

export function createSessionStore({ secure, local }: { secure: KeyValueStore; local: KeyValueStore }): SessionStore {
  let state: SessionState = null;
  const listeners = new Set<Listener>();
  let holds = 0;
  let pendingRejected: string | null = null;

  const emit = () => {
    for (const l of [...listeners]) l(state);
  };

  async function safeGet(store: KeyValueStore, key: string): Promise<string | null> {
    try {
      return (await store.getItem(key)) || null;
    } catch {
      return null;
    }
  }

  async function load() {
    const member = await safeGet(secure, MEMBER_TOKEN_KEY);
    const loaded: SessionState = member
      ? { token: member, kind: 'member' }
      : await safeGet(local, GUEST_TOKEN_KEY).then((g) => (g ? { token: g, kind: 'guest' as const } : null));
    state = loaded;
    emit();
    return state;
  }

  async function save(token: string, kind: AccountKind) {
    state = { token, kind };
    emit();
    if (kind === 'member') {
      await secure.setItem(MEMBER_TOKEN_KEY, token);
      await local.removeItem(GUEST_TOKEN_KEY);
    } else {
      await local.setItem(GUEST_TOKEN_KEY, token);
      await secure.removeItem(MEMBER_TOKEN_KEY);
    }
  }

  async function clear() {
    state = null;
    pendingRejected = null;
    emit();
    await Promise.all([secure.removeItem(MEMBER_TOKEN_KEY), local.removeItem(GUEST_TOKEN_KEY)]);
  }

  return {
    load,
    save,
    clear,
    get: () => state,
    getToken: () => state?.token ?? null,
    readGuestToken: () => safeGet(local, GUEST_TOKEN_KEY),
    async invalidate(tokenRejected) {
      if (!state || state.token !== tokenRejected) return false;
      if (holds > 0) {
        pendingRejected = tokenRejected;
        return false;
      }
      await clear();
      return true;
    },
    hold() {
      holds += 1;
      let released = false;
      return async () => {
        if (released) return;
        released = true;
        holds -= 1;
        if (holds > 0 || !pendingRejected) return;
        const t = pendingRejected;
        pendingRejected = null;
        if (state?.token === t) await clear();
      };
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

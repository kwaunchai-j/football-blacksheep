// ด่านอายุ 13 ปี (F-18 ST-19 · ST-25 · design.md PP-3 · UX-61): ถามครั้งเดียวต่อเครื่อง/เบราว์เซอร์ ก่อนเข้าระบบ · ไม่ขอวันเกิด ไม่ส่งไป server
// อ่านที่เก็บไม่ได้ = ถือว่ายังไม่ตอบ (ถามใหม่) · เขียนไม่ได้ (เบราว์เซอร์โหมดส่วนตัวบางตัว) = โยน error ให้จอบอก ไม่ปล่อยผ่าน
import { AGE_ANSWER_KEY, type KeyValueStore } from './storage';

export type AgeAnswer = 'adult' | 'under';
export type AgeState = 'checking' | 'unanswered' | AgeAnswer;

export type AgeStore = {
  get(): AgeState;
  subscribe(listener: () => void): () => void;
  load(): Promise<void>;
  answer(value: AgeAnswer): Promise<void>;
};

export function createAgeStore(local: KeyValueStore): AgeStore {
  let state: AgeState = 'checking';
  const listeners = new Set<() => void>();
  const set = (next: AgeState) => {
    if (next === state) return;
    state = next;
    for (const l of [...listeners]) l();
  };
  return {
    get: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    async load() {
      let saved: string | null = null;
      try {
        saved = await local.getItem(AGE_ANSWER_KEY);
      } catch {
        saved = null;
      }
      set(saved === 'adult' || saved === 'under' ? saved : 'unanswered');
    },
    async answer(value) {
      await local.setItem(AGE_ANSWER_KEY, value);
      set(value);
    },
  };
}

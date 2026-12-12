// Store ค่าธีมที่ผู้ใช้เลือก (T-2802 · MA-17) — 'system' | 'light' | 'dark' · ตั้งต้น 'system'
// เก็บบนเครื่องใน AsyncStorage เท่านั้น (ไม่ใช่ SecureStore · ไม่ส่ง server · ไม่มีคำขอเครือข่ายเมื่อเปลี่ยนธีม)
// อ่านไม่ได้/ค่าเสีย/ผิดรูป = 'system' · เปลี่ยนแล้วมีผลทันที (เปลี่ยน state ก่อน เขียนเครื่องทีหลัง) · เขียนไม่สำเร็จก็ไม่ย้อนค่าที่เลือก (รอบนี้ยังใช้ได้ แค่ไม่คงอยู่)
import { THEME_PREFERENCE_KEY, type KeyValueStore } from './auth/storage';
import { DEFAULT_THEME_PREFERENCE, parseThemePreference, type ThemePreference } from './theme';

export type ThemeState = { preference: ThemePreference; /** อ่านค่าที่เก็บไว้เสร็จแล้ว (สำเร็จหรือไม่ก็ตาม) */ loaded: boolean };

export type ThemeStore = {
  get(): ThemeState;
  subscribe(listener: () => void): () => void;
  /** อ่านค่าที่เก็บไว้ครั้งเดียวตอนเปิดแอป · ไม่โยน error · ถ้าผู้ใช้เลือกไปแล้วระหว่างรออ่าน ค่าที่เลือกชนะ */
  load(): Promise<void>;
  set(preference: ThemePreference): Promise<void>;
};

export function createThemeStore({ local }: { local: KeyValueStore }): ThemeStore {
  let state: ThemeState = { preference: DEFAULT_THEME_PREFERENCE, loaded: false };
  let chosen = false;
  const listeners = new Set<() => void>();
  const publish = (next: ThemeState) => {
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
      let raw: string | null = null;
      try {
        raw = await local.getItem(THEME_PREFERENCE_KEY);
      } catch {
        raw = null; // อ่านไม่ได้ = 'system'
      }
      publish({ preference: chosen ? state.preference : parseThemePreference(raw), loaded: true });
    },
    async set(preference) {
      chosen = true;
      publish({ ...state, preference: parseThemePreference(preference) });
      try {
        await local.setItem(THEME_PREFERENCE_KEY, state.preference);
      } catch {
        // เก็บไม่ได้ — รอบนี้ยังใช้ค่าที่เลือก เปิดแอปใหม่จะกลับเป็น 'system'
      }
    },
  };
}

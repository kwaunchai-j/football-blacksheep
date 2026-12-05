// Store ของ release mode (T-2707 · design RM-8) — อ่าน GET /api/app/config ตอนเปิดแอปและหลัง login
//
// ค่าที่จอเห็น:
//   ยังไม่ได้คำตอบ / เรียกไม่สำเร็จ / รูปคำตอบผิด / ไม่มี session → BETA (ซ่อนทุกอย่างที่ปิดได้ — ล้มไปทางปลอดภัย)
//   เก็บคำตอบสำเร็จล่าสุดไว้ใน AsyncStorage — ใช้ **เฉพาะ** เมื่อเรียกไม่ได้เพราะเครือข่าย (ApiError status 0 = ออฟไลน์)
//   server ตอบผิดปกติ (404 server รุ่นเก่า · 5xx · รูปผิด) = ไม่ไว้ใจแคช → beta + ลบแคช
//   **401 (RM-8)** = token ใช้ไม่ได้ ไม่ใช่ความผิดของ config → beta ชั่วคราว **แต่เก็บแคชไว้** · ชั้น HTTP ล้าง session ให้เอง (→ หน้า login)
//   พอ login ใหม่ token เปลี่ยน → ถามซ้ำเองอัตโนมัติ (นั่นคือ "re-authenticate แล้ว retry") · 401 ไม่ใช้แคช (ไม่ใช่ออฟไลน์)
//   แคชแยกตาม API_BASE_URL (RM-8) — สลับ server แล้วไม่หยิบคำตอบของอีก server
// ผลที่ช้าและมาตอน token เปลี่ยนไปแล้วถูกทิ้ง (ไม่เขียนทับของ session ใหม่)
import { ApiError, type ApiClient } from '../api/client';
import { fetchAppConfig, type AppConfig } from '../api/appConfig';
import type { SessionStore } from '../auth/session';
import { appConfigCacheKey, type KeyValueStore } from '../auth/storage';
import { FALLBACK_APP_CONFIG, parseAppConfig } from '../config/releaseMode';

export type FeatureSource = 'fallback' | 'server' | 'cache';
export type FeatureState = AppConfig & { source: FeatureSource };

export type FeatureStore = {
  get(): FeatureState;
  subscribe(listener: () => void): () => void;
  /** ถามเซิร์ฟเวอร์ใหม่ด้วย token ปัจจุบัน — ไม่มี token = กลับเป็น beta */
  refresh(): Promise<void>;
  /** ผูกกับ session: token เปลี่ยน (เปิดแอปแล้วโหลด token · login) → refresh · token หาย → กลับเป็น beta · คืนฟังก์ชันเลิกผูก */
  start(): () => void;
};

const FALLBACK_STATE: FeatureState = Object.freeze({ ...FALLBACK_APP_CONFIG, source: 'fallback' });

export function createFeatureStore({
  api,
  session,
  local,
  apiBaseUrl,
}: {
  api: ApiClient;
  session: SessionStore;
  local: KeyValueStore;
  /** กุญแจของแคช — คำตอบของ server หนึ่งใช้กับ server อื่นไม่ได้ */
  apiBaseUrl: string;
}): FeatureStore {
  const cacheKey = appConfigCacheKey(apiBaseUrl);
  let state: FeatureState = FALLBACK_STATE;
  const listeners = new Set<() => void>();
  let seq = 0;
  let lastToken: string | null = null;

  const set = (next: FeatureState) => {
    if (next === state) return;
    state = next;
    for (const l of [...listeners]) l();
  };

  async function readCache(): Promise<AppConfig | null> {
    try {
      const raw = await local.getItem(cacheKey);
      return raw ? parseAppConfig(JSON.parse(raw)) : null;
    } catch {
      return null;
    }
  }
  const writeCache = (config: AppConfig) => local.setItem(cacheKey, JSON.stringify(config)).catch(() => undefined);
  const dropCache = () => local.removeItem(cacheKey).catch(() => undefined);

  async function refresh() {
    const token = session.getToken();
    const mine = ++seq;
    if (!token) {
      set(FALLBACK_STATE);
      return;
    }
    const stale = () => mine !== seq || session.getToken() !== token;
    try {
      const parsed = parseAppConfig(await fetchAppConfig(api));
      if (!parsed) throw new Error('app config: unexpected shape');
      if (stale()) return;
      set({ ...parsed, source: 'server' });
      void writeCache(parsed);
    } catch (err) {
      const offline = err instanceof ApiError && err.status === 0;
      const unauthorized = err instanceof ApiError && err.status === 401;
      const cached = offline ? await readCache() : null;
      if (stale()) return;
      if (cached) {
        set({ ...cached, source: 'cache' });
      } else {
        set(FALLBACK_STATE);
        if (!offline && !unauthorized) void dropCache(); // 401 = ปัญหา token ไม่ใช่ config → เก็บแคชไว้ให้ตอนออฟไลน์หลัง login ใหม่
      }
    }
  }

  function onSession() {
    const token = session.getToken();
    if (token === lastToken) return;
    lastToken = token;
    void refresh();
  }

  return {
    get: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    refresh,
    start() {
      const stop = session.subscribe(onSession);
      onSession();
      return stop;
    },
  };
}

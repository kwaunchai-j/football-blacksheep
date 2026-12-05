// แคตตาล็อกกรอบ (GET /api/frames · MA-12 · RM-8) — แปลง `frames.code` ที่มากับอวาตาร์ของทุกคน (ห้อง · โปรไฟล์) เป็น assetUrl
// assetUrl = null (ตอนนี้ beta_tester ยังไม่มีรูป — T-2717) → แอปวาดด้วยสูตรใน config/frames.ts · มีรูปแล้วใช้รูปแทน (ไม่ต้อง build ใหม่)
// โหลดเมื่อมี token (ทั้ง guest และสมาชิก) · โหลดไม่สำเร็จ = แคตตาล็อกว่าง → วาดด้วยสูตร (ไม่ทำให้จอพัง)
import { useSyncExternalStore } from 'react';

import { fetchFrameCatalog } from '../api/profile';
import type { ApiClient } from '../api/client';
import type { SessionStore } from '../auth/session';

export type FrameCatalog = {
  /** code → assetUrl (null/ไม่มีแถว = ไม่มีรูป) */
  get(): ReadonlyMap<string, string | null>;
  subscribe(listener: () => void): () => void;
  load(): Promise<void>;
  start(): () => void;
};

const EMPTY: ReadonlyMap<string, string | null> = new Map();

export function createFrameCatalog({ api, session }: { api: ApiClient; session: SessionStore }): FrameCatalog {
  let map: ReadonlyMap<string, string | null> = EMPTY;
  const listeners = new Set<() => void>();
  let lastToken: string | null = null;
  let seq = 0;

  const set = (next: ReadonlyMap<string, string | null>) => {
    map = next;
    for (const l of [...listeners]) l();
  };

  async function load() {
    const token = session.getToken();
    const mine = ++seq;
    if (!token) {
      set(EMPTY);
      return;
    }
    try {
      const { frames } = await fetchFrameCatalog(api);
      if (mine !== seq || session.getToken() !== token || !Array.isArray(frames)) return;
      set(new Map(frames.map((f) => [f.code, typeof f.assetUrl === 'string' && f.assetUrl ? f.assetUrl : null])));
    } catch {
      // แคตตาล็อกเป็นแค่ "รูปแทนสูตร" — ไม่มี = วาดด้วยสูตร
    }
  }

  function onSession() {
    const token = session.getToken();
    if (token === lastToken) return;
    lastToken = token;
    void load();
  }

  return {
    get: () => map,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    load,
    start() {
      const stop = session.subscribe(onSession);
      onSession();
      return stop;
    },
  };
}

// assetUrl ของกรอบนี้ — null เมื่อไม่มีรูป/ไม่มีใน catalog (ให้ PlayerAvatar ใช้สูตร)
export function useFrameAssetUrl(catalog: FrameCatalog, code: string | null | undefined): string | null {
  const map = useSyncExternalStore(catalog.subscribe, catalog.get, catalog.get);
  return (code && map.get(code)) || null;
}

// ทั้งแผนที่ code → assetUrl — ไว้จอที่วาดหลายกรอบพร้อมกัน (จอเลือกกรอบ · ห้อง)
export function useFrameCatalogMap(catalog: FrameCatalog): ReadonlyMap<string, string | null> {
  return useSyncExternalStore(catalog.subscribe, catalog.get, catalog.get);
}

import { createMemoryStore, THEME_PREFERENCE_KEY, type KeyValueStore } from '../src/auth/storage';
import { createThemeStore } from '../src/themeStore';

// ค่าธีมของผู้ใช้ (T-2802 · MA-17 · TP-2802 ข้อ 6 · 7 · 8)
describe('theme store', () => {
  it("starts as 'system' and is not 'loaded' until the stored value has been read", async () => {
    const store = createThemeStore({ local: createMemoryStore() });
    expect(store.get()).toEqual({ preference: 'system', loaded: false });
    await store.load();
    expect(store.get()).toEqual({ preference: 'system', loaded: true });
  });

  it('persists the choice in the local store and restores it after a restart', async () => {
    const local = createMemoryStore();
    const first = createThemeStore({ local });
    await first.load();
    await first.set('light');
    expect(first.get().preference).toBe('light');
    expect(local.dump()[THEME_PREFERENCE_KEY]).toBe('light');

    const second = createThemeStore({ local }); // เปิดแอปใหม่
    await second.load();
    expect(second.get()).toEqual({ preference: 'light', loaded: true });
  });

  it('applies immediately (state changes and listeners fire before the write finishes)', async () => {
    let finishWrite: () => void = () => undefined;
    const slow: KeyValueStore = {
      getItem: async () => null,
      setItem: () => new Promise<void>((resolve) => (finishWrite = resolve)),
      removeItem: async () => undefined,
    };
    const store = createThemeStore({ local: slow });
    const listener = jest.fn();
    store.subscribe(listener);
    const pending = store.set('dark');
    expect(store.get().preference).toBe('dark');
    expect(listener).toHaveBeenCalled();
    finishWrite();
    await pending;
  });

  it.each([['garbage'], [''], ['LIGHT'], ['{"theme":"dark"}'], ['null']])("a stored value of %j falls back to 'system'", async (raw) => {
    const local = createMemoryStore();
    await local.setItem(THEME_PREFERENCE_KEY, raw);
    const store = createThemeStore({ local });
    await store.load();
    expect(store.get()).toEqual({ preference: 'system', loaded: true });
  });

  it("an unreadable store falls back to 'system' and never throws or hangs", async () => {
    const broken: KeyValueStore = {
      getItem: async () => {
        throw new Error('disk error');
      },
      setItem: async () => {
        throw new Error('disk error');
      },
      removeItem: async () => undefined,
    };
    const store = createThemeStore({ local: broken });
    await expect(store.load()).resolves.toBeUndefined();
    expect(store.get()).toEqual({ preference: 'system', loaded: true });
    // เขียนไม่ได้ — ยังใช้ค่าที่เลือกในรอบนี้
    await expect(store.set('dark')).resolves.toBeUndefined();
    expect(store.get().preference).toBe('dark');
  });

  it('a choice made while the stored value is still being read wins over the stored value', async () => {
    const local = createMemoryStore();
    await local.setItem(THEME_PREFERENCE_KEY, 'dark');
    const store = createThemeStore({ local });
    const loading = store.load();
    await store.set('light');
    await loading;
    expect(store.get().preference).toBe('light');
  });

  it('does not touch the network and does not use secure storage (device-only, not a secret — MA-17)', async () => {
    const fetchSpy = jest.fn();
    const originalFetch = globalThis.fetch;
    globalThis.fetch = fetchSpy as unknown as typeof fetch;
    try {
      const local = createMemoryStore();
      const store = createThemeStore({ local }); // ไม่มีช่องรับ api/secure ตั้งแต่ต้น
      await store.load();
      await store.set('dark');
      await store.set('system');
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(Object.keys(local.dump())).toEqual([THEME_PREFERENCE_KEY]);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('ignores an invalid value passed to set()', async () => {
    const store = createThemeStore({ local: createMemoryStore() });
    await store.load();
    await store.set('light');
    await store.set('purple' as never);
    expect(store.get().preference).toBe('system');
  });
});

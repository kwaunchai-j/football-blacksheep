import { APP_CONFIG_CACHE_KEY, MEMBER_TOKEN_KEY, appConfigCacheKey, createMemoryStore } from '../src/auth/storage';
import { createServices } from '../src/services';
import { BETA_FEATURES } from '../src/config/releaseMode';
import { BETA_CONFIG, FULL_CONFIG, flush, makeServices } from '../test-utils/harness';

const CONFIG_KEY = 'GET /api/app/config';
const CACHE_KEY = appConfigCacheKey('https://api.test'); // makeServices ใช้ https://api.test

describe('feature store (T-2707 · RM-8)', () => {
  it('starts as beta before any answer and never calls the server without a token', async () => {
    const { services, server } = makeServices({ [CONFIG_KEY]: { body: FULL_CONFIG } });
    const stop = services.startSync();
    await services.session.load();
    await flush();
    expect(services.features.get().features).toEqual(BETA_FEATURES);
    expect(services.features.get().source).toBe('fallback');
    expect(server.callsTo('GET', '/api/app/config')).toHaveLength(0);
    stop();
  });

  it('reads the config at launch once the stored token is loaded, with the Bearer token', async () => {
    const { services, server } = makeServices({ [CONFIG_KEY]: { body: FULL_CONFIG }, 'GET /api/auth/me': { body: { user: {} } } }, { token: { kind: 'member', value: 'T1' } });
    const stop = services.startSync();
    await services.session.load();
    await flush();
    expect(services.features.get()).toMatchObject({ releaseMode: 'full', source: 'server' });
    expect(services.features.get().features.economy).toBe(true);
    expect(server.callsTo('GET', '/api/app/config')[0].headers.Authorization).toBe('Bearer T1');
    stop();
  });

  it('reads the config again after login (the token changes)', async () => {
    const { services, server } = makeServices({
      [CONFIG_KEY]: { body: BETA_CONFIG },
    });
    const stop = services.startSync();
    await services.session.load();
    await services.login(async () => ({ token: 'G1', user: { id: 2, kind: 'guest', publicName: 'guest1', needsName: false, email: null, provider: null, coins: 0, avatar: null } }));
    await flush();
    expect(server.callsTo('GET', '/api/app/config')).toHaveLength(1);
    expect(services.features.get()).toMatchObject({ releaseMode: 'beta', source: 'server' });
    stop();
  });

  it('a failed call acts as beta: 500 / unexpected shape / 404 from an older server', async () => {
    for (const reply of [{ status: 500, body: { error: 'x' } }, { body: { releaseMode: 'full' } }, { status: 404, body: {} }]) {
      const { services } = makeServices({ [CONFIG_KEY]: reply, 'GET /api/auth/me': { body: { user: {} } } }, { token: { kind: 'guest', value: 'T' } });
      const stop = services.startSync();
      await services.session.load();
      await flush();
      expect(services.features.get()).toMatchObject({ releaseMode: 'beta', source: 'fallback' });
      stop();
    }
  });

  it('after a good answer, a later failure on refresh goes back to beta (not stuck on the last server answer)', async () => {
    const { services, server, local } = makeServices({ [CONFIG_KEY]: { body: FULL_CONFIG } }, { token: { kind: 'member', value: 'T' } });
    const stop = services.startSync();
    await services.session.load();
    await flush();
    expect(services.features.get().features.shop).toBe(true);
    server.set(CONFIG_KEY, { status: 500, body: { error: 'down' } });
    await services.features.refresh();
    expect(services.features.get()).toMatchObject({ releaseMode: 'beta', features: BETA_FEATURES });
    await flush();
    expect(await local.getItem(CACHE_KEY)).toBeNull(); // server ตอบผิดปกติ ≠ ออฟไลน์ → แคชถูกลบ
    stop();
  });

  it('keeps the last good answer and uses it only when the call fails because the device is offline', async () => {
    const { services, server, local } = makeServices({ [CONFIG_KEY]: { body: FULL_CONFIG } }, { token: { kind: 'member', value: 'T' } });
    const stop = services.startSync();
    await services.session.load();
    await flush();
    expect(JSON.parse((await local.getItem(CACHE_KEY)) ?? 'null')).toMatchObject({ releaseMode: 'full' });

    server.set(CONFIG_KEY, 'network-error');
    await services.features.refresh();
    expect(services.features.get()).toMatchObject({ releaseMode: 'full', source: 'cache' });
    stop();
  });

  it('offline with no cache → beta', async () => {
    const { services } = makeServices({ [CONFIG_KEY]: 'network-error' }, { token: { kind: 'guest', value: 'T' } });
    const stop = services.startSync();
    await services.session.load();
    await flush();
    expect(services.features.get()).toMatchObject({ releaseMode: 'beta', source: 'fallback' });
    stop();
  });

  it('a server error drops the cache: a later offline start is beta, not the stale "full"', async () => {
    const { services, server, local } = makeServices({ [CONFIG_KEY]: { body: FULL_CONFIG } }, { token: { kind: 'member', value: 'T' } });
    const stop = services.startSync();
    await services.session.load();
    await flush();
    server.set(CONFIG_KEY, { status: 503, body: {} });
    await services.features.refresh();
    await flush();
    expect(await local.getItem(CACHE_KEY)).toBeNull();
    server.set(CONFIG_KEY, 'network-error');
    await services.features.refresh();
    expect(services.features.get().source).toBe('fallback');
    stop();
  });

  it('a corrupt cache is ignored (beta)', async () => {
    const { services, local } = makeServices({ [CONFIG_KEY]: 'network-error' }, { token: { kind: 'guest', value: 'T' } });
    await local.setItem(CACHE_KEY, '{"releaseMode":"full"');
    const stop = services.startSync();
    await services.session.load();
    await flush();
    expect(services.features.get().source).toBe('fallback');
    stop();
  });

  it('a slow answer that arrives after the token changed is dropped', async () => {
    let release: (() => void) | undefined;
    const { services } = makeServices(
      {
        [CONFIG_KEY]: () => new Promise((resolve) => (release = () => resolve({ body: FULL_CONFIG }))),
      },
      { token: { kind: 'member', value: 'OLD' } },
    );
    const stop = services.startSync();
    await services.session.load();
    await flush();
    await services.session.clear(); // logout ก่อนคำตอบมา
    release?.();
    await flush();
    expect(services.features.get()).toMatchObject({ releaseMode: 'beta', source: 'fallback' });
    stop();
  });

  it('logout returns to beta', async () => {
    const { services } = makeServices({ [CONFIG_KEY]: { body: FULL_CONFIG } }, { token: { kind: 'member', value: 'T' } });
    const stop = services.startSync();
    await services.session.load();
    await flush();
    expect(services.features.get().source).toBe('server');
    await services.session.clear();
    expect(services.features.get()).toMatchObject({ source: 'fallback', features: BETA_FEATURES });
    stop();
  });

  // RM-8 (SA 2026-12-05): 401 ไม่ใช่ความผิดของ config — beta ชั่วคราว เก็บแคช · login ใหม่แล้วถามซ้ำ
  it('401: acts as beta, does NOT use and does NOT drop the cache, and retries after re-authentication', async () => {
    const { services, server, local } = makeServices({ [CONFIG_KEY]: { body: FULL_CONFIG } }, { token: { kind: 'member', value: 'T' } });
    const stop = services.startSync();
    await services.session.load();
    await flush();
    expect(services.features.get().source).toBe('server');
    const cached = await local.getItem(CACHE_KEY);
    expect(cached).not.toBeNull();

    server.set(CONFIG_KEY, { status: 401, body: { error: 'unauthorized' } });
    await services.features.refresh();
    await flush();
    expect(services.features.get()).toMatchObject({ releaseMode: 'beta', source: 'fallback', features: BETA_FEATURES });
    expect(await local.getItem(CACHE_KEY)).toBe(cached); // แคชยังอยู่ ไม่ถูกลบ
    expect(services.session.getToken()).toBeNull(); // ชั้น HTTP ล้าง session → จอพาไป login (re-authenticate)

    // login ใหม่ → token เปลี่ยน → ถามซ้ำเอง
    server.set(CONFIG_KEY, { body: FULL_CONFIG });
    await services.login(async () => ({ token: 'T2', user: { id: 1, kind: 'member', publicName: 'สมชาย', needsName: false, email: null, provider: 'google', coins: 0, avatar: null } }));
    await flush();
    expect(services.features.get()).toMatchObject({ releaseMode: 'full', source: 'server' });
    stop();
  });

  it('401 then offline: the kept cache is usable again once the device is offline with a valid token', async () => {
    const { services, server } = makeServices({ [CONFIG_KEY]: { body: FULL_CONFIG } }, { token: { kind: 'member', value: 'T' } });
    const stop = services.startSync();
    await services.session.load();
    await flush();
    server.set(CONFIG_KEY, { status: 401, body: {} });
    await services.features.refresh();
    await flush();
    server.set(CONFIG_KEY, 'network-error');
    await services.login(async () => ({ token: 'T2', user: { id: 1, kind: 'member', publicName: 'สมชาย', needsName: false, email: null, provider: 'google', coins: 0, avatar: null } }));
    await flush();
    expect(services.features.get()).toMatchObject({ releaseMode: 'full', source: 'cache' });
    stop();
  });

  it('other errors still drop the cache: 404 / 5xx / malformed (not 401)', async () => {
    for (const reply of [{ status: 404, body: {} }, { status: 502, body: {} }, { body: { releaseMode: 'full' } }]) {
      const { services, server, local } = makeServices({ [CONFIG_KEY]: { body: FULL_CONFIG } }, { token: { kind: 'member', value: 'T' } });
      const stop = services.startSync();
      await services.session.load();
      await flush();
      expect(await local.getItem(CACHE_KEY)).not.toBeNull();
      server.set(CONFIG_KEY, reply);
      await services.features.refresh();
      await flush();
      expect(await local.getItem(CACHE_KEY)).toBeNull();
      stop();
    }
  });

  it('the cache is keyed by API_BASE_URL: another server never reuses the first server answer', async () => {
    const local = createMemoryStore();
    const secure = createMemoryStore();
    await secure.setItem(MEMBER_TOKEN_KEY, 'T');
    const build = (apiBaseUrl: string, reply: 'network-error' | { body: unknown }) =>
      createServices({
        apiBaseUrl,
        secure,
        local,
        fetchImpl: (async (url: string) => {
          if (!url.endsWith('/api/app/config')) return { ok: false, status: 404, json: async () => ({}) };
          if (reply === 'network-error') throw new TypeError('Network request failed');
          return { ok: true, status: 200, json: async () => reply.body };
        }) as unknown as typeof fetch,
        io: jest.fn(() => ({ on: jest.fn(), off: jest.fn(), emit: jest.fn(), connect: jest.fn(), disconnect: jest.fn(), connected: false, active: false })) as never,
      });

    const a = build('https://a.example.test', { body: FULL_CONFIG });
    const stopA = a.startSync();
    await a.session.load();
    await flush();
    expect(a.features.get()).toMatchObject({ releaseMode: 'full', source: 'server' });
    stopA();
    expect(await local.getItem(appConfigCacheKey('https://a.example.test'))).not.toBeNull();
    expect(await local.getItem(APP_CONFIG_CACHE_KEY)).toBeNull(); // ไม่มี key ที่ไม่ผูก server

    // server B ออฟไลน์ → ต้องไม่ได้ "full" ของ A
    const b = build('https://b.example.test', 'network-error');
    const stopB = b.startSync();
    await b.session.load();
    await flush();
    expect(b.features.get()).toMatchObject({ releaseMode: 'beta', source: 'fallback' });
    stopB();

    // กลับมาที่ A (ออฟไลน์) ยังใช้แคชของ A ได้ · trailing slash ไม่ทำให้ key เปลี่ยน
    const a2 = build('https://a.example.test/', 'network-error');
    const stopA2 = a2.startSync();
    await a2.session.load();
    await flush();
    expect(a2.features.get()).toMatchObject({ releaseMode: 'full', source: 'cache' });
    stopA2();
  });
});

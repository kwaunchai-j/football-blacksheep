import { entryGate } from '../src/auth/entryGate';
import { flush, makeServices, makeUser } from '../test-utils/harness';

const ME = 'GET /api/auth/me';

describe('user store', () => {
  it('asks /me at launch with a stored token', async () => {
    const { services, server } = makeServices({ [ME]: { body: { user: makeUser({ publicName: 'นักเตะ' }) } } }, { token: { kind: 'member', value: 'T' } });
    const stop = services.startSync();
    await services.session.load();
    await flush();
    expect(services.user.get()).toMatchObject({ status: 'ready', user: { publicName: 'นักเตะ' } });
    expect(server.callsTo('GET', '/api/auth/me')).toHaveLength(1);
    stop();
  });

  it('does not ask /me again right after login — the login response is the user (no loading flash)', async () => {
    const { services, server } = makeServices({ [ME]: { body: { user: makeUser() } } });
    const stop = services.startSync();
    await services.session.load();
    await services.login(async () => ({ token: 'T2', user: makeUser({ publicName: 'ใหม่', needsName: true }) }));
    await flush();
    expect(services.user.get()).toMatchObject({ status: 'ready', user: { publicName: 'ใหม่', needsName: true } });
    expect(server.callsTo('GET', '/api/auth/me')).toHaveLength(0);
    stop();
  });

  it('a network failure at launch is an error state — the session is kept (no bounce to login)', async () => {
    const { services } = makeServices({ [ME]: 'network-error' }, { token: { kind: 'member', value: 'T' } });
    const stop = services.startSync();
    await services.session.load();
    await flush();
    expect(services.user.get().status).toBe('error');
    expect(services.session.getToken()).toBe('T');
    expect(entryGate({ age: 'adult', deletion: null, sessionLoaded: true, session: services.session.get(), user: services.user.get() })).toBe('error');
    stop();
  });

  it('a 401 from /me clears the session and the store goes idle', async () => {
    const { services } = makeServices({ [ME]: { status: 401, body: { error: 'x' } } }, { token: { kind: 'guest', value: 'DEAD' } });
    const stop = services.startSync();
    await services.session.load();
    await flush();
    expect(services.session.getToken()).toBeNull();
    expect(services.user.get().status).toBe('idle');
    stop();
  });

  it('logout resets to idle; set() replaces the user with the server answer', async () => {
    const { services } = makeServices({ [ME]: { body: { user: makeUser() } } }, { token: { kind: 'member', value: 'T' } });
    const stop = services.startSync();
    await services.session.load();
    await flush();
    services.user.set(makeUser({ publicName: 'ชื่อใหม่' }));
    expect(services.user.get().user?.publicName).toBe('ชื่อใหม่');
    await services.session.clear();
    expect(services.user.get()).toMatchObject({ status: 'idle', user: null });
    stop();
  });
});

describe('entryGate (PN-7)', () => {
  const ready = (user: ReturnType<typeof makeUser>) => ({ status: 'ready' as const, user, error: null });
  const idle = { status: 'idle' as const, user: null, error: null };
  const loading = { status: 'loading' as const, user: null, error: null };

  it('waits until the session is read', () => {
    expect(entryGate({ age: 'adult', deletion: null, sessionLoaded: false, session: null, user: idle })).toBe('booting');
  });
  it('no token → login', () => {
    expect(entryGate({ age: 'adult', deletion: null, sessionLoaded: true, session: null, user: idle })).toBe('login');
  });
  it('token but user not known yet → booting (no login flash)', () => {
    expect(entryGate({ age: 'adult', deletion: null, sessionLoaded: true, session: { token: 'T', kind: 'member' }, user: loading })).toBe('booting');
  });
  it('a member who has not set a public name is held at set-name; once set → app', () => {
    const session = { token: 'T', kind: 'member' as const };
    expect(entryGate({ age: 'adult', deletion: null, sessionLoaded: true, session, user: ready(makeUser({ needsName: true })) })).toBe('set-name');
    expect(entryGate({ age: 'adult', deletion: null, sessionLoaded: true, session, user: ready(makeUser({ needsName: false })) })).toBe('app');
  });
  it('a guest never goes to set-name (GA-4 · PN-10)', () => {
    expect(entryGate({ age: 'adult', deletion: null, sessionLoaded: true, session: { token: 'T', kind: 'guest' }, user: ready(makeUser({ kind: 'guest', needsName: true })) })).toBe('app');
  });
});

import { createMemoryStore, GUEST_TOKEN_KEY, MEMBER_TOKEN_KEY } from '../src/auth/storage';
import { createServices } from '../src/services';

function response(status: number, body: unknown = {}): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as unknown as Response;
}

function setup(fetchImpl: jest.Mock) {
  const secure = createMemoryStore();
  const local = createMemoryStore();
  const services = createServices({ apiBaseUrl: 'https://api.example.test', secure, local, fetchImpl: fetchImpl as unknown as typeof fetch });
  return { secure, local, services };
}

function makeIo() {
  const sockets: { auth: { token?: string }; connected: boolean; active: boolean; fire: (e: string, ...a: unknown[]) => void }[] = [];
  const io = jest.fn((_url: string, opts: { auth: { token: string } }) => {
    const listeners = new Map<string, ((...a: unknown[]) => void)[]>();
    const s = {
      auth: opts.auth as { token?: string },
      connected: true,
      active: false,
      on: (e: string, h: (...a: unknown[]) => void) => void listeners.set(e, [...(listeners.get(e) ?? []), h]),
      off: jest.fn(),
      emit: jest.fn(),
      connect: jest.fn(() => {
        s.connected = true;
      }),
      disconnect: jest.fn(() => {
        s.connected = false;
      }),
      fire: (e: string, ...a: unknown[]) => (listeners.get(e) ?? []).forEach((h) => h(...a)),
    };
    sockets.push(s);
    return s;
  });
  return { io, sockets };
}

function setupWithIo(fetchImpl: jest.Mock, io: unknown) {
  const secure = createMemoryStore();
  const local = createMemoryStore();
  const services = createServices({
    apiBaseUrl: 'https://api.example.test',
    secure,
    local,
    fetchImpl: fetchImpl as unknown as typeof fetch,
    io: io as never,
  });
  return { secure, local, services };
}

const flush = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

const user = (kind: 'guest' | 'member') => ({
  id: 1, kind, publicName: 'x', needsName: false, email: null, provider: null, coins: 0, avatar: null,
});

describe('createServices wiring (T-1204)', () => {
  it('acceptLogin stores the token by the server-declared account kind', async () => {
    const { secure, local, services } = setup(jest.fn());
    await services.acceptLogin({ token: 'g', user: user('guest') });
    expect(local.dump()).toEqual({ [GUEST_TOKEN_KEY]: 'g' });
    await services.acceptLogin({ token: 'm', user: user('member') });
    expect(secure.dump()).toEqual({ [MEMBER_TOKEN_KEY]: 'm' });
    expect(local.dump()).toEqual({});
  });

  it('a 401 on any authenticated call drops the token (go to login)', async () => {
    const fetchImpl = jest.fn(async () => response(401, { error: 'กรุณาเข้าสู่ระบบก่อน' }));
    const { secure, services } = setup(fetchImpl);
    await services.acceptLogin({ token: 'm', user: user('member') });
    await expect(services.api.get('/api/wallet')).rejects.toMatchObject({ status: 401 });
    expect(services.session.get()).toBeNull();
    expect(secure.dump()).toEqual({});
  });

  it('signOut calls logout with Bearer then clears the local token', async () => {
    const fetchImpl = jest.fn(async () => response(204));
    const { secure, services } = setup(fetchImpl);
    await services.acceptLogin({ token: 'm', user: user('member') });
    await services.signOut();
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, { method: string; headers: Record<string, string> }];
    expect(url).toBe('https://api.example.test/api/auth/logout');
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer m');
    expect(services.session.get()).toBeNull();
    expect(secure.dump()).toEqual({});
  });

  it('signOut still clears the local token when the server cannot be reached', async () => {
    const fetchImpl = jest.fn(async () => {
      throw new TypeError('Network request failed');
    });
    const { services } = setup(fetchImpl);
    await services.acceptLogin({ token: 'm', user: user('member') });
    await services.signOut();
    expect(services.session.get()).toBeNull();
  });

  it('guest handshake UNAUTHORIZED: a 5xx or network error from /api/auth/me never wipes the guest token (security #46)', async () => {
    for (const fetchImpl of [
      jest.fn(async () => response(500, { error: 'boom' })),
      jest.fn(async () => {
        throw new TypeError('Network request failed');
      }),
    ]) {
      const fakeSocket = makeIo();
      const { local, services } = setupWithIo(fetchImpl, fakeSocket.io);
      await services.acceptLogin({ token: 'g', user: user('guest') });
      services.socket.connect();
      fakeSocket.sockets[0].fire('connect_error', Object.assign(new Error('unauthorized'), { data: { code: 'UNAUTHORIZED' } }));
      await flush();
      expect(fetchImpl).toHaveBeenCalledTimes(1);
      expect((fetchImpl.mock.calls[0] as unknown as [string])[0]).toBe('https://api.example.test/api/auth/me');
      expect(services.session.getToken()).toBe('g');
      expect(local.dump()).toEqual({ [GUEST_TOKEN_KEY]: 'g' });
    }
  });

  it('guest handshake UNAUTHORIZED confirmed by 401 from /api/auth/me wipes the token', async () => {
    const fakeSocket = makeIo();
    const { local, services } = setupWithIo(jest.fn(async () => response(401, { error: 'x' })), fakeSocket.io);
    await services.acceptLogin({ token: 'g', user: user('guest') });
    services.socket.connect();
    fakeSocket.sockets[0].fire('connect_error', Object.assign(new Error('unauthorized'), { data: { code: 'UNAUTHORIZED' } }));
    await flush();
    expect(services.session.get()).toBeNull();
    expect(local.dump()).toEqual({});
  });

  it('GA-5 race: server cuts the old socket mid-upgrade; the old guest token being rejected does not flash the login screen', async () => {
    const fakeSocket = makeIo();
    let resolveLogin!: (r: Response) => void;
    const fetchImpl = jest.fn((url: string) =>
      url.endsWith('/api/auth/me')
        ? Promise.resolve(response(401, { error: 'x' }))
        : new Promise<Response>((res) => {
            resolveLogin = res;
          }),
    );
    const { secure, services } = setupWithIo(fetchImpl as unknown as jest.Mock, fakeSocket.io);
    await services.acceptLogin({ token: 'g', user: user('guest') });
    services.socket.connect();
    const states: unknown[] = [];
    services.session.subscribe((st) => states.push(st));

    const loginPromise = services.login(() => services.api.post('/api/auth/google', {}, { auth: false }) as never);
    const s = fakeSocket.sockets[0];
    s.connected = false;
    s.fire('disconnect', 'io server disconnect');
    s.fire('connect_error', Object.assign(new Error('unauthorized'), { data: { code: 'UNAUTHORIZED' } }));
    await flush();
    expect(services.session.getToken()).toBe('g'); // ยังไม่ถูกล้าง

    resolveLogin(response(200, { token: 'm', user: user('member') }));
    await loginPromise;
    await flush();
    expect(states.some((st) => st === null)).toBe(false);
    expect(services.session.get()).toEqual({ token: 'm', kind: 'member' });
    expect(secure.dump()).toEqual({ [MEMBER_TOKEN_KEY]: 'm' });
    expect(s.auth).toEqual({ token: 'm' });
  });

  it('login() that fails releases the hold and applies the rejection if the old token is really dead', async () => {
    const { services } = setup(jest.fn(async () => response(401, { error: 'x' })));
    await services.acceptLogin({ token: 'm', user: user('member') });
    await expect(
      services.login(async () => {
        await services.session.invalidate('m'); // เช่น 401 ของ token เก่าระหว่างรอ
        throw new Error('login failed');
      }),
    ).rejects.toThrow('login failed');
    expect(services.session.get()).toBeNull();
  });

  it('exposes a stable pid from the local (AsyncStorage) store', async () => {
    const { services } = setup(jest.fn());
    expect(await services.getPid()).toBe(await services.getPid());
  });
});

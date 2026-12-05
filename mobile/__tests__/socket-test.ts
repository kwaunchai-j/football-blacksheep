import { createSessionStore } from '../src/auth/session';
import { createMemoryStore } from '../src/auth/storage';
import { RETRY_BASE_MS, RETRY_MAX_MS, createSocketManager, isUnauthorizedError, type TokenVerdict } from '../src/realtime/socket';

type Fn = (...args: unknown[]) => void;

function fakeIo() {
  const sockets: ReturnType<typeof makeSocket>[] = [];
  function makeSocket(opts: { auth: { token: string } }) {
    const listeners = new Map<string, Fn[]>();
    const s = {
      opts,
      auth: opts.auth as { token?: string },
      connected: false,
      active: false, // server ปฏิเสธใน middleware → socket.io ไม่ต่อเอง (transport error ให้ตั้ง true)
      on: jest.fn((e: string, h: Fn) => void listeners.set(e, [...(listeners.get(e) ?? []), h])),
      off: jest.fn((e: string, h: Fn) => void listeners.set(e, (listeners.get(e) ?? []).filter((x) => x !== h))),
      emit: jest.fn(),
      connect: jest.fn(() => {
        s.connected = true;
      }),
      disconnect: jest.fn(() => {
        s.connected = false;
      }),
      fire: (e: string, ...args: unknown[]) => (listeners.get(e) ?? []).forEach((h) => h(...args)),
    };
    return s;
  }
  const io = jest.fn((_url: string, opts: { auth: { token: string } }) => {
    const s = makeSocket(opts);
    s.connected = true;
    sockets.push(s);
    return s;
  });
  return { io, sockets };
}

function setup(verdict: TokenVerdict | Error = 'rejected') {
  const session = createSessionStore({ secure: createMemoryStore(), local: createMemoryStore() });
  const { io, sockets } = fakeIo();
  const confirmRejected = jest.fn(async (_token: string): Promise<TokenVerdict> => {
    if (verdict instanceof Error) throw verdict;
    return verdict;
  });
  const manager = createSocketManager({ apiBaseUrl: 'https://api.example.test', session, confirmRejected, io: io as never });
  return { session, manager, io, sockets, confirmRejected };
}

const handshakeError = (code: string) => Object.assign(new Error(code.toLowerCase()), { data: { code } });
// connect_error จริง = ยังไม่ได้ต่อ (fake io ตั้ง connected=true ตอนสร้าง จึงต้องปิดก่อน)
const fail = (s: { connected: boolean; fire: (e: string, ...a: unknown[]) => void }, err: unknown) => {
  s.connected = false;
  s.fire('connect_error', err);
};
const flush = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};

// TP-1204 ข้อ 2 + 4
describe('socket manager (MA-6)', () => {
  it('connects with the base URL, auth: { token } and websocket-only transport', async () => {
    const { session, manager, io } = setup();
    await session.save('tok-1', 'member');
    manager.connect();
    expect(io).toHaveBeenCalledTimes(1);
    expect(io).toHaveBeenCalledWith('https://api.example.test', { auth: { token: 'tok-1' }, transports: ['websocket'] });
  });

  it('works for guest tokens too (every socket carries a token)', async () => {
    const { session, manager, io } = setup();
    await session.save('guest-tok', 'guest');
    manager.connect();
    expect(io.mock.calls[0][1]).toMatchObject({ auth: { token: 'guest-tok' } });
  });

  it('does not attempt a connection without a token', () => {
    const { manager, io } = setup();
    expect(manager.connect()).toBeNull();
    expect(io).not.toHaveBeenCalled();
    expect(manager.emit('joinQueue', {})).toBe(false);
  });

  it('connects by itself once a token arrives after connect() was requested', async () => {
    const { session, manager, io } = setup();
    manager.connect();
    await session.save('tok-1', 'guest');
    expect(io).toHaveBeenCalledTimes(1);
  });

  it('does not connect on login if connect() was never requested, or after disconnect()', async () => {
    const { session, manager, io } = setup();
    await session.save('a', 'member');
    expect(io).not.toHaveBeenCalled();
    manager.connect();
    manager.disconnect();
    await session.save('b', 'member');
    expect(io).toHaveBeenCalledTimes(1);
  });

  it('keeps listeners registered before and after the socket exists, and unsubscribes', async () => {
    const { session, manager, sockets } = setup();
    const early = jest.fn();
    const off = manager.on('playerList', early);
    await session.save('t', 'member');
    manager.connect();
    const late = jest.fn();
    manager.on('roomState', late);
    sockets[0].fire('playerList', 1);
    sockets[0].fire('roomState', 2);
    expect(early).toHaveBeenCalledWith(1);
    expect(late).toHaveBeenCalledWith(2);
    off();
    sockets[0].fire('playerList', 3);
    expect(early).toHaveBeenCalledTimes(1);
  });

  it('emits through the socket when present', async () => {
    const { session, manager, sockets } = setup();
    await session.save('t', 'member');
    manager.connect();
    expect(manager.emit('joinQueue', { pid: 'p' })).toBe(true);
    expect(sockets[0].emit).toHaveBeenCalledWith('joinQueue', { pid: 'p' });
  });
});

describe('socket manager — token revocation (MA-16)', () => {
  it('detects the server handshake rejection', () => {
    expect(isUnauthorizedError({ message: 'unauthorized', data: { code: 'UNAUTHORIZED' } })).toBe(true);
    expect(isUnauthorizedError(new Error('unauthorized'))).toBe(true);
    expect(isUnauthorizedError(new Error('xhr poll error'))).toBe(false);
    expect(isUnauthorizedError(null)).toBe(false);
  });

  it('SERVICE_UNAVAILABLE is not unauthorized, even if the message says so', () => {
    expect(isUnauthorizedError(handshakeError('SERVICE_UNAVAILABLE'))).toBe(false);
    expect(isUnauthorizedError(Object.assign(new Error('unauthorized'), { data: { code: 'SERVICE_UNAVAILABLE' } }))).toBe(false);
  });

  it('clears the session when the handshake is rejected with unauthorized', async () => {
    const { session, manager, sockets } = setup();
    await session.save('dead', 'member');
    manager.connect();
    sockets[0].fire('connect_error', Object.assign(new Error('unauthorized'), { data: { code: 'UNAUTHORIZED' } }));
    await Promise.resolve();
    expect(session.get()).toBeNull();
    expect(sockets[0].disconnect).toHaveBeenCalled(); // session ถูกล้าง → socket ถูกปิด
  });

  it('keeps the session on ordinary network errors', async () => {
    const { session, manager, sockets } = setup();
    await session.save('t', 'member');
    manager.connect();
    sockets[0].fire('connect_error', new Error('websocket error'));
    await Promise.resolve();
    expect(session.getToken()).toBe('t');
  });

  it('disconnects the socket when the session is cleared (logout)', async () => {
    const { session, manager, sockets } = setup();
    await session.save('t', 'member');
    manager.connect();
    await session.clear();
    expect(sockets[0].disconnect).toHaveBeenCalled();
    expect(manager.isConnected()).toBe(false);
  });

  it('reconnects after a server-side cut (io server disconnect) using the current token', async () => {
    const { session, manager, sockets } = setup();
    await session.save('t', 'member');
    manager.connect();
    sockets[0].connected = false;
    sockets[0].fire('disconnect', 'io server disconnect');
    expect(sockets[0].connect).toHaveBeenCalled();
    expect(sockets[0].auth).toEqual({ token: 't' });
  });

  it('does not auto-reconnect after a client-initiated disconnect', async () => {
    const { session, manager, sockets } = setup();
    await session.save('t', 'member');
    manager.connect();
    manager.disconnect();
    sockets[0].fire('disconnect', 'io client disconnect');
    expect(sockets[0].connect).not.toHaveBeenCalled();
  });

  it('GA-5: a new token after upgrade reconnects the same socket with the new token', async () => {
    const { session, manager, sockets, io } = setup();
    await session.save('guest-tok', 'guest');
    manager.connect();
    await session.save('member-tok', 'member');
    expect(io).toHaveBeenCalledTimes(1);
    expect(sockets[0].disconnect).toHaveBeenCalled();
    expect(sockets[0].auth).toEqual({ token: 'member-tok' });
    expect(sockets[0].connect).toHaveBeenCalled();
  });
});

// security #46 — ล้าง token เฉพาะการปฏิเสธที่แน่ชัด
describe('socket manager — only a definite rejection wipes the token (security #46)', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('member + UNAUTHORIZED: wipes immediately, no confirmation needed', async () => {
    const { session, manager, sockets, confirmRejected } = setup();
    await session.save('dead', 'member');
    manager.connect();
    fail(sockets[0], handshakeError('UNAUTHORIZED'));
    await flush();
    expect(session.get()).toBeNull();
    expect(confirmRejected).not.toHaveBeenCalled();
    jest.advanceTimersByTime(RETRY_MAX_MS * 2);
    expect(sockets[0].connect).not.toHaveBeenCalled(); // ไม่มี token แล้วไม่ต่อใหม่
  });

  it('guest + UNAUTHORIZED: confirms first, wipes only when the server confirms (rejected)', async () => {
    const { session, manager, sockets, confirmRejected } = setup('rejected');
    await session.save('guest-dead', 'guest');
    manager.connect();
    fail(sockets[0], handshakeError('UNAUTHORIZED'));
    await flush();
    expect(confirmRejected).toHaveBeenCalledWith('guest-dead');
    expect(session.get()).toBeNull();
  });

  it.each<[string, TokenVerdict | Error]>([
    ['network error / 5xx on confirmation (unknown)', 'unknown'],
    ['confirmation says the token is still valid', 'valid'],
    ['confirmation throws', new Error('boom')],
  ])('guest + UNAUTHORIZED but %s: keeps the token and retries', async (_name, verdict) => {
    const { session, manager, sockets } = setup(verdict);
    await session.save('guest-tok', 'guest');
    manager.connect();
    fail(sockets[0], handshakeError('UNAUTHORIZED'));
    await flush();
    expect(session.getToken()).toBe('guest-tok');
    expect(session.get()?.kind).toBe('guest');
    jest.advanceTimersByTime(RETRY_BASE_MS);
    expect(sockets[0].connect).toHaveBeenCalledTimes(1);
    expect(sockets[0].auth).toEqual({ token: 'guest-tok' });
  });

  it.each(['member', 'guest'] as const)('%s + SERVICE_UNAVAILABLE: keeps the token, never asks /me, retries', async (kind) => {
    const { session, manager, sockets, confirmRejected } = setup();
    await session.save('tok', kind);
    manager.connect();
    fail(sockets[0], handshakeError('SERVICE_UNAVAILABLE'));
    await flush();
    expect(session.getToken()).toBe('tok');
    expect(confirmRejected).not.toHaveBeenCalled();
    jest.advanceTimersByTime(RETRY_BASE_MS);
    expect(sockets[0].connect).toHaveBeenCalledTimes(1);
  });

  it('retries with exponential backoff capped at the maximum, and resets after a successful connect', async () => {
    const { session, manager, sockets } = setup();
    await session.save('tok', 'member');
    manager.connect();
    const s = sockets[0];
    const failAndWait = async (ms: number) => {
      fail(s, handshakeError('SERVICE_UNAVAILABLE'));
      await flush();
      jest.advanceTimersByTime(ms - 1);
      expect(s.connect).toHaveBeenCalledTimes(connects);
      jest.advanceTimersByTime(1);
      connects += 1;
      expect(s.connect).toHaveBeenCalledTimes(connects);
    };
    let connects = 0;
    await failAndWait(1000);
    await failAndWait(2000);
    await failAndWait(4000);
    for (let i = 0; i < 5; i++) await failAndWait(Math.min(8000 * 2 ** i, RETRY_MAX_MS)); // 8s 16s 30s 30s 30s
    s.fire('connect'); // ต่อได้ → นับใหม่
    await failAndWait(1000);
  });

  it('plain transport errors are left to socket.io (no double retry) and keep the token', async () => {
    const { session, manager, sockets } = setup();
    await session.save('tok', 'guest');
    manager.connect();
    sockets[0].active = true; // socket.io กำลังต่อเองอยู่
    fail(sockets[0], new Error('websocket error'));
    await flush();
    jest.advanceTimersByTime(RETRY_MAX_MS * 2);
    expect(session.getToken()).toBe('tok');
    expect(sockets[0].connect).not.toHaveBeenCalled();
  });

  it('a retry is cancelled by logout and by disconnect()', async () => {
    const a = setup();
    await a.session.save('tok', 'member');
    a.manager.connect();
    fail(a.sockets[0], handshakeError('SERVICE_UNAVAILABLE'));
    await flush();
    await a.session.clear();
    jest.advanceTimersByTime(RETRY_MAX_MS);
    expect(a.sockets[0].connect).not.toHaveBeenCalled();

    const b = setup();
    await b.session.save('tok', 'member');
    b.manager.connect();
    fail(b.sockets[0], handshakeError('SERVICE_UNAVAILABLE'));
    await flush();
    b.manager.disconnect();
    jest.advanceTimersByTime(RETRY_MAX_MS);
    expect(b.sockets[0].connect).not.toHaveBeenCalled();
  });

  it('a stale rejection (token already replaced) wipes nothing', async () => {
    const { session, manager, sockets } = setup();
    await session.save('old', 'member');
    manager.connect();
    const s = sockets[0];
    await session.save('new', 'member');
    s.auth = { token: 'old' };
    fail(s, handshakeError('UNAUTHORIZED'));
    await flush();
    expect(session.getToken()).toBe('new');
  });
});

// #66 — GA-5: หลัง commit การอัปเกรด server ตัด socket เก่า → ต่อใหม่ด้วย token guest เก่าก่อนที่ response login จะมาถึง
describe('socket manager — GA-5 upgrade race (#66)', () => {
  it('a rejection of the old guest token while login is in flight does not clear the session (no login-screen flash)', async () => {
    const { session, manager, sockets } = setup('rejected');
    await session.save('guest-tok', 'guest');
    manager.connect();
    const states: unknown[] = [];
    session.subscribe((st) => states.push(st));

    const release = session.hold(); // login/upgrade กำลังบิน
    sockets[0].connected = false;
    sockets[0].fire('disconnect', 'io server disconnect'); // server ตัดหลัง commit
    fail(sockets[0], handshakeError('UNAUTHORIZED')); // ต่อใหม่ด้วย token เก่า → ถูกปฏิเสธ
    await flush();
    expect(session.getToken()).toBe('guest-tok');
    expect(states).toEqual([]); // ไม่มีช่วงที่ session เป็น null

    await session.save('member-tok', 'member'); // response login มาถึง
    await release();
    expect(states.every((st) => st !== null)).toBe(true);
    expect(session.get()).toEqual({ token: 'member-tok', kind: 'member' });
    expect(sockets[0].auth).toEqual({ token: 'member-tok' });
    expect(sockets[0].connect).toHaveBeenCalled();
  });
});

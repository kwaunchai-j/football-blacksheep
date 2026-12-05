import { getOrCreatePid } from '../src/auth/pid';
import { createSessionStore } from '../src/auth/session';
import { GUEST_TOKEN_KEY, MEMBER_TOKEN_KEY, PID_KEY, createMemoryStore } from '../src/auth/storage';

// expo-crypto เป็น native module — ตัวปลอมที่คืนค่าคงที่ (ใช้เฉพาะทางถอยของ pid)
jest.mock('expo-crypto', () => ({ randomUUID: () => 'uuid-from-expo-crypto' }));

function setup() {
  const secure = createMemoryStore();
  const local = createMemoryStore();
  return { secure, local, session: createSessionStore({ secure, local }) };
}

// TP-1204 ข้อ 3: token สมาชิกเก็บใน secure-store · token guest และ pid เก็บใน AsyncStorage (ห้ามสลับ)
describe('session token storage per account kind (MA-5)', () => {
  it('stores a member token only in secure storage', async () => {
    const { secure, local, session } = setup();
    await session.save('member-tok', 'member');
    expect(secure.dump()).toEqual({ [MEMBER_TOKEN_KEY]: 'member-tok' });
    expect(local.dump()).toEqual({});
    expect(session.get()).toEqual({ token: 'member-tok', kind: 'member' });
  });

  it('stores a guest token only in AsyncStorage', async () => {
    const { secure, local, session } = setup();
    await session.save('guest-tok', 'guest');
    expect(local.dump()).toEqual({ [GUEST_TOKEN_KEY]: 'guest-tok' });
    expect(secure.dump()).toEqual({});
    expect(session.getToken()).toBe('guest-tok');
  });

  it('upgrading guest to member moves the token and removes the dead guest token', async () => {
    const { secure, local, session } = setup();
    await session.save('guest-tok', 'guest');
    expect(await session.readGuestToken()).toBe('guest-tok'); // ใช้ส่งเป็น guestToken ตอนสมัคร
    await session.save('member-tok', 'member');
    expect(local.dump()).toEqual({});
    expect(secure.dump()).toEqual({ [MEMBER_TOKEN_KEY]: 'member-tok' });
  });

  it('load() restores kind from where the token lives, preferring member', async () => {
    const a = setup();
    await a.local.setItem(GUEST_TOKEN_KEY, 'g');
    expect(await a.session.load()).toEqual({ token: 'g', kind: 'guest' });

    const b = setup();
    await b.secure.setItem(MEMBER_TOKEN_KEY, 'm');
    await b.local.setItem(GUEST_TOKEN_KEY, 'g');
    expect(await b.session.load()).toEqual({ token: 'm', kind: 'member' });

    expect(await setup().session.load()).toBeNull();
  });

  it('load() treats an unreadable secure store as no member token without deleting anything', async () => {
    const { secure, local, session } = setup();
    secure.getItem = async () => {
      throw new Error('keychain unavailable');
    };
    await local.setItem(GUEST_TOKEN_KEY, 'g');
    expect(await session.load()).toEqual({ token: 'g', kind: 'guest' });
  });

  it('clear() removes both and notifies subscribers', async () => {
    const { secure, local, session } = setup();
    const seen: unknown[] = [];
    session.subscribe((s) => seen.push(s));
    await session.save('m', 'member');
    await session.clear();
    expect(secure.dump()).toEqual({});
    expect(local.dump()).toEqual({});
    expect(seen).toEqual([{ token: 'm', kind: 'member' }, null]);
  });
});

describe('session.invalidate (401 / revocation — MA-16)', () => {
  it('drops the token that was rejected', async () => {
    const { secure, session } = setup();
    await session.save('m', 'member');
    expect(await session.invalidate('m')).toBe(true);
    expect(session.get()).toBeNull();
    expect(secure.dump()).toEqual({});
  });

  it('ignores a rejection of an older token (new login already happened)', async () => {
    const { session } = setup();
    await session.save('new', 'member');
    expect(await session.invalidate('old')).toBe(false);
    expect(session.getToken()).toBe('new');
  });
});

describe('pid for reconnect grace (MA-6)', () => {
  it('creates a pid once, keeps it in the local (AsyncStorage) store, and reuses it', async () => {
    const { secure, local } = setup();
    const pid = await getOrCreatePid(local);
    expect(pid.length).toBeGreaterThan(0);
    expect(pid.length).toBeLessThanOrEqual(100); // MAX_PID_LENGTH ของ server
    expect(local.dump()).toEqual({ [PID_KEY]: pid });
    expect(secure.dump()).toEqual({});
    expect(await getOrCreatePid(local)).toBe(pid);
  });

  it('without crypto.randomUUID it asks expo-crypto (CSPRNG) — never Math.random', async () => {
    const { local } = setup();
    const original = (globalThis as { crypto?: unknown }).crypto;
    Object.defineProperty(globalThis, 'crypto', { value: undefined, configurable: true });
    const random = jest.spyOn(Math, 'random');
    try {
      expect(await getOrCreatePid(local)).toBe('uuid-from-expo-crypto');
      expect(random).not.toHaveBeenCalled();
    } finally {
      Object.defineProperty(globalThis, 'crypto', { value: original, configurable: true });
      random.mockRestore();
    }
  });

  it('returns one pid for concurrent first calls', async () => {
    const { local } = setup();
    const [a, b] = await Promise.all([getOrCreatePid(local), getOrCreatePid(local)]);
    expect(a).toBe(b);
  });
});

// #66: hold ระหว่าง login/อัปเกรด
describe('session hold while a login is in flight (#66)', () => {
  it('defers invalidate of the current token and drops it when a new token arrives', async () => {
    const { local, session } = setup();
    await session.save('guest-tok', 'guest');
    const release = session.hold();
    expect(await session.invalidate('guest-tok')).toBe(false);
    expect(session.getToken()).toBe('guest-tok');
    await session.save('member-tok', 'member');
    await release();
    expect(session.get()).toEqual({ token: 'member-tok', kind: 'member' });
    expect(local.dump()).toEqual({});
  });

  it('applies the deferred invalidate on release when the login failed and the token is still current', async () => {
    const { session } = setup();
    await session.save('dead', 'member');
    const release = session.hold();
    await session.invalidate('dead');
    expect(session.getToken()).toBe('dead');
    await release();
    expect(session.get()).toBeNull();
  });

  it('waits for every hold, ignores a double release, and does nothing when nothing was rejected', async () => {
    const { session } = setup();
    await session.save('t', 'member');
    const a = session.hold();
    const b = session.hold();
    await session.invalidate('t');
    await a();
    await a();
    expect(session.getToken()).toBe('t');
    await b();
    expect(session.get()).toBeNull();

    await session.save('u', 'member');
    await session.hold()();
    expect(session.getToken()).toBe('u');
  });

  it('explicit clear() forgets a pending rejection', async () => {
    const { session } = setup();
    await session.save('t', 'member');
    const release = session.hold();
    await session.invalidate('t');
    await session.clear();
    await session.save('t', 'member'); // same string, new login
    await release();
    expect(session.getToken()).toBe('t');
  });
});

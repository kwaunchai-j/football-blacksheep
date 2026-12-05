import { createLoginActions } from '../src/auth/loginActions';
import { DEVICE_SECRET_PATTERN } from '../src/auth/guestDevice';
import type { AppleAdapter, CryptoAdapter, GoogleAdapter } from '../src/auth/nativeProviders';
import { GUEST_DEVICE_SECRET_KEY, GUEST_TOKEN_KEY } from '../src/auth/storage';
import { makeServices, makeUser } from '../test-utils/harness';

const guestUser = makeUser({ kind: 'guest', publicName: 'guest1', email: null, provider: null });
const memberUser = makeUser({ needsName: true });

const crypto: CryptoAdapter = {
  randomBytes: (n) => Uint8Array.from({ length: n }, (_, i) => (i * 7 + 3) % 256),
  sha256Hex: async (s) => `sha256(${s})`,
};

function setup(handlers: Parameters<typeof makeServices>[0], over: { google?: Partial<GoogleAdapter>; apple?: AppleAdapter | null } = {}) {
  const h = makeServices(handlers);
  const google: GoogleAdapter = { configured: true, getIdToken: jest.fn(async () => 'GID'), ...over.google };
  const apple = over.apple === undefined ? ({ isAvailable: async () => true, signIn: jest.fn(async () => ({ identityToken: 'AID', fullName: null })) } as AppleAdapter) : over.apple;
  const actions = createLoginActions({ services: h.services, local: h.local, google, apple, crypto });
  return { ...h, actions, google, apple };
}

describe('guest login (GA-2)', () => {
  it('creates a 256-bit device secret in AsyncStorage (local store), posts it without a Bearer, and stores the guest token locally', async () => {
    const { actions, server, local, secure, services } = setup({ 'POST /api/auth/guest': { body: { token: 'GT', user: guestUser } } });
    await actions.guest();
    const call = server.callsTo('POST', '/api/auth/guest')[0];
    const secret = await local.getItem(GUEST_DEVICE_SECRET_KEY);
    expect(secret).toMatch(DEVICE_SECRET_PATTERN);
    expect(secret).toHaveLength(64);
    expect(call.body).toEqual({ deviceSecret: secret });
    expect(call.headers.Authorization).toBeUndefined();
    expect(await secure.getItem(GUEST_DEVICE_SECRET_KEY)).toBeNull(); // ไม่ใช่ SecureStore
    expect(await local.getItem(GUEST_TOKEN_KEY)).toBe('GT');
    expect(services.session.get()).toEqual({ token: 'GT', kind: 'guest' });
  });

  it('reuses the same device secret on the next guest login (sign out → back in as the same guest)', async () => {
    const { actions, server, services } = setup({ 'POST /api/auth/guest': { body: { token: 'GT', user: guestUser } }, 'POST /api/auth/logout': { status: 204 } });
    await actions.guest();
    await services.signOut();
    await actions.guest();
    const [a, b] = server.callsTo('POST', '/api/auth/guest');
    expect(a.body?.deviceSecret).toBe(b.body?.deviceSecret);
  });

  it('a server failure leaves no session and rethrows (the hold is released)', async () => {
    const { actions, services } = setup({ 'POST /api/auth/guest': { status: 429, body: { error: 'ลองใหม่ภายหลัง' } } });
    await expect(actions.guest()).rejects.toMatchObject({ status: 429, message: 'ลองใหม่ภายหลัง' });
    expect(services.session.get()).toBeNull();
  });

  it('hands the user to the user store before the token is saved (GA-5 hold path: services.login)', async () => {
    const { actions, services } = setup({ 'POST /api/auth/guest': { body: { token: 'GT', user: guestUser } } });
    await actions.guest();
    expect(services.user.get()).toMatchObject({ status: 'ready', user: { publicName: 'guest1' } });
  });
});

describe('Google login (MA-7)', () => {
  it('posts the ID token only and keeps the guest device secret + guest token untouched (PQ-22)', async () => {
    const { actions, server, local } = setup({
      'POST /api/auth/guest': { body: { token: 'GT', user: guestUser } },
      'POST /api/auth/google': { body: { token: 'MT', user: memberUser } },
    });
    await actions.guest();
    const secret = await local.getItem(GUEST_DEVICE_SECRET_KEY);
    const res = await actions.google();
    expect(res?.token).toBe('MT');
    const body = server.callsTo('POST', '/api/auth/google')[0].body;
    expect(body).toEqual({ idToken: 'GID' }); // ไม่ส่ง guestToken (T-2006 หลัง MVP · beta ก็เมิน)
    expect(await local.getItem(GUEST_DEVICE_SECRET_KEY)).toBe(secret); // ห้ามลบ device secret
  });

  it('a cancelled sheet is not an error and calls no server', async () => {
    const { actions, server } = setup({}, { google: { getIdToken: async () => null } });
    expect(await actions.google()).toBeNull();
    expect(server.calls).toHaveLength(0);
  });

  it('a failed login keeps the device secret', async () => {
    const { actions, local } = setup({ 'POST /api/auth/google': { status: 401, body: { error: 'x' } }, 'POST /api/auth/guest': { body: { token: 'GT', user: guestUser } } });
    await actions.guest();
    const secret = await local.getItem(GUEST_DEVICE_SECRET_KEY);
    await expect(actions.google()).rejects.toMatchObject({ status: 401 });
    expect(await local.getItem(GUEST_DEVICE_SECRET_KEY)).toBe(secret);
  });
});

describe('Apple login (MA-8 · UQ-22)', () => {
  it('fetches the server nonce FIRST, hands sha256(nonce) to Apple and the raw nonce to the server', async () => {
    const order: string[] = [];
    const { actions, apple } = setup(
      {
        'POST /api/auth/apple/nonce': () => {
          order.push('nonce');
          return { body: { nonce: 'N1', expiresInSeconds: 300 } };
        },
        'POST /api/auth/apple': (req) => {
          order.push('login');
          expect(req.body).toEqual({ identityToken: 'AID', rawNonce: 'N1' });
          expect(req.headers.Authorization).toBeUndefined();
          return { body: { token: 'MT', user: memberUser } };
        },
      },
      {
        apple: {
          isAvailable: async () => true,
          signIn: jest.fn(async (hashed: string) => {
            order.push(`apple:${hashed}`);
            return { identityToken: 'AID', fullName: null };
          }),
        },
      },
    );
    const res = await actions.apple();
    expect(res?.token).toBe('MT');
    expect(order).toEqual(['nonce', 'apple:sha256(N1)', 'login']);
    expect(apple).toBeTruthy();
  });

  it('sends the first-time full name when Apple provides it', async () => {
    const { actions, server } = setup(
      { 'POST /api/auth/apple/nonce': { body: { nonce: 'N', expiresInSeconds: 1 } }, 'POST /api/auth/apple': { body: { token: 'MT', user: memberUser } } },
      { apple: { isAvailable: async () => true, signIn: async () => ({ identityToken: 'AID', fullName: { givenName: 'A', familyName: 'B', middleName: null } }) } },
    );
    await actions.apple();
    expect(server.callsTo('POST', '/api/auth/apple')[0].body?.fullName).toEqual({ givenName: 'A', familyName: 'B', middleName: null });
  });

  it('a 401 → asks a fresh nonce and retries exactly once automatically', async () => {
    let nonceN = 0;
    let loginN = 0;
    const { actions, server } = setup({
      'POST /api/auth/apple/nonce': () => ({ body: { nonce: `N${++nonceN}`, expiresInSeconds: 300 } }),
      'POST /api/auth/apple': (req) => (++loginN === 1 ? { status: 401, body: { error: 'nonce' } } : { body: { token: 'MT', user: memberUser, echo: req.body } }),
    });
    const res = await actions.apple();
    expect(res?.token).toBe('MT');
    expect(server.callsTo('POST', '/api/auth/apple/nonce')).toHaveLength(2);
    expect(server.callsTo('POST', '/api/auth/apple').map((c) => c.body?.rawNonce)).toEqual(['N1', 'N2']);
  });

  it('a second 401 surfaces the error — no loop', async () => {
    const { actions, server, services } = setup({
      'POST /api/auth/apple/nonce': { body: { nonce: 'N', expiresInSeconds: 300 } },
      'POST /api/auth/apple': { status: 401, body: { error: 'nonce ใช้ไม่ได้' } },
    });
    await expect(actions.apple()).rejects.toMatchObject({ status: 401, message: 'nonce ใช้ไม่ได้' });
    expect(server.callsTo('POST', '/api/auth/apple')).toHaveLength(2);
    expect(services.session.get()).toBeNull();
  });

  it('non-401 errors are not retried', async () => {
    const { actions, server } = setup({
      'POST /api/auth/apple/nonce': { body: { nonce: 'N', expiresInSeconds: 300 } },
      'POST /api/auth/apple': { status: 500, body: { error: 'x' } },
    });
    await expect(actions.apple()).rejects.toMatchObject({ status: 500 });
    expect(server.callsTo('POST', '/api/auth/apple')).toHaveLength(1);
  });

  it('cancelling the Apple sheet is not an error and sends nothing to /api/auth/apple', async () => {
    const { actions, server } = setup(
      { 'POST /api/auth/apple/nonce': { body: { nonce: 'N', expiresInSeconds: 300 } } },
      { apple: { isAvailable: async () => true, signIn: async () => null } },
    );
    expect(await actions.apple()).toBeNull();
    expect(server.callsTo('POST', '/api/auth/apple')).toHaveLength(0);
  });

  it('keeps the guest device secret after Apple login (PQ-22)', async () => {
    const { actions, local } = setup({
      'POST /api/auth/guest': { body: { token: 'GT', user: guestUser } },
      'POST /api/auth/apple/nonce': { body: { nonce: 'N', expiresInSeconds: 300 } },
      'POST /api/auth/apple': { body: { token: 'MT', user: memberUser } },
    });
    await actions.guest();
    const secret = await local.getItem(GUEST_DEVICE_SECRET_KEY);
    await actions.apple();
    expect(await local.getItem(GUEST_DEVICE_SECRET_KEY)).toBe(secret);
  });

  it('refuses when there is no Apple adapter (Android)', async () => {
    const { actions } = setup({}, { apple: null });
    await expect(actions.apple()).rejects.toThrow();
  });
});

import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import * as SplashScreen from 'expo-splash-screen';
import { renderRouter } from 'expo-router/testing-library';

import { AGE_ANSWER_KEY, createMemoryStore, GUEST_TOKEN_KEY, MEMBER_TOKEN_KEY } from '../src/auth/storage';
import { createServices, type Services } from '../src/services';
import { createFakeSocket, roomPayload } from '../test-utils/fakeSocket';
import { BETA_CONFIG, FULL_CONFIG, createFakeServer, flush, makeUser, type FakeHandler } from '../test-utils/harness';

// เทสต์โครงนำทางจริง (src/app) + ด่านทางเข้า (T-1203 · T-2001 · T-2002 · T-2707) — ไม่ mock route
// mock เฉพาะ extra ที่ app.config.ts ฝังตอน build, ที่เก็บของเครื่อง และ services ตัวเดียวของแอป (สลับต่อเทสต์)
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { extra: { appEnv: 'development', apiBaseUrl: 'http://192.168.1.50:3000', googleWebClientId: null, googleIosClientId: null } } },
}));
// expo-crypto เป็น native module — ใช้ตัวปลอมที่คืนค่าคงที่
jest.mock('expo-crypto', () => ({
  getRandomBytes: (n: number) => Uint8Array.from({ length: n }, (_, i) => (i * 11 + 5) % 256),
  digestStringAsync: async (_alg: unknown, input: string) => `sha256(${input})`,
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  CryptoEncoding: { HEX: 'hex' },
}));
// splash (T-2803): native module ปลอม + ตัวกันเหนียวสั้นลงให้เทสต์รอได้
jest.mock('expo-splash-screen', () => ({ preventAutoHideAsync: jest.fn(async () => true), hideAsync: jest.fn(async () => undefined) }));
jest.mock('../src/splash', () => ({ ...jest.requireActual('../src/splash'), SPLASH_MAX_HOLD_MS: 60 }));
jest.mock('../src/auth/defaultStores', () => {
  const { createMemoryStore: memory } = jest.requireActual('../src/auth/storage');
  return { secureStore: memory(), localStore: memory() };
});
jest.mock('../src/servicesInstance', () => ({
  get services() {
    return (globalThis as unknown as { __TEST_SERVICES__: unknown }).__TEST_SERVICES__;
  },
}));

const APP_DIR = './src/app';
jest.setTimeout(60_000);

type Opts = {
  token?: 'member' | 'guest';
  user?: ReturnType<typeof makeUser>;
  config?: { releaseMode: string; features: Readonly<Record<string, boolean>> } | 'fail';
  handlers?: Record<string, FakeHandler>;
  /** false = ยังไม่เคยตอบเรื่องอายุ (เปิดแอปครั้งแรก) */
  answeredAge?: boolean;
};

function boot({ token, user, config = BETA_CONFIG, handlers = {}, answeredAge = true }: Opts = {}) {
  const server = createFakeServer({
    'GET /api/app/config': config === 'fail' ? { status: 500, body: {} } : { body: config },
    'GET /api/auth/me': { body: { user: user ?? makeUser({ kind: token === 'guest' ? 'guest' : 'member' }) } },
    'GET /api/frames': { body: { frames: [] } },
    ...handlers,
  });
  const secure = createMemoryStore();
  const local = createMemoryStore();
  if (answeredAge) void local.setItem(AGE_ANSWER_KEY, 'adult');
  if (token === 'member') void secure.setItem(MEMBER_TOKEN_KEY, 'MT');
  if (token === 'guest') void local.setItem(GUEST_TOKEN_KEY, 'GT');
  const real: Services = createServices({
    apiBaseUrl: 'https://api.test',
    secure,
    local,
    fetchImpl: server.fetchImpl as unknown as typeof fetch,
    io: jest.fn(() => ({ on: jest.fn(), off: jest.fn(), emit: jest.fn(), connect: jest.fn(), disconnect: jest.fn(), connected: false, active: false })) as never,
  });
  // socket ปลอม: ยิง event ของ server เข้าไปได้ (ที่เหลือเป็น services จริง) · รอบที่ไม่ได้ต่อ = ไม่ต่อ
  const fake = createFakeSocket();
  const services: Services = { ...real, socket: fake.socket, getPid: async () => 'ME' };
  (globalThis as unknown as { __TEST_SERVICES__: Services }).__TEST_SERVICES__ = services;
  return { services, server, fake };
}

describe('navigation shell (T-1203 · T-2101)', () => {
  it('renders the real home screen with the embedded build profile and API_BASE_URL (dev build)', async () => {
    boot({ token: 'member' });
    await renderRouter(APP_DIR);
    expect(await screen.findByTestId('create-room')).toBeTruthy();
    expect(screen.getByTestId('build-profile').props.children.join('')).toContain('development');
    expect(screen.getByTestId('api-base-url').props.children.join('')).toContain('http://192.168.1.50:3000');
    expect(screen.getByTestId('home-user').props.children).toBe('สมชาย'); // publicName เท่านั้น (MA-14)
  });

  it('navigates from home to the profile route', async () => {
    boot({ token: 'member' });
    await renderRouter(APP_DIR);
    await fireEvent.press(await screen.findByTestId('home-profile-link'));
    await waitFor(() => expect(screen).toHavePathname('/profile'));
  });

  it('connects the one app socket when the app starts', async () => {
    const { fake } = boot({ token: 'member' });
    await renderRouter(APP_DIR);
    await screen.findByTestId('create-room');
    expect(fake.socket.connect).toHaveBeenCalled();
  });
});

describe('game flow routes on server state changes (T-2101)', () => {
  it('lobby → game screens → back to lobby → leave goes home; every room screen is reached from server events only', async () => {
    const { fake } = boot({ token: 'member' });
    await renderRouter(APP_DIR);
    await fireEvent.press(await screen.findByTestId('create-room'));
    await act(async () => void (await flush()));
    await act(async () => fake.fire('roomCreated', roomPayload()));
    await waitFor(() => expect(screen).toHavePathname('/lobby'));
    expect(screen.getByTestId('room-code').props.accessibilityLabel).toBe('รหัสห้อง A B 1 2 C');
    expect(screen.getByTestId('room-code')).toHaveTextContent('AB12C');

    const go = async (event: string, payload: unknown, path: string) => {
      await act(async () => fake.fire(event, payload));
      await waitFor(() => expect(screen).toHavePathname(path));
    };
    await go('gameStarted', { category: 'c', yourWord: 'w', turnOrder: [], currentTurnNickname: 'a', currentTurnId: 'ME', isYourTurn: true, clueRoundNumber: 1, clueRoundsRequired: 3, turnTimeoutMs: 30000 }, '/clue');
    await go('cluePhaseComplete', { clues: [], players: [] }, '/voting');
    await go('roundResult', { readyTimeoutMs: 30000 }, '/result');
    await go('quizQuestion', { questionIndex: 0, totalQuestions: 1, question: 'q', choices: {}, category: 'x', timeoutMs: 1000 }, '/question');
    await go('quizQuestionReveal', {}, '/quiz-reveal');
    await go('quizFinished', { scoreboard: [] }, '/quiz-finished');
    await go('whoamiRoundStarted', { others: [], entityChoices: [], turnTimeoutMs: 1000 }, '/whoami-turn');
    await go('whoamiReveal', { readyTimeoutMs: 1000 }, '/whoami-reveal');
    await go('backToLobby', { players: [] }, '/lobby');
  });

  it('a placeholder game screen still lets the player leave the room (with a confirm)', async () => {
    const { fake } = boot({ token: 'member' });
    await renderRouter(APP_DIR);
    await screen.findByTestId('create-room');
    await act(async () => fake.fire('roomCreated', roomPayload()));
    await act(async () =>
      fake.fire('gameStarted', { category: 'c', yourWord: 'w', turnOrder: [], currentTurnNickname: 'a', currentTurnId: 'ME', isYourTurn: true, clueRoundNumber: 1, clueRoundsRequired: 3, turnTimeoutMs: 30000 }),
    );
    await waitFor(() => expect(screen).toHavePathname('/clue'));
    await fireEvent.press(screen.getByTestId('leave-room'));
    await fireEvent.press(screen.getByTestId('leave-dialog-confirm'));
    expect(fake.count('leaveRoom')).toBe(1);
    await waitFor(() => expect(screen).toHavePathname('/'));
  });

  it('joining the queue goes to the queue screen; matchFound goes to the lobby and the game follows', async () => {
    const { fake } = boot({ token: 'guest' });
    await renderRouter(APP_DIR);
    await fireEvent.press(await screen.findByTestId('join-queue'));
    await waitFor(() => expect(screen).toHavePathname('/queue'));
    await act(async () => fake.fire('matchFound', { ...roomPayload({ isHost: false }), matchmade: true }));
    await waitFor(() => expect(screen).toHavePathname('/lobby'));
  });

  it('a rejected join returns to the home screen with the server message', async () => {
    const { fake } = boot({ token: 'member' });
    await renderRouter(APP_DIR);
    await fireEvent.press(await screen.findByTestId('join-queue'));
    await waitFor(() => expect(screen).toHavePathname('/queue'));
    await act(async () => fake.fire('gameError', { message: 'ออกจากห้องปัจจุบันก่อนเข้าคิว' }));
    await waitFor(() => expect(screen).toHavePathname('/'));
    expect(screen.getByTestId('notice-text').props.children).toBe('ออกจากห้องปัจจุบันก่อนเข้าคิว');
  });

  it('signing out in a room returns to login without a crash', async () => {
    const { fake, services } = boot({ token: 'member', handlers: { 'POST /api/auth/logout': { status: 204 } } });
    await renderRouter(APP_DIR);
    await screen.findByTestId('create-room');
    await act(async () => fake.fire('roomCreated', roomPayload()));
    await waitFor(() => expect(screen).toHavePathname('/lobby'));
    await act(() => services.signOut());
    expect(await screen.findByTestId('login-guest')).toBeTruthy();
  });
});

describe('entry gate (T-2001 · T-2002)', () => {
  it('no stored token → the login screen, not the home screen', async () => {
    boot();
    await renderRouter(APP_DIR);
    expect(await screen.findByTestId('login-guest')).toBeTruthy();
    expect(screen.queryByTestId('create-room')).toBeNull();
    expect(screen).toHavePathname('/login');
  });

  it('a stored token goes straight to the app — the login screen is never the final screen', async () => {
    boot({ token: 'guest' });
    await renderRouter(APP_DIR);
    expect(await screen.findByTestId('create-room')).toBeTruthy();
    expect(screen.queryByTestId('login-guest')).toBeNull();
  });

  it('a member who has not set a public name is held at set-name (PN-7): home is unreachable', async () => {
    boot({ token: 'member', user: makeUser({ needsName: true }) });
    await renderRouter(APP_DIR);
    expect(await screen.findByTestId('set-name-input')).toBeTruthy();
    expect(screen.queryByTestId('create-room')).toBeNull();
    expect(screen).toHavePathname('/set-name');
  });

  it('after the name is saved the member enters the app', async () => {
    const { services } = boot({
      token: 'member',
      user: makeUser({ needsName: true }),
      handlers: { 'PUT /api/profile/name': { body: { user: makeUser({ publicName: 'นักเตะ', needsName: false }) } } },
    });
    await renderRouter(APP_DIR);
    await fireEvent.changeText(await screen.findByTestId('set-name-input'), 'นักเตะ');
    await fireEvent.press(screen.getByTestId('set-name-submit'));
    expect(await screen.findByTestId('create-room')).toBeTruthy();
    expect(services.user.get().user?.publicName).toBe('นักเตะ');
  });

  it('a guest never sees set-name', async () => {
    boot({ token: 'guest', user: makeUser({ kind: 'guest', needsName: true }) });
    await renderRouter(APP_DIR);
    expect(await screen.findByTestId('create-room')).toBeTruthy();
    expect(screen.queryByTestId('set-name-input')).toBeNull();
  });

  it('login as guest from the login screen lands on home (services.login → hold → session)', async () => {
    const { server } = boot({
      handlers: { 'POST /api/auth/guest': { body: { token: 'GT', user: makeUser({ kind: 'guest', publicName: 'guest7', email: null, provider: null }) } } },
    });
    await renderRouter(APP_DIR);
    await fireEvent.press(await screen.findByTestId('login-guest'));
    expect(await screen.findByTestId('create-room')).toBeTruthy();
    expect(screen.getByTestId('home-user').props.children).toBe('guest7');
    expect(server.callsTo('GET', '/api/auth/me')).toHaveLength(0); // ผลของ login คือ user แล้ว
    expect(server.callsTo('GET', '/api/app/config')).toHaveLength(1); // อ่าน release mode หลัง login
  });

  it('signing out brings the login screen back', async () => {
    const { services } = boot({ token: 'member', handlers: { 'POST /api/auth/logout': { status: 204 } } });
    await renderRouter(APP_DIR);
    expect(await screen.findByTestId('create-room')).toBeTruthy();
    await act(() => services.signOut());
    expect(await screen.findByTestId('login-guest')).toBeTruthy();
  });

  it('cannot load the user (offline): a retry overlay, session kept — not the login screen', async () => {
    const { services, server } = boot({ token: 'member', handlers: { 'GET /api/auth/me': 'network-error' } });
    await renderRouter(APP_DIR);
    expect(await screen.findByTestId('boot-error')).toBeTruthy();
    expect(services.session.getToken()).toBe('MT');
    server.set('GET /api/auth/me', { body: { user: makeUser() } });
    await fireEvent.press(screen.getByTestId('boot-retry'));
    expect(await screen.findByTestId('create-room')).toBeTruthy();
    expect(screen.queryByTestId('boot-overlay')).toBeNull();
  });

  it('a dead stored token (401) falls back to the login screen', async () => {
    boot({ token: 'member', handlers: { 'GET /api/auth/me': { status: 401, body: { error: 'x' } } } });
    await renderRouter(APP_DIR);
    expect(await screen.findByTestId('login-guest')).toBeTruthy();
  });
});

describe('release mode on the shell (T-2707 · RM-8)', () => {
  it('beta: no leaderboard; the Heads Up card is there (RM-19); the profile and the free queue are there', async () => {
    boot({ token: 'member', config: BETA_CONFIG });
    await renderRouter(APP_DIR);
    expect(await screen.findByText('โปรไฟล์')).toBeTruthy();
    expect(screen.getByText('สุ่มหาผู้เล่น · แกะดำ')).toBeTruthy();
    expect(screen.queryByText('ตารางคะแนน')).toBeNull();
    expect(screen.getByText('ทายนักเตะบนหัว')).toBeTruthy();
  });

  it('beta: the leaderboard route is unreachable; and Heads Up is too when its switch is off (not just hidden links)', async () => {
    boot({ token: 'member', config: { ...BETA_CONFIG, features: { ...BETA_CONFIG.features, headsup: false } } });
    await renderRouter(APP_DIR);
    await screen.findByTestId('create-room');
    const { router } = jest.requireActual<typeof import('expo-router')>('expo-router');
    await act(async () => router.push('/leaderboard'));
    await flush();
    expect(screen).not.toHavePathname('/leaderboard');
    await act(async () => router.push('/headsup'));
    await flush();
    expect(screen).not.toHavePathname('/headsup');
  });

  it('full: the leaderboard and Heads Up entry points appear — read from the server, not built in', async () => {
    boot({ token: 'member', config: FULL_CONFIG });
    await renderRouter(APP_DIR);
    await waitFor(() => expect(screen.getByText('ตารางคะแนน')).toBeTruthy());
    expect(screen.getByText('ทายนักเตะบนหัว')).toBeTruthy();
  });

  it('config call fails → behaves as beta: no leaderboard, Heads Up still there (the app fallback equals the server beta table — #87)', async () => {
    boot({ token: 'member', config: 'fail' });
    await renderRouter(APP_DIR);
    expect(await screen.findByTestId('create-room')).toBeTruthy();
    await flush();
    expect(screen.queryByText('ตารางคะแนน')).toBeNull();
    expect(screen.getByText('ทายนักเตะบนหัว')).toBeTruthy();
  });

  it('full: the leaderboard route opens', async () => {
    boot({ token: 'member', config: FULL_CONFIG });
    await renderRouter(APP_DIR);
    await fireEvent.press(await screen.findByText('ตารางคะแนน'));
    await waitFor(() => expect(screen).toHavePathname('/leaderboard'));
  });
});

// T-2803 · TP-2803 ข้อ 1 — splash ค้างจน JS บูตเสร็จ แล้วต่อด้วยจอโหลด · bootstrap ล้มต้องไม่ค้างที่ splash
describe('splash hand-off (T-2803 · MA-17)', () => {
  const hide = SplashScreen.hideAsync as jest.Mock;
  beforeEach(() => hide.mockClear());

  it('holds the splash while the app boots: not released until the local session read has finished', async () => {
    const { services } = boot({ token: 'member' });
    let finish: () => void = () => undefined;
    jest.spyOn(services.session, 'load').mockImplementation(() => new Promise<void>((resolve) => (finish = resolve)) as never);
    await renderRouter(APP_DIR, { initialUrl: '/' });
    expect(screen.getByTestId('boot-overlay')).toBeTruthy(); // จอโหลดอยู่ใต้ splash แล้ว
    expect(hide).not.toHaveBeenCalled();
    finish();
    await waitFor(() => expect(hide).toHaveBeenCalled());
  });

  it('with a token: splash released once the session is read, and the loading screen carries on while the user loads', async () => {
    boot({ token: 'member', handlers: { 'GET /api/auth/me': { status: 200, body: { user: makeUser() } } } });
    await renderRouter(APP_DIR);
    await waitFor(() => expect(hide).toHaveBeenCalled());
    expect(await screen.findByTestId('create-room')).toBeTruthy();
  });

  it('no token: splash released and the login screen is there (no loading screen in between)', async () => {
    boot({});
    await renderRouter(APP_DIR);
    await waitFor(() => expect(hide).toHaveBeenCalled());
    expect(await screen.findByTestId('login-guest')).toBeTruthy();
    expect(screen.queryByTestId('boot-overlay')).toBeNull();
  });

  it('bootstrap fails (reading the session throws): splash is still released and the app falls to login — never stuck', async () => {
    const { services } = boot({ token: 'member' });
    jest.spyOn(services.session, 'load').mockRejectedValue(new Error('storage dead'));
    await renderRouter(APP_DIR);
    await waitFor(() => expect(hide).toHaveBeenCalled());
    expect(await screen.findByTestId('login-guest')).toBeTruthy();
  });

  it('the read never finishes: the safety timer still releases the splash', async () => {
    const { services } = boot({ token: 'member' });
    jest.spyOn(services.session, 'load').mockImplementation(() => new Promise<void>(() => undefined) as never);
    await renderRouter(APP_DIR);
    await waitFor(() => expect(hide).toHaveBeenCalled(), { timeout: 3000 });
    expect(screen.getByTestId('boot-overlay')).toBeTruthy(); // ปล่อย splash แล้วเห็นจอโหลดของแอป ไม่ใช่จอว่าง
  });

  it('loading the user fails (offline): the loading screen shows failed + retry (not stuck at the splash, session kept)', async () => {
    boot({ token: 'member', handlers: { 'GET /api/auth/me': 'network-error' } });
    await renderRouter(APP_DIR);
    await waitFor(() => expect(hide).toHaveBeenCalled());
    expect(await screen.findByTestId('boot-error')).toBeTruthy();
    expect(screen.getByTestId('boot-retry')).toBeTruthy();
  });
});

// F-18: ด่านอายุ → เข้าระบบ → บัญชีรอลบ → ยกเลิก ผ่าน route จริง
describe('account gates through the real routes (F-18)', () => {
  const due = new Date(Date.now() + 7 * 864e5).toISOString();
  const press = async (id: string) => {
    await fireEvent.press(await screen.findByTestId(id));
    await act(() => flush());
  };

  it('first launch asks the age before login; "under 13" leads nowhere else', async () => {
    boot({ answeredAge: false });
    await renderRouter(APP_DIR);
    expect(await screen.findByText('คุณอายุ 13 ปีขึ้นไปหรือไม่')).toBeTruthy();
    expect(screen.queryByTestId('login-guest')).toBeNull();
    await press('age-under-button');
    expect(await screen.findByTestId('age-under')).toBeTruthy();
    expect(screen.queryByTestId('login-guest')).toBeNull();
  });

  it('age → guest → delete account → pending screen → cancel → home', async () => {
    let deleted = false;
    const guest = makeUser({ kind: 'guest', publicName: 'guest101', provider: null });
    const { services, server } = boot({
      answeredAge: false,
      handlers: {
        'GET /api/auth/me': { body: { user: guest } },
        'POST /api/auth/guest': () =>
          deleted ? { status: 403, body: { error: 'x', code: 'ACCOUNT_DELETION_PENDING', deletionDueAt: due, cancelToken: 'CT' } } : { body: { token: 'GT', user: guest } },
        'POST /api/account/deletion': () => {
          deleted = true;
          return { body: { deletionDueAt: due } };
        },
        'POST /api/account/deletion/cancel': () => {
          deleted = false;
          return { body: { token: 'GT2', user: guest, guestMerge: 'none' } };
        },
      },
    });
    await renderRouter(APP_DIR);
    await press('age-adult');
    await press('login-guest');
    await press('home-profile-link');
    await press('account-delete');
    await press('delete-account');
    await press('delete-dialog-confirm');
    expect(await screen.findByTestId('deletion-pending-title')).toBeTruthy();
    expect(screen.queryByTestId('create-room')).toBeNull();
    await press('deletion-cancel');
    expect(await screen.findByTestId('create-room')).toBeTruthy();
    expect(server.callsTo('POST', '/api/account/deletion/cancel')).toHaveLength(1);
    expect(services.session.getToken()).toBe('GT2');
  });
});


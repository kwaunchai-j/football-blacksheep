// บั๊กฝั่งแอปจากรอบทดสอบ POC ที่ต้องดูทั้งแอป (โครงนำทางจริง src/app) — review.md #132 · #137
import { act, screen, waitFor } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';

import { createMemoryStore, GUEST_TOKEN_KEY, MEMBER_TOKEN_KEY, AGE_ANSWER_KEY } from '../src/auth/storage';
import { createServices, type Services } from '../src/services';
import { createFakeSocket, roomPayload } from '../test-utils/fakeSocket';
import { BETA_CONFIG, createFakeServer, flush, makeUser, type FakeHandler } from '../test-utils/harness';

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { extra: { appEnv: 'development', apiBaseUrl: 'http://192.168.1.50:3000', googleWebClientId: null, googleIosClientId: null } } },
}));
jest.mock('expo-crypto', () => ({
  getRandomBytes: (n: number) => Uint8Array.from({ length: n }, (_, i) => (i * 11 + 5) % 256),
  digestStringAsync: async (_alg: unknown, input: string) => `sha256(${input})`,
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  CryptoEncoding: { HEX: 'hex' },
}));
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

type Fn = (...args: unknown[]) => void;

// socket.io ปลอมชั้นล่าง: ใช้ SocketManager จริง จึงได้ทางเดิมของการถูกตัด → ต่อใหม่ → handshake ปฏิเสธ
function fakeIo() {
  const listeners = new Map<string, Fn[]>();
  const s = {
    auth: {} as { token?: string },
    connected: false,
    active: false,
    on: (e: string, h: Fn) => void listeners.set(e, [...(listeners.get(e) ?? []), h]),
    off: () => undefined,
    emit: () => undefined,
    connect: jest.fn(),
    disconnect: jest.fn(),
    fire: (e: string, ...args: unknown[]) => (listeners.get(e) ?? []).forEach((h) => h(...args)),
  };
  const io = (_url: string, opts: { auth: { token: string } }) => {
    s.auth = opts.auth;
    return s;
  };
  return { io, socket: s };
}

function boot(token: 'member' | 'guest', handlers: Record<string, FakeHandler>, { realSocket = false } = {}) {
  const server = createFakeServer({
    'GET /api/app/config': { body: BETA_CONFIG },
    'GET /api/frames': { body: { frames: [] } },
    ...handlers,
  });
  const secure = createMemoryStore();
  const local = createMemoryStore();
  void local.setItem(AGE_ANSWER_KEY, 'adult'); // ด่านอายุ (F-18) มีเทสต์ของตัวเองใน account-screens-test
  if (token === 'member') void secure.setItem(MEMBER_TOKEN_KEY, 'T');
  else void local.setItem(GUEST_TOKEN_KEY, 'T');
  const io = fakeIo();
  const real: Services = createServices({
    apiBaseUrl: 'https://api.test',
    secure,
    local,
    fetchImpl: server.fetchImpl as unknown as typeof fetch,
    io: io.io as never,
  });
  const fake = createFakeSocket();
  const services: Services = realSocket ? { ...real, getPid: async () => 'ME' } : { ...real, socket: fake.socket, getPid: async () => 'ME' };
  (globalThis as unknown as { __TEST_SERVICES__: Services }).__TEST_SERVICES__ = services;
  return { services, server, fake, raw: io.socket };
}

const plain401 = { status: 401, body: { error: 'กรุณาเข้าสู่ระบบก่อน' } };
const disabled401 = { status: 401, body: { error: 'กรุณาเข้าสู่ระบบก่อน', code: 'ACCOUNT_DISABLED' } };

async function kick(token: 'member' | 'guest', afterKick: typeof plain401 | typeof disabled401) {
  let dead = false;
  const h = boot(token, { 'GET /api/auth/me': () => (dead ? afterKick : { body: { user: makeUser({ kind: token }) } }) }, { realSocket: true });
  await renderRouter(APP_DIR);
  await screen.findByTestId('create-room');
  dead = true;
  await act(async () => {
    h.raw.fire('connect_error', Object.assign(new Error('unauthorized'), { data: { code: 'UNAUTHORIZED' } }));
    await flush();
  });
  expect(await screen.findByTestId('login-guest')).toBeTruthy();
  return h;
}

describe('#137 kicked while using the app', () => {
  it.each(['member', 'guest'] as const)('%s: a disabled account lands on login with the message', async (token) => {
    await kick(token, disabled401);
    await waitFor(() => expect(screen.getByTestId('login-error').props.children).toBe('บัญชีนี้ถูกปิดการใช้งาน'));
  });

  it.each(['member', 'guest'] as const)('%s: an ordinary dead token lands on login with no message', async (token) => {
    await kick(token, plain401);
    await act(async () => void (await flush()));
    expect(screen.queryByTestId('login-error')).toBeNull();
  });
});

// #125 แอปไม่ได้แก้ (ใช้ `roundAborted` เดิม) — ยืนยันว่าจากจอใบ้และจอโหวตกลับห้องรอได้ครบ
describe('#125 the blacksheep left mid-round: the round is cancelled', () => {
  const MESSAGE = 'แกะดำออกจากห้อง รอบนี้ยกเลิก กลับห้องรอเพื่อเริ่มใหม่';
  const started = { category: 'c', yourWord: 'w', turnOrder: [], currentTurnNickname: 'a', currentTurnId: 'ME', isYourTurn: true, clueRoundNumber: 1, clueRoundsRequired: 3, turnTimeoutMs: 30000 };

  it.each(['/clue', '/voting'])('from %s: back to the lobby, the whole message is shown and the old round is cleared', async (from) => {
    const h = boot('guest', { 'GET /api/auth/me': { body: { user: makeUser({ kind: 'guest' }) } } });
    await renderRouter(APP_DIR);
    await screen.findByTestId('create-room');
    await act(async () => h.fake.fire('roomCreated', roomPayload()));
    await act(async () => h.fake.fire('gameStarted', started));
    if (from === '/voting') await act(async () => h.fake.fire('cluePhaseComplete', { clues: [], players: [], voteTimeoutMs: 60000 }));
    await waitFor(() => expect(screen).toHavePathname(from));

    await act(async () => h.fake.fire('roundAborted', { message: MESSAGE }));
    await waitFor(() => expect(screen).toHavePathname('/lobby'));
    const notice = screen.getByTestId('notice-text');
    expect(notice.props.children).toBe(MESSAGE);
    expect(notice.props.numberOfLines).toBeUndefined();
    expect(screen.queryByTestId('your-word')).toBeNull();
    expect(screen.queryByTestId('vote-skip')).toBeNull();
    expect(screen.queryByTestId('countdown-timer')).toBeNull();
  });
});

// ผ่านโครงนำทางจริง: server เก่าไม่ส่งคำตอนโหวต → /clue ต้องไม่ขาว และกลับมาใช้ได้เอง
describe('#140 rejoined during an old-server vote, then inconclusive: the real clue route is not blank', () => {
  it('shows retry and leave, then the clue screen once the room answers', async () => {
    const h = boot('guest', { 'GET /api/auth/me': { body: { user: makeUser({ kind: 'guest' }) } } });
    await renderRouter(APP_DIR);
    await screen.findByTestId('create-room');
    const room = roomPayload();
    await act(async () => h.fake.fire('roomCreated', room));
    await act(async () => h.fake.fire('rejoined', { ...room, status: 'voting', clues: [], hasVoted: false, votesIn: 0, totalPlayers: 3 }));
    await waitFor(() => expect(screen).toHavePathname('/voting'));
    await act(async () => {
      h.fake.fire('votingInconclusive', { clues: [], currentTurnId: 'ME', currentTurnNickname: 'a', clueRoundNumber: 2, clueRoundsRequired: 3 });
      await flush();
    });
    await waitFor(() => expect(screen).toHavePathname('/clue'));
    expect(screen.getByTestId('room-retry')).toBeTruthy();
    expect(screen.getByTestId('leave-room')).toBeTruthy();
    expect(h.fake.count('rejoinRoom')).toBeGreaterThanOrEqual(1);

    await act(async () =>
      h.fake.fire('rejoined', { ...room, status: 'clue', category: 'c', yourWord: 'w', clues: [], currentTurnId: 'ME', currentTurnNickname: 'a', isYourTurn: true, clueRoundNumber: 2, clueRoundsRequired: 3, turnTimeoutMs: 30000 }),
    );
    expect(screen.getByTestId('your-word').props.children).toBe('w');
  });
});

describe('#132 a beta frame granted by a room game shows up without restarting the app', () => {
  it('betaFrameGranted reloads the profile: the home avatar gets the frame', async () => {
    let frameCode: string | null = null;
    const h = boot('guest', {
      'GET /api/auth/me': () => ({ body: { user: makeUser({ kind: 'guest', publicName: 'guest5', avatar: { kind: 'letter', ref: null, frameCode } }) } }),
    });
    await renderRouter(APP_DIR);
    await screen.findByTestId('create-room');
    expect(screen.queryByTestId('profile-frame-ring')).toBeNull();

    await act(async () => h.fake.fire('roomCreated', roomPayload()));
    frameCode = 'beta_tester';
    await act(async () => {
      h.fake.fire('betaFrameGranted', { frameCode: 'beta_tester' });
      await flush();
    });
    expect(h.services.user.get().user?.avatar?.frameCode).toBe('beta_tester');
    await act(async () => void h.fake.fire('rejoinFailed', { message: 'ห้องปิดแล้ว' }));
    await waitFor(() => expect(screen).toHavePathname('/'));
    expect(screen.getByTestId('profile-frame-ring')).toBeTruthy();
  });
});

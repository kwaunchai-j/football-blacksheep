// บั๊กฝั่งแอปจากรอบทดสอบ POC (review.md #126 · #128 · #133 · #134 · #135 · #137) — ระดับ store/service/จอ
// ของที่ต้องยกทั้งแอป (#132 · #137 ปลายทาง · #128 ปลายทาง) อยู่ที่ poc-fixes-app-test.tsx
import { act, fireEvent, screen } from '@testing-library/react-native';

import { API_TIMEOUT_MS, ApiError, NETWORK_ERROR_MESSAGE, createApiClient } from '../src/api/client';
import { createLoginActions, type LoginActions, type LoginAttempt } from '../src/auth/loginActions';
import { createSessionStore } from '../src/auth/session';
import { createMemoryStore } from '../src/auth/storage';
import { SLOW_AFTER_MS } from '../src/components/BootOverlay';
import { REQUEST_TIMEOUT_MS, START_ROUND_GUARD_MS, createGameStore } from '../src/game/gameStore';
import { createRoomSessionStore } from '../src/game/roomSession';
import LobbyScreen from '../src/screens/LobbyScreen';
import LoginScreen from '../src/screens/LoginScreen';
import VotingScreen from '../src/screens/VotingScreen';
import QuizFinishedScreen from '../src/screens/QuizFinishedScreen';
import {
  PLAYERS,
  createFakeSocket,
  gameStartedPayload,
  quizQuestionPayload,
  roomPayload,
  whoamiStartedPayload,
} from '../test-utils/fakeSocket';
import { renderGameScreen, setupGame } from '../test-utils/gameHarness';
import { flush, makeServices, makeUser, renderWithSafeArea } from '../test-utils/harness';

jest.mock('expo-apple-authentication', () => ({
  AppleAuthenticationButton: () => null,
  AppleAuthenticationButtonStyle: { WHITE: 0 },
  AppleAuthenticationButtonType: { SIGN_IN: 0 },
}));

const NOW = 1_000_000;

const stops: (() => void)[] = [];
afterEach(() => {
  while (stops.length) stops.pop()?.();
  jest.useRealTimers();
});

async function bootStore() {
  const fake = createFakeSocket();
  const local = createMemoryStore();
  const session = createSessionStore({ secure: createMemoryStore(), local });
  await session.save('T', 'guest');
  const store = createGameStore({ socket: fake.socket, getPid: async () => 'ME', roomSession: createRoomSessionStore(local), session, now: () => NOW });
  stops.push(store.start());
  await flush();
  return { fake, store };
}

const rows = (...list: [string, number][]) => list.map(([nickname, points]) => ({ nickname, points, avatar: null }));

// ---------- #126 ----------
describe('#126 quiz finished: the winner comes from `winners`, not from the first row', () => {
  const ROOM = { players: [PLAYERS.me, PLAYERS.a, PLAYERS.b], mode: 'quiz' };

  async function show(event: string, payload: Record<string, unknown>) {
    const h = await setupGame();
    await renderGameScreen(h, <QuizFinishedScreen services={h.services} />);
    await act(async () => {
      h.fake.fire('roomCreated', roomPayload(ROOM));
      h.fake.fire(event, payload);
      await flush();
    });
    return h;
  }

  it('one winner: the card looks and reads as before', async () => {
    await show('quizFinished', { scoreboard: rows(['มานี', 910], ['guest101', 720]), winners: rows(['มานี', 910]) });
    expect(screen.getByTestId('winner').props.accessibilityLabel).toBe('ผู้ชนะคือ มานี ด้วย 910 แต้ม');
    expect(screen.getByText('ผู้ชนะคือ')).toBeTruthy();
    expect(screen.queryByTestId('co-winner-0')).toBeNull();
    expect(screen.queryByTestId('no-winner')).toBeNull();
  });

  it('a tie: every co-winner is in the same card and in its label', async () => {
    const tied = rows(['มานี', 900], ['ชื่อยาวมากมากมากมากมาก', 900], ['guest101', 900]);
    await show('quizFinished', { scoreboard: [...tied, ...rows(['สมชาย', 10])], winners: tied });
    expect(screen.getByTestId('winner').props.accessibilityLabel).toBe('ผู้ชนะร่วมคือ มานี, ชื่อยาวมากมากมากมากมาก, guest101 คนละ 900 แต้ม');
    expect(screen.getByText('ผู้ชนะร่วมคือ')).toBeTruthy();
    for (const i of [0, 1, 2]) expect(screen.getByTestId(`co-winner-${i}`)).toBeTruthy();
    expect(screen.queryByTestId('co-winner-3')).toBeNull();
    expect(screen.getByTestId('winner')).toHaveTextContent('คนละ 900 แต้ม', { exact: false });
  });

  it('nobody scored (winners: []): says so and announces no winner', async () => {
    await show('quizFinished', { scoreboard: rows(['สมชาย', 0], ['guest101', 0]), winners: [] });
    expect(screen.getByTestId('no-winner')).toHaveTextContent('เกมนี้ไม่มีใครได้แต้ม', { exact: false });
    expect(screen.queryByTestId('winner')).toBeNull();
    expect(screen.queryByText(/ผู้ชนะ/)).toBeNull();
    expect(screen.getByTestId('rank-row-0')).toBeTruthy(); // ตารางคะแนนยังอยู่
  });

  it('a rejoin into quiz_over uses `winners` too', async () => {
    await show('rejoined', { ...roomPayload(ROOM), status: 'quiz_over', scoreboard: rows(['สมชาย', 0]), winners: [] });
    expect(screen.getByTestId('no-winner')).toBeTruthy();
    expect(screen.queryByTestId('winner')).toBeNull();
  });

  it('a server that does not send `winners` yet does not break the screen', async () => {
    await show('quizFinished', { scoreboard: rows(['มานี', 910], ['guest101', 720]) });
    expect(screen.getByTestId('winner').props.accessibilityLabel).toBe('ผู้ชนะคือ มานี ด้วย 910 แต้ม');
  });
});

// ---------- #133 / #134 ----------
describe('#133 / #134 a fast double tap sends one command, and a failure can be retried', () => {
  it('start game: one startRound; after a rejection the next tap sends again', async () => {
    const { fake, store } = await bootStore();
    store.actions.startRound();
    store.actions.startRound();
    expect(fake.count('startRound')).toBe(1);
    fake.fire('gameError', { message: 'ต้องมีผู้เล่นอย่างน้อย 3 คน' });
    store.actions.startRound();
    expect(fake.count('startRound')).toBe(2);
  });

  it('start game: a lost answer unlocks after the guard time', async () => {
    jest.useFakeTimers();
    const { fake, store } = await bootStore();
    store.actions.startRound();
    await jest.advanceTimersByTimeAsync(START_ROUND_GUARD_MS + 1);
    store.actions.startRound();
    expect(fake.count('startRound')).toBe(2);
  });

  it('start game on the real lobby button: two presses, one event', async () => {
    const h = await setupGame();
    await renderGameScreen(h, <LobbyScreen services={h.services} />);
    await act(async () => h.fake.fire('roomCreated', roomPayload({ players: [PLAYERS.me, PLAYERS.a, PLAYERS.b] })));
    await fireEvent.press(screen.getByTestId('start-round'));
    await fireEvent.press(screen.getByTestId('start-round'));
    expect(h.fake.count('startRound')).toBe(1);
  });

  it('report: one reportPlayer per player while waiting; answered or refused → can report again', async () => {
    const { fake, store } = await bootStore();
    store.actions.reportPlayer('P2');
    store.actions.reportPlayer('P2');
    expect(fake.count('reportPlayer')).toBe(1);
    store.actions.reportPlayer('P3'); // คนอื่นไม่ถูกล็อกตาม
    expect(fake.count('reportPlayer')).toBe(2);
    fake.fire('playerReported', { message: 'ส่งรายงานแล้ว' });
    store.actions.reportPlayer('P2');
    expect(fake.count('reportPlayer')).toBe(3);
    fake.fire('gameError', { message: 'ล้มเหลว' });
    store.actions.reportPlayer('P2');
    expect(fake.count('reportPlayer')).toBe(4);
  });

  it('a dropped socket unlocks the pending command', async () => {
    const { fake, store } = await bootStore();
    store.actions.reportPlayer('P2');
    fake.drop();
    fake.connect();
    store.actions.reportPlayer('P2');
    expect(fake.count('reportPlayer')).toBe(2);
  });

  it('back to lobby (play again): one event, released when the server moves the room', async () => {
    const { fake, store } = await bootStore();
    store.actions.playAgain();
    store.actions.playAgain();
    expect(fake.count('playAgain')).toBe(1);
    fake.fire('backToLobby', { players: [] });
    store.actions.playAgain();
    expect(fake.count('playAgain')).toBe(2);
  });

  it('clue and skip: one event each per turn; the next turn accepts a new one', async () => {
    const { fake, store } = await bootStore();
    fake.fire('gameStarted', gameStartedPayload());
    store.actions.submitClue('ซ้าย');
    store.actions.submitClue('ซ้าย');
    store.actions.skipTurn();
    store.actions.skipTurn();
    expect(fake.count('submitClue')).toBe(1);
    expect(fake.count('skipTurn')).toBe(1);
    fake.fire('clueSubmitted', { clues: [], currentTurnId: 'ME', currentTurnNickname: 'สมชาย', clueRoundNumber: 2, clueRoundsRequired: 3 });
    store.actions.submitClue('ขวา');
    expect(fake.count('submitClue')).toBe(2);
  });

  it('clue: a rejected clue can be sent again', async () => {
    const { fake, store } = await bootStore();
    store.actions.submitClue('เมสซี่');
    fake.fire('gameError', { message: 'ห้ามใช้คำลับ' });
    store.actions.submitClue('ดาวยิง');
    expect(fake.sent('submitClue')).toEqual(['เมสซี่', 'ดาวยิง']);
  });

  it('vote, answer and ready: the second tap before a re-render is ignored', async () => {
    const { fake, store } = await bootStore();
    fake.fire('cluePhaseComplete', { clues: [], players: [] });
    store.actions.submitVote('P2');
    store.actions.submitVote('P3');
    expect(fake.sent('submitVote')).toEqual(['P2']);
    fake.fire('quizQuestion', quizQuestionPayload());
    store.actions.submitAnswer('a');
    store.actions.submitAnswer('b');
    expect(fake.sent('submitAnswer')).toEqual(['a']);
    fake.fire('roundResult', { readyTimeoutMs: 30000 });
    store.actions.markReady();
    store.actions.markReady();
    expect(fake.count('readyForNextRound')).toBe(1);
  });

  it('a second round can vote again', async () => {
    const { fake, store } = await bootStore();
    fake.fire('cluePhaseComplete', { clues: [], players: [] });
    store.actions.submitVote('P2');
    fake.fire('votingInconclusive', { clues: [], currentTurnId: 'ME', currentTurnNickname: 'x', clueRoundNumber: 2, clueRoundsRequired: 3 });
    fake.fire('cluePhaseComplete', { clues: [], players: [] });
    store.actions.submitVote('P2');
    expect(fake.count('submitVote')).toBe(2);
  });

  it('whoami ask: one event until the server announces the next turn', async () => {
    jest.useFakeTimers();
    const { fake, store } = await bootStore();
    store.actions.askQuestion('P2', 'เป็นกองหน้าไหม');
    store.actions.askQuestion('P2', 'เป็นกองหน้าไหม');
    expect(fake.count('whoamiAskQuestion')).toBe(1);
    await jest.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS + 1);
    store.actions.askQuestion('P2', 'เป็นกองหน้าไหม');
    expect(fake.count('whoamiAskQuestion')).toBe(2);
  });
});

// ---------- #135 ----------
describe('#135 after a rejoin the countdown starts from `remainingMs`', () => {
  const room = { ...roomPayload(), players: [PLAYERS.me, PLAYERS.a, PLAYERS.b] };
  const clue = { ...room, status: 'clue', ...gameStartedPayload() };
  const question = { ...room, status: 'question', ...quizQuestionPayload(), hasAnswered: false };
  const whoami = { ...room, status: 'whoami_turn', ...whoamiStartedPayload() };
  const reveal = { ...room, status: 'reveal', result: { outcome: 'x' }, readyTimeoutMs: 30000 };
  const whoamiReveal = { ...room, status: 'whoami_reveal', result: { reveals: [] }, readyTimeoutMs: 30000 };

  type Case = [string, Record<string, unknown>, 'clue' | 'quiz' | 'whoami' | 'result' | 'whoamiReveal', number];
  const cases: Case[] = [
    ['clue', clue, 'clue', 30000],
    ['question', question, 'quiz', 15000],
    ['whoami turn', whoami, 'whoami', 30000],
    ['ready (blacksheep result)', reveal, 'result', 30000],
    ['ready (whoami reveal)', whoamiReveal, 'whoamiReveal', 30000],
  ];

  it.each(cases)('%s: deadline = now + remainingMs, the ring keeps the full length', async (_name, payload, slice, full) => {
    const { fake, store } = await bootStore();
    fake.fire('rejoined', { ...payload, remainingMs: 4000 });
    const state = store.get()[slice] as { deadline: number; readyTimeoutMs?: number; timeoutMs?: number; turnTimeoutMs?: number };
    expect(state.deadline).toBe(NOW + 4000);
    if (slice === 'clue') expect(store.get().turnTimeoutMs).toBe(full);
    else expect(state.readyTimeoutMs ?? state.timeoutMs ?? state.turnTimeoutMs).toBe(full);
  });

  it.each(cases)('%s: no remainingMs (older server) keeps the full time', async (_name, payload, slice, full) => {
    const { fake, store } = await bootStore();
    fake.fire('rejoined', payload);
    expect((store.get()[slice] as { deadline: number }).deadline).toBe(NOW + full);
  });

  it('the next clue turn after a rejoin gets the full time again', async () => {
    const { fake, store } = await bootStore();
    fake.fire('rejoined', { ...clue, remainingMs: 4000 });
    fake.fire('clueSubmitted', { clues: [], currentTurnId: 'P2', currentTurnNickname: 'guest101', clueRoundNumber: 1, clueRoundsRequired: 3 });
    expect(store.get().clue?.deadline).toBe(NOW + 30000);
  });
});

// ---------- #130 ----------
describe('#130 the vote has a visible 60 s countdown', () => {
  const room = roomPayload({ players: [PLAYERS.me, PLAYERS.a, PLAYERS.b] });
  const open = { clues: [], players: [PLAYERS.me, PLAYERS.a, PLAYERS.b] };
  const seconds = () => screen.getByTestId('countdown-timer-seconds').props.children;

  async function show(event: string, payload: Record<string, unknown>) {
    const h = await setupGame();
    await renderGameScreen(h, <VotingScreen services={h.services} />);
    await act(async () => {
      h.fake.fire('roomCreated', room);
      h.fake.fire(event, payload);
      await flush();
    });
    return h;
  }

  it('counts down from voteTimeoutMs, stays after you voted, and sends nothing at zero', async () => {
    jest.useFakeTimers();
    const h = await show('cluePhaseComplete', { ...open, voteTimeoutMs: 60000 });
    expect(seconds()).toBe(60);
    await act(() => jest.advanceTimersByTimeAsync(10_000));
    expect(seconds()).toBe(50);
    await fireEvent.press(screen.getByTestId('vote-P2'));
    expect(seconds()).toBe(50);
    await act(() => jest.advanceTimersByTimeAsync(60_000));
    expect(seconds()).toBe(0);
    expect(h.fake.emitted.map((e) => e.event)).toEqual(['submitVote']);
  });

  it('a rejoin into voting starts from remainingMs, with the full length for the bar', async () => {
    jest.useFakeTimers();
    await show('rejoined', { ...room, status: 'voting', ...open, votesIn: 1, totalPlayers: 3, hasVoted: true, voteTimeoutMs: 60000, remainingMs: 15000 });
    expect(seconds()).toBe(15);
    expect(screen.getByTestId('countdown-timer').props.accessibilityValue.now).toBe(25);
  });

  it('no voteTimeoutMs (older server): no timer, the screen still works', async () => {
    const h = await show('cluePhaseComplete', open);
    expect(screen.queryByTestId('countdown-timer')).toBeNull();
    await fireEvent.press(screen.getByTestId('vote-P2'));
    expect(h.fake.sent('submitVote')).toEqual(['P2']);
  });

  it('the vote after an inconclusive one counts from the start again', async () => {
    jest.useFakeTimers();
    const h = await show('cluePhaseComplete', { ...open, voteTimeoutMs: 60000 });
    await act(() => jest.advanceTimersByTimeAsync(45_000));
    await act(async () => {
      h.fake.fire('votingInconclusive', { clues: [], currentTurnId: 'ME', currentTurnNickname: 'สมชาย', clueRoundNumber: 2, clueRoundsRequired: 3 });
      h.fake.fire('cluePhaseComplete', { ...open, voteTimeoutMs: 60000 });
      await flush();
    });
    await act(() => jest.advanceTimersByTimeAsync(200));
    expect(seconds()).toBe(60);
  });
});

// ---------- #128 ----------
describe('#128 login while the server is not answering', () => {
  const pendingForever = () => new Promise<never>(() => undefined);

  function actionsWithServerWait(attempts: LoginAttempt[]): LoginActions {
    const guest = jest.fn((attempt?: LoginAttempt) => {
      attempts.push(attempt ?? {});
      attempt?.onServerWait?.(true);
      return pendingForever();
    });
    return { guest, google: jest.fn(async () => null), apple: jest.fn(async () => null) };
  }

  it('after 8 s shows the same "slow" words as the opening screen, with a retry that aborts the old attempt', async () => {
    jest.useFakeTimers();
    const attempts: LoginAttempt[] = [];
    const actions = actionsWithServerWait(attempts);
    await renderWithSafeArea(<LoginScreen apiBaseUrl="http://test" actions={actions} googleConfigured apple={null} />);
    await fireEvent.press(screen.getByTestId('login-guest'));
    await act(() => jest.advanceTimersByTimeAsync(SLOW_AFTER_MS - 1));
    expect(screen.queryByTestId('login-slow')).toBeNull();
    await act(() => jest.advanceTimersByTimeAsync(2));
    expect(screen.getByText('ช้ากว่าปกตินิดนึง')).toBeTruthy();
    expect(screen.getByText('ยังโหลดอยู่ ลองเช็กสัญญาณเน็ตดู')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('login-retry'));
    expect(actions.guest).toHaveBeenCalledTimes(2);
    expect(attempts[0].signal?.aborted).toBe(true);
    expect(attempts[1].signal?.aborted).toBe(false);
    expect(screen.queryByTestId('login-slow')).toBeNull(); // นับใหม่ของครั้งใหม่
    await act(() => jest.advanceTimersByTimeAsync(SLOW_AFTER_MS + 1));
    expect(screen.getByTestId('login-retry')).toBeTruthy();
    expect(screen.getByTestId('login-guest').props.accessibilityState).toMatchObject({ busy: true });
  });

  it('time spent in the Google/Apple sheet is not "slow"', async () => {
    jest.useFakeTimers();
    const actions: LoginActions = { guest: jest.fn(pendingForever), google: jest.fn(pendingForever), apple: jest.fn(pendingForever) };
    await renderWithSafeArea(<LoginScreen apiBaseUrl="http://test" actions={actions} googleConfigured apple={null} />);
    await fireEvent.press(screen.getByTestId('login-google'));
    await act(() => jest.advanceTimersByTimeAsync(SLOW_AFTER_MS * 3));
    expect(screen.queryByTestId('login-slow')).toBeNull();
  });

  it('retry: the old answer never replaces the new session, and both requests carry the same device secret (one guest)', async () => {
    const answers: ((value: { body: unknown }) => void)[] = [];
    const h = makeServices({ 'POST /api/auth/guest': () => new Promise((resolve) => answers.push(resolve)) });
    const adapter = { configured: true, getIdToken: async () => null };
    const actions = createLoginActions({
      services: h.services,
      local: h.local,
      google: adapter,
      apple: null,
      crypto: { randomBytes: (n: number) => new Uint8Array(n).fill(7), sha256Hex: async (s: string) => s },
    });
    const reply = (token: string, publicName: string) => ({ body: { token, user: makeUser({ kind: 'guest', publicName }) } });

    const first = new AbortController();
    const second = new AbortController();
    const a = actions.guest({ signal: first.signal }).catch(() => 'dropped');
    await flush();
    first.abort();
    const b = actions.guest({ signal: second.signal });
    await flush();
    answers[1](reply('NEW', 'guest2'));
    await b;
    answers[0](reply('OLD', 'guest1'));
    await expect(a).resolves.toBe('dropped');

    expect(h.services.session.getToken()).toBe('NEW');
    expect(h.services.user.get().user?.publicName).toBe('guest2');
    const calls = h.server.callsTo('POST', '/api/auth/guest');
    expect(calls).toHaveLength(2);
    expect(calls[0].body?.deviceSecret).toBe(calls[1].body?.deviceSecret);
  });

  it('a request never hangs forever — but waits longer than a cold start of about a minute', async () => {
    jest.useFakeTimers();
    const fetchImpl = ((_url: string, init?: { signal?: AbortSignal }) =>
      new Promise((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('Aborted'))))) as unknown as typeof fetch;
    const api = createApiClient({ baseUrl: 'https://api.test', getToken: () => null, fetchImpl });
    let outcome: unknown = 'pending';
    void api.get('/api/health', { auth: false }).catch((err) => (outcome = err));
    await jest.advanceTimersByTimeAsync(75_000);
    expect(outcome).toBe('pending');
    await jest.advanceTimersByTimeAsync(API_TIMEOUT_MS - 75_000 + 1);
    expect(outcome).toBeInstanceOf(ApiError);
    expect(outcome).toMatchObject({ status: 0, message: NETWORK_ERROR_MESSAGE });
  });

  it('after the time limit the login screen says it could not connect and the buttons work again', async () => {
    jest.useFakeTimers();
    const fetchImpl = ((_url: string, init?: { signal?: AbortSignal }) =>
      new Promise((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('Aborted'))))) as unknown as typeof fetch;
    const api = createApiClient({ baseUrl: 'https://api.test', getToken: () => null, fetchImpl });
    const actions: LoginActions = {
      guest: (attempt) => {
        attempt?.onServerWait?.(true);
        return api.post('/api/auth/guest', {}, { auth: false, signal: attempt?.signal });
      },
      google: async () => null,
      apple: async () => null,
    };
    await renderWithSafeArea(<LoginScreen apiBaseUrl="http://test" actions={actions} googleConfigured apple={null} />);
    await fireEvent.press(screen.getByTestId('login-guest'));
    await act(() => jest.advanceTimersByTimeAsync(API_TIMEOUT_MS + 1));
    expect(screen.getByTestId('login-error').props.children).toBe(NETWORK_ERROR_MESSAGE);
    expect(screen.queryByTestId('login-slow')).toBeNull();
    expect(screen.getByTestId('login-guest').props.accessibilityState).toMatchObject({ busy: false, disabled: false });
  });
});

// ---------- #137 ----------
describe('#137 why the session ended', () => {
  const disabled = { status: 401, body: { error: 'กรุณาเข้าสู่ระบบก่อน', code: 'ACCOUNT_DISABLED' } };

  async function signedIn(me: { status?: number; body?: unknown }, kind: 'guest' | 'member' = 'member') {
    const h = makeServices({ 'GET /api/auth/me': me, 'POST /api/auth/logout': me }, { token: { kind, value: 'T' } });
    await h.services.session.load();
    return h;
  }

  it('ACCOUNT_DISABLED on a signed-in request ends the session with that reason', async () => {
    const h = await signedIn(disabled);
    await h.services.api.get('/api/auth/me').catch(() => undefined);
    await flush();
    expect(h.services.session.get()).toBeNull();
    expect(h.services.session.endReason()).toBe('account_disabled');
  });

  it('the same with a 403', async () => {
    const h = await signedIn({ ...disabled, status: 403 });
    await h.services.api.get('/api/auth/me').catch(() => undefined);
    await flush();
    expect(h.services.session.endReason()).toBe('account_disabled');
  });

  it('an expired token (401 without code) and a normal logout carry no reason', async () => {
    const h = await signedIn({ status: 401, body: { error: 'กรุณาเข้าสู่ระบบก่อน' } });
    await h.services.api.get('/api/auth/me').catch(() => undefined);
    await flush();
    expect(h.services.session.get()).toBeNull();
    expect(h.services.session.endReason()).toBeNull();

    const out = await signedIn({ status: 204 });
    await out.services.signOut();
    expect(out.services.session.endReason()).toBeNull();
  });

  it('a new login forgets the reason', async () => {
    const h = await signedIn(disabled);
    await h.services.api.get('/api/auth/me').catch(() => undefined);
    await flush();
    await h.services.session.save('NEW', 'guest');
    expect(h.services.session.endReason()).toBeNull();
  });

  it('a reason that arrives just after the kick is still recorded — unless someone signed in again', async () => {
    const session = createSessionStore({ secure: createMemoryStore(), local: createMemoryStore() });
    await session.save('A', 'member');
    await session.invalidate('A');
    expect(session.endReason()).toBeNull();
    await session.invalidate('A', 'account_disabled');
    expect(session.endReason()).toBe('account_disabled');

    await session.save('B', 'member');
    await session.invalidate('A', 'account_disabled');
    expect(session.endReason()).toBeNull();
    expect(session.getToken()).toBe('B');
  });

  it('login screen: shows the notice, and drops it when a login is tried', async () => {
    const onDismissNotice = jest.fn();
    const actions: LoginActions = { guest: jest.fn(async () => ({}) as never), google: jest.fn(async () => null), apple: jest.fn(async () => null) };
    await renderWithSafeArea(<LoginScreen apiBaseUrl="http://test" actions={actions} googleConfigured apple={null} notice="บัญชีนี้ถูกปิดการใช้งาน" onDismissNotice={onDismissNotice} />);
    expect(screen.getByTestId('login-error').props.children).toBe('บัญชีนี้ถูกปิดการใช้งาน');
    await fireEvent.press(screen.getByTestId('login-guest'));
    expect(onDismissNotice).toHaveBeenCalled();
  });
});

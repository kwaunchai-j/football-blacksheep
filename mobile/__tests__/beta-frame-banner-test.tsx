import { act, screen } from '@testing-library/react-native';

import { createSessionStore } from '../src/auth/session';
import { createMemoryStore } from '../src/auth/storage';
import { createGameStore } from '../src/game/gameStore';
import { createRoomSessionStore } from '../src/game/roomSession';
import QuizFinishedScreen from '../src/screens/QuizFinishedScreen';
import ResultScreen from '../src/screens/ResultScreen';
import { PLAYERS, createFakeSocket, quizQuestionPayload, quizRevealPayload, roomPayload, roundResultPayload } from '../test-utils/fakeSocket';
import { renderGameScreen, setupGame, type GameHarness } from '../test-utils/gameHarness';
import { flush } from '../test-utils/harness';

// T-2723 · UX-59 · RM-17 · TP-2723: แถบ "ได้กรอบ Beta Tester" บนจอผลเกมห้อง — แสดงเฉพาะเมื่อ server ส่ง betaFrameGranted · event มาก่อน/หลังจอผลก็แสดง · ไม่ค้างข้ามเกม
const GRANT = { frameCode: 'beta_tester' };
const BANNER = 'beta-frame-banner';

async function bootStore() {
  const fake = createFakeSocket({ connected: true });
  const local = createMemoryStore();
  const session = createSessionStore({ secure: createMemoryStore(), local });
  await session.save('T', 'guest');
  const store = createGameStore({ socket: fake.socket, getPid: async () => 'ME', roomSession: createRoomSessionStore(local), session, now: () => 1_000 });
  const stop = store.start();
  await flush();
  return { fake, store, stop };
}

describe('game store — betaFrameGranted is held until the result screen shows it (T-2723)', () => {
  it('keeps the grant whether it arrives before or after the result, and never invents one', async () => {
    const { fake, store, stop } = await bootStore();
    fake.fire('roomCreated', roomPayload());
    expect(store.get().betaGrant).toBeNull(); // ไม่ได้ event = ไม่มีแถบ

    fake.fire('betaFrameGranted', GRANT); // มาก่อนจอผล (ยังอยู่จอโหวต)
    fake.fire('cluePhaseComplete', { clues: [], players: [PLAYERS.me, PLAYERS.a] });
    fake.fire('roundResult', roundResultPayload());
    expect(store.get()).toMatchObject({ screen: 'result', betaGrant: { frameCode: 'beta_tester' } });
    stop();
  });

  it('ignores a payload without a frame code', async () => {
    const { fake, store, stop } = await bootStore();
    fake.fire('roomCreated', roomPayload());
    fake.fire('betaFrameGranted', {});
    fake.fire('betaFrameGranted', { frameCode: '  ' });
    fake.fire('betaFrameGranted', { frameCode: 7 });
    expect(store.get().betaGrant).toBeNull();
    stop();
  });

  it('does not carry over: next game, back to the lobby, aborted round, leaving the room, a new room', async () => {
    const { fake, store, stop } = await bootStore();
    const grantOnResult = () => {
      fake.fire('roundResult', roundResultPayload());
      fake.fire('betaFrameGranted', GRANT);
      expect(store.get().betaGrant).not.toBeNull();
    };
    fake.fire('roomCreated', roomPayload());

    grantOnResult();
    fake.fire('gameStarted', { category: 'c', yourWord: 'w', turnOrder: [], currentTurnNickname: 'a', currentTurnId: 'P2', isYourTurn: false, clueRoundNumber: 1, clueRoundsRequired: 3, turnTimeoutMs: 30000 });
    expect(store.get().betaGrant).toBeNull();

    grantOnResult();
    fake.fire('backToLobby', { players: [PLAYERS.me] });
    expect(store.get().betaGrant).toBeNull();

    grantOnResult();
    fake.fire('roundAborted', { message: 'x' });
    expect(store.get().betaGrant).toBeNull();

    grantOnResult();
    store.actions.leaveRoom();
    expect(store.get().betaGrant).toBeNull();

    fake.fire('betaFrameGranted', GRANT); // มาตอนอยู่หน้าแรก (ออกห้องไปแล้ว) — ห้องใหม่ต้องไม่รับไปแสดง
    fake.fire('roomCreated', roomPayload());
    expect(store.get().betaGrant).toBeNull();

    fake.fire('quizQuestion', quizQuestionPayload());
    fake.fire('betaFrameGranted', GRANT);
    fake.fire('quizFinished', { scoreboard: [] });
    expect(store.get()).toMatchObject({ screen: 'quizFinished', betaGrant: { frameCode: 'beta_tester' } });
    fake.fire('quizQuestion', quizQuestionPayload());
    expect(store.get().betaGrant).toBeNull();
    stop();
  });

  it('a reconnect on the same result screen keeps it (same banner); a reconnect to any other screen drops it', async () => {
    const { fake, store, stop } = await bootStore();
    const base = { code: 'AB12C', mode: 'blacksheep', isHost: false, players: [PLAYERS.a], difficulty: 'standard', clueRoundsRequired: 3 };
    const reveal = { ...base, status: 'reveal', result: { winner: 'x' }, readyCount: 0, totalPlayers: 3, readyTimeoutMs: 30000, alreadyReady: false };
    fake.fire('roomCreated', roomPayload());
    fake.fire('roundResult', roundResultPayload());
    fake.fire('betaFrameGranted', GRANT);
    fake.fire('rejoined', reveal);
    expect(store.get()).toMatchObject({ screen: 'result', betaGrant: { frameCode: 'beta_tester' } });
    fake.fire('rejoined', { ...base, status: 'lobby' });
    expect(store.get().betaGrant).toBeNull();
    // ต่อใหม่เข้าจอผลจากจออื่น = ไม่แสดงแถบ (ไม่ใช่ครั้งแรกที่เห็นผล)
    fake.fire('betaFrameGranted', GRANT);
    fake.fire('rejoined', reveal);
    expect(store.get().betaGrant).toBeNull();
    stop();
  });
});

const ROOM = { players: [PLAYERS.me, PLAYERS.a, PLAYERS.b] };
type Ui = (h: GameHarness) => React.ReactElement;

async function mount(ui: Ui, events: [string, unknown][], room: Record<string, unknown> = {}) {
  const h = await setupGame();
  await renderGameScreen(h, ui(h));
  await act(async () => {
    h.fake.fire('roomCreated', roomPayload({ ...ROOM, ...room }));
    for (const [event, payload] of events) h.fake.fire(event, payload);
    await flush();
  });
  return h;
}
const fire = (h: GameHarness, event: string, payload?: unknown) => act(async () => void h.fake.fire(event, payload));

describe('<ResultScreen> banner (UX-59 · TP-2723)', () => {
  const ui: Ui = (h) => <ResultScreen services={h.services} />;
  const result = ['roundResult', roundResultPayload()] as [string, unknown];

  it('event after the result: shows the banner under the header; the main button is still there', async () => {
    const h = await mount(ui, [result]);
    expect(screen.queryByTestId(BANNER)).toBeNull();
    await fire(h, 'betaFrameGranted', GRANT);
    expect(screen.getByText('ได้กรอบ Beta Tester')).toBeTruthy();
    expect(screen.getByTestId(BANNER)).toBeTruthy();
    expect(screen.getByTestId(BANNER).props.accessibilityLabel).toBe('ได้กรอบ Beta Tester');
    expect(screen.getByTestId('ready-button')).toBeTruthy();
  });

  it('event before the result: the banner is on the result screen as soon as it shows', async () => {
    await mount(ui, [['betaFrameGranted', GRANT], result]);
    expect(screen.getByTestId(BANNER)).toBeTruthy();
  });

  it('no event → no banner (and no profile hint — the approved bar has none)', async () => {
    await mount(ui, [result]);
    expect(screen.queryByTestId(BANNER)).toBeNull();
    expect(screen.queryByText(/โปรไฟล์/)).toBeNull();
  });

  it('a guest and a member see the same single line', async () => {
    await mount(ui, [result, ['betaFrameGranted', GRANT]]);
    expect(screen.getAllByText('ได้กรอบ Beta Tester')).toHaveLength(1);
  });

  it('is gone once the next game starts (nothing sticks to the following game)', async () => {
    const h = await mount(ui, [result, ['betaFrameGranted', GRANT]]);
    expect(screen.getByTestId(BANNER)).toBeTruthy();
    await fire(h, 'backToLobby', { players: [PLAYERS.me] });
    expect(screen.queryByTestId(BANNER)).toBeNull();
    await fire(h, 'roundResult', roundResultPayload());
    expect(screen.queryByTestId(BANNER)).toBeNull();
  });
});

describe('<QuizFinishedScreen> banner (UX-59 · TP-2723)', () => {
  const ui: Ui = (h) => <QuizFinishedScreen services={h.services} />;
  const quiz = { mode: 'quiz' };
  const question = ['quizQuestion', quizQuestionPayload()] as [string, unknown];
  const finished = ['quizFinished', { scoreboard: quizRevealPayload().scoreboard }] as [string, unknown];

  it('event after the result: banner on top, the back button still there for the host', async () => {
    const h = await mount(ui, [question, finished], quiz);
    expect(screen.queryByTestId(BANNER)).toBeNull();
    await fire(h, 'betaFrameGranted', GRANT);
    expect(screen.getByText('ได้กรอบ Beta Tester')).toBeTruthy();
    expect(screen.getByTestId(BANNER)).toBeTruthy();
    expect(screen.getByTestId('back-to-lobby')).toBeTruthy();
  });

  it('event before the result: shown when the screen appears', async () => {
    await mount(ui, [question, ['betaFrameGranted', GRANT], finished], quiz);
    expect(screen.getByTestId(BANNER)).toBeTruthy();
  });

  it('no event → no banner', async () => {
    await mount(ui, [question, finished], quiz);
    expect(screen.queryByTestId(BANNER)).toBeNull();
  });
});

import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';

import { AGE_ANSWER_KEY, createMemoryStore, MEMBER_TOKEN_KEY } from '../src/auth/storage';
import { createServices, type Services } from '../src/services';
import {
  PLAYERS,
  clueTurnPayload,
  createFakeSocket,
  gameStartedPayload,
  quizQuestionPayload,
  quizRevealPayload,
  roomPayload,
  roundResultPayload,
  votingClues,
  whoamiRevealPayload,
  whoamiStartedPayload,
  whoamiTurnUpdatePayload,
} from '../test-utils/fakeSocket';
import { BETA_CONFIG, createFakeServer, flush, makeUser } from '../test-utils/harness';

// เดินหนึ่งรอบเต็มของแต่ละโหมดผ่านโครง route จริง (src/app) — ทุกจอมาจาก event ของ server เท่านั้น (GameNavigator) และทุกสิ่งที่ผู้เล่นทำออกไปเป็น event ที่ถูกต้อง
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

function boot() {
  const server = createFakeServer({
    'GET /api/app/config': { body: BETA_CONFIG },
    'GET /api/auth/me': { body: { user: makeUser({ kind: 'member' }) } },
    'GET /api/frames': { body: { frames: [] } },
  });
  const secure = createMemoryStore();
  void secure.setItem(MEMBER_TOKEN_KEY, 'MT');
  const real: Services = createServices({
    apiBaseUrl: 'https://api.test',
    secure,
    local: (() => {
      const local = createMemoryStore();
      void local.setItem(AGE_ANSWER_KEY, 'adult'); // ด่านอายุ (F-18) มีเทสต์ของตัวเองใน account-screens-test
      return local;
    })(),
    fetchImpl: server.fetchImpl as unknown as typeof fetch,
    io: jest.fn(() => ({ on: jest.fn(), off: jest.fn(), emit: jest.fn(), connect: jest.fn(), disconnect: jest.fn(), connected: false, active: false })) as never,
  });
  const fake = createFakeSocket();
  (globalThis as unknown as { __TEST_SERVICES__: Services }).__TEST_SERVICES__ = { ...real, socket: fake.socket, getPid: async () => 'ME' };
  return { fake };
}

async function enterRoom(mode: 'blacksheep' | 'quiz' | 'whoami') {
  const { fake } = boot();
  await renderRouter(APP_DIR);
  await screen.findByTestId('create-room');
  await act(async () => void (await flush()));
  await act(async () => fake.fire('roomCreated', roomPayload({ mode, players: [PLAYERS.me, PLAYERS.a, PLAYERS.b] })));
  await waitFor(() => expect(screen).toHavePathname('/lobby'));
  await fireEvent.press(screen.getByTestId('start-round'));
  expect(fake.count('startRound')).toBe(1);
  const go = async (event: string, payload: unknown, path: string) => {
    await act(async () => fake.fire(event, payload));
    await waitFor(() => expect(screen).toHavePathname(path));
  };
  return { fake, go };
}

describe('one full round per mode through the real routes (T-2101)', () => {
  it('blacksheep: lobby → clue → voting → result → ready → back to the lobby', async () => {
    const { fake, go } = await enterRoom('blacksheep');

    await go('gameStarted', gameStartedPayload(), '/clue');
    expect(screen.getByTestId('your-word').props.children).toBe('เมสซี่');
    await fireEvent.changeText(screen.getByTestId('clue-input'), 'อาร์เจนตินา');
    await fireEvent.press(screen.getByTestId('clue-send'));
    expect(fake.sent('submitClue')).toEqual(['อาร์เจนตินา']);
    await act(async () => fake.fire('clueSubmitted', clueTurnPayload()));
    expect(screen.getByText('อาร์เจนตินา')).toBeTruthy();
    expect(screen.getByTestId('waiting-clue')).toBeTruthy();

    await go('cluePhaseComplete', { clues: votingClues, players: [PLAYERS.me, PLAYERS.a, PLAYERS.b] }, '/voting');
    await fireEvent.press(screen.getByTestId('vote-P2'));
    expect(fake.sent('submitVote')).toEqual(['P2']);
    await act(async () => fake.fire('voteProgress', { votesIn: 3, totalPlayers: 3 }));

    await go('roundResult', roundResultPayload(), '/result');
    expect(screen.getByTestId('outcome-title').props.children).toBe('ชาวบ้านชนะ!');
    await fireEvent.press(screen.getByTestId('ready-button'));
    expect(fake.count('readyForNextRound')).toBe(1);

    await go('backToLobby', { players: [PLAYERS.me, PLAYERS.a, PLAYERS.b] }, '/lobby');
    expect(screen.getByTestId('start-round')).toBeTruthy();
  });

  it('blacksheep: an inconclusive vote goes back to the clue screen and continues', async () => {
    const { go } = await enterRoom('blacksheep');
    await go('gameStarted', gameStartedPayload({ isYourTurn: false, currentTurnId: 'P2', currentTurnNickname: 'guest101' }), '/clue');
    await go('cluePhaseComplete', { clues: votingClues, players: [PLAYERS.me, PLAYERS.a, PLAYERS.b] }, '/voting');
    await go('votingInconclusive', clueTurnPayload({ clueRoundNumber: 4, clueRoundsRequired: 5, currentTurnId: 'ME', currentTurnNickname: 'สมชาย' }), '/clue');
    expect(screen.getByTestId('clue-round')).toHaveTextContent('ใบ้คำ · รอบ 4/5');
    expect(screen.getByTestId('clue-input')).toBeTruthy();
  });

  it('quiz: question → answer → reveal → next question → final scoreboard → host back to the lobby', async () => {
    const { fake, go } = await enterRoom('quiz');

    await go('quizQuestion', quizQuestionPayload(), '/question');
    await fireEvent.press(screen.getByTestId('choice-c'));
    expect(fake.sent('submitAnswer')).toEqual(['c']);
    await act(async () => fake.fire('answerProgress', { answersIn: 3, totalPlayers: 3 }));

    await go('quizQuestionReveal', quizRevealPayload(), '/quiz-reveal');
    expect(screen.getByTestId('my-result').props.children).toBe('คุณตอบผิดหรือไม่ได้ตอบ');

    await go('quizQuestion', quizQuestionPayload({ questionIndex: 1 }), '/question');
    expect(screen.getByTestId('choice-c').props.accessibilityState).toMatchObject({ disabled: false });
    await go('quizFinished', { scoreboard: quizRevealPayload().scoreboard }, '/quiz-finished');
    expect(screen.getByTestId('winner')).toHaveTextContent('มานี', { exact: false });

    await fireEvent.press(screen.getByTestId('back-to-lobby'));
    await fireEvent.press(screen.getByTestId('back-dialog-confirm'));
    expect(fake.count('playAgain')).toBe(1);
    await go('backToLobby', { players: [PLAYERS.me, PLAYERS.a, PLAYERS.b] }, '/lobby');
  });

  it('whoami: ask → be asked and answer → guess → reveal → ready → host ends the game', async () => {
    const { fake, go } = await enterRoom('whoami');

    await go('whoamiRoundStarted', whoamiStartedPayload(), '/whoami-turn');
    await fireEvent.changeText(screen.getByTestId('ask-input'), 'เล่นในอังกฤษไหม');
    await fireEvent.press(screen.getByTestId('ask-send'));
    expect(fake.sent('whoamiAskQuestion')).toEqual([{ targetId: 'P2', question: 'เล่นในอังกฤษไหม' }]);

    const asked = { askerId: 'ME', askerNickname: 'สมชาย', targetId: 'P2', targetNickname: 'guest101', question: 'เล่นในอังกฤษไหม' };
    await act(async () => fake.fire('whoamiTurnUpdate', whoamiTurnUpdatePayload({ pendingQuestion: asked })));
    expect(screen.getByTestId('whoami-status').props.children).toBe('รอ guest101 ตอบคำถามของ สมชาย...');
    const log = [{ askerNickname: 'สมชาย', targetNickname: 'guest101', question: 'เล่นในอังกฤษไหม', answer: 'yes' }];
    await act(async () => fake.fire('whoamiTurnUpdate', whoamiTurnUpdatePayload({ questionLog: log, turnsTaken: 1, currentTurnId: 'P2', currentTurnNickname: 'guest101', nextTargetId: 'ME', nextTargetNickname: 'สมชาย' })));
    expect(screen.getByTestId('log-0')).toHaveTextContent('ใช่', { exact: false });

    const asksMe = { askerId: 'P2', askerNickname: 'guest101', targetId: 'ME', targetNickname: 'สมชาย', question: 'เป็นโค้ชไหม' };
    await act(async () => fake.fire('whoamiTurnUpdate', whoamiTurnUpdatePayload({ questionLog: log, turnsTaken: 1, currentTurnId: 'P2', pendingQuestion: asksMe })));
    await fireEvent.press(screen.getByTestId('answer-yes'));
    expect(fake.sent('whoamiAnswerQuestion')).toEqual(['yes']);

    await act(async () => fake.fire('whoamiTurnUpdate', whoamiTurnUpdatePayload({ questionLog: log, turnsTaken: 2 })));
    await fireEvent.press(screen.getByTestId('guess-open'));
    await fireEvent.press(screen.getByTestId('guess-option-13'));
    await fireEvent.press(screen.getByTestId('guess-confirm'));
    expect(fake.sent('whoamiSubmitGuess')).toEqual([13]);

    await go('whoamiReveal', whoamiRevealPayload(), '/whoami-reveal');
    expect(screen.getByTestId('guessed-P2').props.accessibilityLabel).toBe('ทายถูก');
    await fireEvent.press(screen.getByTestId('ready-button'));
    expect(fake.count('readyForNextRound')).toBe(1);
    await fireEvent.press(screen.getByTestId('end-game'));
    await fireEvent.press(screen.getByTestId('end-game-dialog-confirm'));
    expect(fake.count('playAgain')).toBe(1);
    await go('backToLobby', { players: [PLAYERS.me, PLAYERS.a, PLAYERS.b] }, '/lobby');
  });

  it('leaving from any game screen asks first and returns home', async () => {
    const { fake, go } = await enterRoom('quiz');
    await go('quizQuestion', quizQuestionPayload(), '/question');
    await fireEvent.press(screen.getByTestId('leave-room'));
    await fireEvent.press(screen.getByTestId('leave-dialog-confirm'));
    expect(fake.count('leaveRoom')).toBe(1);
    await waitFor(() => expect(screen).toHavePathname('/'));
  });
});

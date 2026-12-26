// review.md #140 (กลับเข้าห้องตอนโหวตแล้วจอขาว) · #142 (โหวตคนที่ออกไปแล้ว / ปุ่มล็อกค้างเมื่อ server ปฏิเสธ)
import { act, fireEvent, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';

import { GameActionsContext, GameStateContext, useGameState } from '../src/game/gameContexts';
import { NOT_CONNECTED_MESSAGE, RESYNC_HOLD_MS, initialGameState, type GameActions, type Screen } from '../src/game/gameStore';
import { createRoomSessionStore } from '../src/game/roomSession';
import ClueScreen from '../src/screens/ClueScreen';
import LobbyScreen from '../src/screens/LobbyScreen';
import QuestionScreen from '../src/screens/QuestionScreen';
import QuizFinishedScreen from '../src/screens/QuizFinishedScreen';
import QuizRevealScreen from '../src/screens/QuizRevealScreen';
import ResultScreen from '../src/screens/ResultScreen';
import VotingScreen from '../src/screens/VotingScreen';
import WhoamiRevealScreen from '../src/screens/WhoamiRevealScreen';
import WhoamiTurnScreen from '../src/screens/WhoamiTurnScreen';
import type { Services } from '../src/services';
import {
  PLAYERS,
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
import { renderGameScreen, setupGame, type GameHarness } from '../test-utils/gameHarness';
import { flush, makeServices, renderWithSafeArea } from '../test-utils/harness';

const mockReplace = jest.fn();
jest.mock('expo-router', () => {
  const actual = jest.requireActual('expo-router');
  return new Proxy(actual, { get: (target, key) => (key === 'useRouter' ? () => ({ replace: mockReplace }) : target[key as string]) });
});

afterEach(() => {
  jest.useRealTimers();
  mockReplace.mockClear();
});

const PEOPLE = [PLAYERS.me, PLAYERS.a, PLAYERS.b];
const room = roomPayload({ players: PEOPLE });

// จอตามสถานะ (แทน GameNavigator ของแอปจริง)
function ByScreen({ services }: { services: Services }) {
  const state = useGameState();
  if (state.screen === 'lobby') return <LobbyScreen services={services} />;
  if (state.screen === 'clue') return <ClueScreen services={services} />;
  if (state.screen === 'voting') return <VotingScreen services={services} />;
  if (state.screen === 'result') return <ResultScreen services={services} />;
  if (state.screen === 'question') return <QuestionScreen />;
  if (state.screen === 'quizReveal') return <QuizRevealScreen services={services} />;
  if (state.screen === 'quizFinished') return <QuizFinishedScreen services={services} />;
  if (state.screen === 'whoamiTurn') return <WhoamiTurnScreen />;
  if (state.screen === 'whoamiReveal') return <WhoamiRevealScreen services={services} />;
  return null;
}

async function fire(h: GameHarness, ...events: [string, unknown][]) {
  await act(async () => {
    for (const [event, payload] of events) h.fake.fire(event, payload);
    await flush();
  });
}

async function mount(...events: [string, unknown][]) {
  const h = await setupGame();
  await renderGameScreen(h, <ByScreen services={h.services} />);
  await fire(h, ['roomCreated', room], ...events);
  return h;
}

// ---------- #140 ----------
const inconclusive = ['votingInconclusive', { clues: votingClues, currentTurnId: 'ME', currentTurnNickname: 'สมชาย', clueRoundNumber: 2, clueRoundsRequired: 3 }] as [string, unknown];
const votingRejoin = { ...room, status: 'voting', clues: votingClues, players: PEOPLE, votesIn: 1, totalPlayers: 3, hasVoted: false, voteTimeoutMs: 60000, remainingMs: 30000 };
const wordFields = { category: 'นักเตะ', yourWord: 'เมสซี่', turnTimeoutMs: 30000, clueRoundsRequired: 3 };

describe('#140 rejoined during the vote, then the vote is inconclusive', () => {
  it('keeps the word from `rejoined`: the clue screen is complete and usable', async () => {
    const h = await mount(['rejoined', { ...votingRejoin, ...wordFields }]);
    expect(screen.queryByText('เมสซี่')).toBeNull(); // จอโหวตไม่แสดงคำเพิ่ม
    await fire(h, inconclusive);
    expect(screen.getByTestId('your-word').props.children).toBe('เมสซี่');
    expect(screen.getByText('หมวด นักเตะ')).toBeTruthy();
    expect(screen.getByTestId('clue-round')).toHaveTextContent('ใบ้คำ · รอบ 2/3');
    expect(screen.getByTestId('countdown-timer-seconds').props.children).toBe(30);
    await fireEvent.changeText(screen.getByTestId('clue-input'), 'ซ้าย');
    await fireEvent.press(screen.getByTestId('clue-send'));
    expect(h.fake.sent('submitClue')).toEqual(['ซ้าย']);
    expect(h.fake.count('rejoinRoom')).toBe(0);
  });

  it('older server without those fields: never blank — asks for the room again by itself and fills in', async () => {
    const h = await mount(['rejoined', votingRejoin], inconclusive);
    expect(screen.getByText('กำลังเชื่อมต่อเซิร์ฟเวอร์…')).toBeTruthy();
    expect(screen.getByTestId('room-retry')).toBeTruthy();
    expect(screen.getByTestId('leave-room')).toBeTruthy();
    expect(h.fake.sent('rejoinRoom')).toEqual([{ code: 'AB12C', pid: 'ME', rejoinToken: 'RT-1' }]);

    await fire(h, ['rejoined', { ...room, status: 'clue', ...gameStartedPayload(), clues: votingClues }]);
    expect(screen.getByTestId('your-word').props.children).toBe('เมสซี่');
    expect(screen.queryByTestId('room-retry')).toBeNull();
    // ไม่ขึ้น "กลับเข้าเกมแล้ว" ทับข้อความของเกม
    expect(screen.getByTestId('notice-text').props.children).toBe('โหวตไม่ชี้ขาด ไปให้คำใบ้กันต่ออีกรอบ');
  });

  it('retry asks again, but a quick double press asks once', async () => {
    jest.useFakeTimers();
    const h = await mount(['rejoined', votingRejoin], inconclusive);
    expect(h.fake.count('rejoinRoom')).toBe(1);
    await act(() => jest.advanceTimersByTimeAsync(RESYNC_HOLD_MS + 1));
    await fireEvent.press(screen.getByTestId('room-retry'));
    await fireEvent.press(screen.getByTestId('room-retry'));
    await act(async () => void (await flush()));
    expect(h.fake.count('rejoinRoom')).toBe(2);
  });

  it('retry while disconnected says so', async () => {
    const h = await mount(['rejoined', votingRejoin], inconclusive);
    await act(async () => h.fake.drop());
    await fireEvent.press(screen.getByTestId('room-retry'));
    expect(screen.getByTestId('notice-text').props.children).toBe(NOT_CONNECTED_MESSAGE);
  });
});

describe('#140 no room screen is ever left blank without buttons', () => {
  const services = makeServices().services;
  const screens: [Screen, ReactElement][] = [
    ['clue', <ClueScreen key="c" services={services} />],
    ['voting', <VotingScreen key="v" services={services} />],
    ['result', <ResultScreen key="r" services={services} />],
    ['question', <QuestionScreen key="q" />],
    ['quizReveal', <QuizRevealScreen key="qr" services={services} />],
    ['quizFinished', <QuizFinishedScreen key="qf" services={services} />],
    ['whoamiTurn', <WhoamiTurnScreen key="w" />],
    ['whoamiReveal', <WhoamiRevealScreen key="wr" services={services} />],
  ];

  async function show(state: Screen, ui: ReactElement) {
    const resync = jest.fn();
    const actions = { resync, leaveRoom: jest.fn() } as unknown as GameActions;
    await renderWithSafeArea(
      <GameStateContext.Provider value={{ ...initialGameState, screen: state, code: 'AB12C' }}>
        <GameActionsContext.Provider value={actions}>{ui}</GameActionsContext.Provider>
      </GameStateContext.Provider>,
    );
    return resync;
  }

  it.each(screens)('%s without its data: retry + leave, and resyncs by itself', async (name, ui) => {
    const resync = await show(name, ui);
    expect(screen.getByTestId('room-retry')).toBeTruthy();
    expect(screen.getByTestId('leave-room')).toBeTruthy();
    expect(resync).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByTestId('room-retry'));
    expect(resync).toHaveBeenLastCalledWith(true);
  });

  it('while the app is moving to another screen it draws nothing; if it stays, it takes you there', async () => {
    jest.useFakeTimers();
    const resync = await show('lobby', <VotingScreen services={services} />);
    expect(screen.queryByTestId('room-retry')).toBeNull();
    await act(() => jest.advanceTimersByTimeAsync(1000));
    expect(screen.getByTestId('room-retry')).toBeTruthy();
    expect(mockReplace).toHaveBeenCalledWith('/lobby');
    expect(resync).not.toHaveBeenCalled();
  });
});

describe('#140 rejoin at phase X, the game moves to phase Y: the new screen has its data', () => {
  const clue = { ...room, status: 'clue', ...gameStartedPayload() };
  const question = { ...room, status: 'question', ...quizQuestionPayload(), hasAnswered: false };
  const quizReveal = { ...room, status: 'question_reveal', reveal: quizRevealPayload() };
  const result = { ...room, status: 'reveal', result: roundResultPayload(), readyTimeoutMs: 30000 };
  const whoami = { ...room, status: 'whoami_turn', ...whoamiStartedPayload() };
  const whoamiOver = { ...room, status: 'whoami_reveal', result: whoamiRevealPayload(), readyTimeoutMs: 30000 };

  it.each<[string, unknown, [string, unknown]]>([
    ['clue → voting', clue, ['cluePhaseComplete', { clues: votingClues, players: PEOPLE, voteTimeoutMs: 60000 }]],
    ['voting → result', { ...votingRejoin, ...wordFields }, ['roundResult', roundResultPayload()]],
    ['voting → clue', { ...votingRejoin, ...wordFields }, inconclusive],
    ['result → next round', result, ['gameStarted', gameStartedPayload()]],
    ['question → reveal', question, ['quizQuestionReveal', quizRevealPayload()]],
    ['question reveal → next question', quizReveal, ['quizQuestion', quizQuestionPayload({ questionIndex: 1 })]],
    ['question reveal → finished', quizReveal, ['quizFinished', { scoreboard: [], winners: [] }]],
    ['whoami turn → next turn', whoami, ['whoamiTurnUpdate', whoamiTurnUpdatePayload()]],
    ['whoami turn → reveal', whoami, ['whoamiReveal', whoamiRevealPayload()]],
    ['whoami reveal → next round', whoamiOver, ['whoamiRoundStarted', whoamiStartedPayload()]],
  ])('%s', async (_name, rejoin, next) => {
    const h = await mount(['rejoined', rejoin], next);
    expect(screen.getByTestId('leave-room')).toBeTruthy();
    expect(screen.queryByTestId('room-retry')).toBeNull();
    expect(h.fake.count('rejoinRoom')).toBe(0);
  });
});

// ---------- #142 ----------
const openVote = ['cluePhaseComplete', { clues: votingClues, players: PEOPLE, voteTimeoutMs: 60000 }] as [string, unknown];
const reject = ['gameError', { message: 'ผู้เล่นที่โหวตไม่อยู่ในห้องแล้ว' }] as [string, unknown];
const disabled = (id: string) => screen.getByTestId(id).props.accessibilityState.disabled;

describe('#142 voting after someone left', () => {
  it('a player who left disappears at once; one who only dropped stays; the count follows voteProgress', async () => {
    const h = await mount(openVote);
    await fire(h, ['playerListUpdate', { players: [PLAYERS.me, { ...PLAYERS.a, connected: false }, PLAYERS.b] }]);
    expect(screen.getByTestId('vote-P2')).toBeTruthy();
    await fire(h, ['playerListUpdate', { players: [PLAYERS.me, PLAYERS.a] }], ['voteProgress', { votesIn: 0, totalPlayers: 2 }]);
    expect(screen.queryByTestId('vote-P3')).toBeNull();
    expect(screen.getByTestId('vote-P2')).toBeTruthy();
    expect(screen.getByTestId('votes-in')).toHaveTextContent('โหวตแล้ว 0 จาก 2 คน');
  });

  it('a refused vote unlocks the screen so another player can be picked', async () => {
    const h = await mount(openVote);
    await fireEvent.press(screen.getByTestId('vote-P3'));
    expect(screen.getByTestId('vote-sent')).toBeTruthy();
    await fire(h, reject);
    expect(screen.queryByTestId('vote-sent')).toBeNull();
    expect(disabled('vote-P2')).toBe(false);
    await fireEvent.press(screen.getByTestId('vote-P2'));
    expect(h.fake.sent('submitVote')).toEqual(['P3', 'P2']);
  });

  it('a refused "skip" unlocks too', async () => {
    const h = await mount(openVote);
    await fireEvent.press(screen.getByTestId('vote-skip'));
    await fire(h, reject);
    expect(screen.queryByTestId('vote-sent')).toBeNull();
    expect(disabled('vote-P2')).toBe(false);
  });

  it('a vote the server already reported on rejoin stays locked', async () => {
    const h = await mount(['rejoined', { ...votingRejoin, hasVoted: true }]);
    await fire(h, reject);
    expect(screen.getByTestId('vote-sent')).toBeTruthy();
  });
});

describe('#142 the same lock on answer and ready', () => {
  it('a refused answer unlocks the choices', async () => {
    const h = await mount(['quizQuestion', quizQuestionPayload()]);
    await fireEvent.press(screen.getByTestId('choice-a'));
    expect(disabled('choice-b')).toBe(true);
    await fire(h, ['gameError', { message: 'ยังไม่ถึงเวลาตอบ' }]);
    expect(disabled('choice-b')).toBe(false);
    expect(screen.queryByText('ล็อกคำตอบแล้ว')).toBeNull();
    await fireEvent.press(screen.getByTestId('choice-b'));
    expect(h.fake.sent('submitAnswer')).toEqual(['a', 'b']);
  });

  it.each<[string, [string, unknown]]>([
    ['blacksheep result', ['roundResult', roundResultPayload()]],
    ['whoami reveal', ['whoamiReveal', whoamiRevealPayload()]],
  ])('%s: a refused "ready" can be pressed again', async (_name, event) => {
    const h = await mount(event);
    await fireEvent.press(screen.getByTestId('ready-button'));
    expect(disabled('ready-button')).toBe(true);
    await fire(h, ['gameError', { message: 'ยังไม่ถึงเวลากดพร้อม' }]);
    expect(disabled('ready-button')).toBe(false);
    await fireEvent.press(screen.getByTestId('ready-button'));
    expect(h.fake.count('readyForNextRound')).toBe(2);
  });

  it('a refused "end game" does not undo "ready"', async () => {
    const h = await mount(['roundResult', roundResultPayload()]);
    await fireEvent.press(screen.getByTestId('ready-button'));
    await fireEvent.press(screen.getByTestId('end-game'));
    await fireEvent.press(screen.getByTestId('end-game-dialog-confirm'));
    await fire(h, ['gameError', { message: 'ล้มเหลว' }]);
    expect(disabled('ready-button')).toBe(true);
  });
});

// ---------- #141 ----------
const returned = ['voteReturned', { message: 'คนที่คุณโหวตออกจากห้องไปแล้ว โหวตใหม่ได้' }] as [string, unknown];

describe('#141 the player you voted for left: the vote comes back', () => {
  it('unlocks, clears the pick, shows the message as information, and the countdown keeps going', async () => {
    jest.useFakeTimers();
    const h = await mount(openVote);
    await fireEvent.press(screen.getByTestId('vote-P3'));
    await act(() => jest.advanceTimersByTimeAsync(20_000));
    await fire(h, ['playerListUpdate', { players: [PLAYERS.me, PLAYERS.a] }], returned, ['voteProgress', { votesIn: 0, totalPlayers: 2 }]);
    expect(screen.queryByTestId('vote-sent')).toBeNull();
    expect(screen.queryByTestId('vote-P3')).toBeNull();
    expect(screen.getByTestId('vote-P2').props.accessibilityState).toMatchObject({ selected: false, disabled: false });
    expect(screen.getByTestId('notice-text').props.children).toBe('คนที่คุณโหวตออกจากห้องไปแล้ว โหวตใหม่ได้');
    expect(screen.queryByText('✕', { includeHiddenElements: true })).toBeNull(); // ไม่ใช่แถบ error
    expect(screen.getByTestId('votes-in')).toHaveTextContent('โหวตแล้ว 0 จาก 2 คน');
    expect(screen.getByTestId('countdown-timer-seconds').props.children).toBe(40);
    await fireEvent.press(screen.getByTestId('vote-P2'));
    expect(h.fake.sent('submitVote')).toEqual(['P3', 'P2']);
  });

  it('also unlocks a vote the screen only knows from a rejoin', async () => {
    const h = await mount(['rejoined', { ...votingRejoin, hasVoted: true }]);
    await fire(h, returned);
    expect(screen.queryByTestId('vote-sent')).toBeNull();
    expect(disabled('vote-P2')).toBe(false);
  });

  it('arriving after the vote screen is gone does nothing', async () => {
    const h = await mount(openVote);
    await fireEvent.press(screen.getByTestId('vote-P2'));
    await fire(h, ['roundResult', roundResultPayload()], returned);
    expect(screen.getByTestId('ready-button')).toBeTruthy();
    expect(screen.queryByText('คนที่คุณโหวตออกจากห้องไปแล้ว โหวตใหม่ได้')).toBeNull();
  });
});

// ---------- จำนวนรอบใบ้ในห้องรอหลังกลับเข้าห้อง ----------
describe('the lobby shows the rounds the host chose, not the extended count of one round', () => {
  const extended = { ...votingRejoin, ...wordFields, clueRoundsRequired: 4 };
  const backToLobby = ['backToLobby', { players: PEOPLE }] as [string, unknown];
  const subtitle = () => screen.getByTestId('lobby-subtitle').props.children;

  it.each(['voting', 'clue'])('same session: a reconnect during %s keeps the chosen 3', async (status) => {
    const h = await mount(['rejoined', { ...extended, status, ...(status === 'clue' ? gameStartedPayload() : {}), clueRoundsRequired: 4 }], backToLobby);
    expect(subtitle()).toBe('3 รอบใบ้ · ระดับมาตรฐาน');
    expect(h.fake.count('rejoinRoom')).toBe(0);
  });

  async function restart(saved: Record<string, unknown>) {
    const h = await setupGame();
    await createRoomSessionStore(h.local).save({ code: 'AB12C', nickname: 'สมชาย', rejoinToken: 'RT-1', ...saved });
    await renderGameScreen(h, <ByScreen services={h.services} />);
    await act(async () => void (await flush()));
    await fire(h, ['rejoined', extended], backToLobby);
    return h;
  }

  it('app restarted during the vote: uses the value saved when the room was entered', async () => {
    await restart({ clueRounds: 5 });
    expect(subtitle()).toBe('5 รอบใบ้ · ระดับมาตรฐาน');
  });

  it('nothing saved (session stored by the previous build): the count is left out, not guessed', async () => {
    await restart({});
    expect(subtitle()).toBe('ระดับมาตรฐาน');
  });
});

import { act, fireEvent, screen } from '@testing-library/react-native';

import ClueScreen from '../src/screens/ClueScreen';
import LobbyScreen from '../src/screens/LobbyScreen';
import QuizFinishedScreen from '../src/screens/QuizFinishedScreen';
import QuizRevealScreen from '../src/screens/QuizRevealScreen';
import ResultScreen from '../src/screens/ResultScreen';
import VotingScreen from '../src/screens/VotingScreen';
import { applyBlocked, BLOCK_WAIT_MS, HIDDEN_NAME, NO_BLOCKS } from '../src/game/blockState';
import { BLOCK_FAILED_MESSAGE, REQUEST_TIMEOUT_MS } from '../src/game/gameStore';
import { PLAYERS, clueTurnPayload, gameStartedPayload, quizRevealPayload, roomPayload, roundResultPayload, votingClues } from '../test-utils/fakeSocket';
import { renderGameScreen, setupGame, type GameHarness } from '../test-utils/gameHarness';
import { flush } from '../test-utils/harness';

// การบล็อกและซ่อนชื่อในห้อง (F-18 ST-6 · ST-15 · BL-1 · BL-4 · UX-66 · UX-67)
const ROOM = { players: [PLAYERS.me, PLAYERS.a, PLAYERS.b] };
type Ui = (h: GameHarness) => React.ReactElement;
const lobbyUi: Ui = (h) => <LobbyScreen services={h.services} />;
const clueUi: Ui = (h) => <ClueScreen services={h.services} />;
const votingUi: Ui = (h) => <VotingScreen services={h.services} />;

async function mount(ui: Ui, { blocked = [], events = [], auto = true }: { blocked?: string[]; events?: [string, unknown][]; auto?: boolean } = {}) {
  const h = await setupGame();
  h.fake.blocks.pids = blocked;
  h.fake.blocks.auto = auto;
  await renderGameScreen(h, ui(h));
  await act(async () => {
    h.fake.fire('roomCreated', roomPayload(ROOM));
    for (const [event, payload] of events) h.fake.fire(event, payload);
    await flush();
  });
  return h;
}
const fire = (h: GameHarness, event: string, payload?: unknown) => act(async () => void h.fake.fire(event, payload));
const notice = () => screen.getByTestId('notice-text').props.children;
const noNameAnywhere = (name: string) => {
  expect(screen.queryByText(new RegExp(name))).toBeNull();
  expect(screen.queryAllByLabelText(new RegExp(name))).toHaveLength(0);
};

afterEach(() => jest.useRealTimers());

describe('block from the room (ST-6 · ST-15)', () => {
  it('lobby rows of other players have "รายงาน" and "บล็อก"; your own row has neither', async () => {
    await mount(lobbyUi);
    expect(screen.getByTestId('report-P2')).toBeTruthy();
    expect(screen.getByTestId('block-P2')).toBeTruthy();
    expect(screen.queryByTestId('block-ME')).toBeNull();
  });

  it('asks first, sends only the pid, spins until the server answers, then hides the player and says where to undo', async () => {
    const h = await mount(lobbyUi);
    await fireEvent.press(screen.getByTestId('block-P2'));
    expect(screen.getByText('บล็อก guest101?')).toBeTruthy();
    expect(screen.getByText(/เขาไม่รู้ว่าถูกบล็อก/)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('block-dialog-confirm'));
    expect(h.fake.sent('blockPlayer')).toEqual([{ targetId: 'P2' }]);
    expect(screen.getByText('กำลังบล็อก…')).toBeTruthy();
    expect(screen.getByTestId('block-dialog-cancel').props.accessibilityState).toMatchObject({ disabled: true });
    await fire(h, 'playerBlocked', { targetId: 'P2' });
    expect(screen.queryByTestId('block-dialog')).toBeNull();
    expect(notice()).toBe('บล็อก guest101 แล้ว · ยกเลิกได้ที่โปรไฟล์');
    expect(screen.getByText(HIDDEN_NAME)).toBeTruthy();
    expect(screen.queryByTestId('block-P2')).toBeNull();
    expect(screen.getByTestId('reveal-P2')).toBeTruthy();
  });

  it('cancelling the dialog sends nothing', async () => {
    const h = await mount(lobbyUi);
    await fireEvent.press(screen.getByTestId('block-P2'));
    await fireEvent.press(screen.getByTestId('block-dialog-cancel'));
    expect(h.fake.count('blockPlayer')).toBe(0);
  });

  it('a server refusal closes the dialog, shows its message and keeps the name', async () => {
    const h = await mount(lobbyUi);
    await fireEvent.press(screen.getByTestId('block-P2'));
    await fireEvent.press(screen.getByTestId('block-dialog-confirm'));
    await fire(h, 'gameError', { message: 'บล็อกไม่สำเร็จ ลองอีกครั้ง' });
    expect(screen.queryByTestId('block-dialog')).toBeNull();
    expect(notice()).toBe('บล็อกไม่สำเร็จ ลองอีกครั้ง');
    expect(screen.getByText('guest101')).toBeTruthy();
  });

  it('no answer at all → gives up after the request timeout with "บล็อกไม่สำเร็จ"', async () => {
    await mount(lobbyUi);
    jest.useFakeTimers();
    await fireEvent.press(screen.getByTestId('block-P2'));
    await fireEvent.press(screen.getByTestId('block-dialog-confirm'));
    await act(async () => void jest.advanceTimersByTime(REQUEST_TIMEOUT_MS));
    expect(notice()).toBe(BLOCK_FAILED_MESSAGE);
    expect(screen.queryByTestId('block-dialog')).toBeNull();
  });
});

describe('hidden names (BL-4 · UX-67)', () => {
  it('never draws a name before `blockedPlayers` arrives', async () => {
    const h = await mount(lobbyUi, { auto: false });
    expect(screen.getByText('สมชาย')).toBeTruthy(); // ของตัวเองไม่ต้องรอ
    expect(screen.getByTestId('block-checking')).toBeTruthy();
    expect(screen.getAllByTestId('name-pending')).toHaveLength(2);
    noNameAnywhere('guest101');
    noNameAnywhere('มานี');
    expect(screen.queryByTestId('block-P2')).toBeNull();
    await fire(h, 'blockedPlayers', { pids: ['P2'] });
    expect(screen.queryByTestId('block-checking')).toBeNull();
    expect(screen.getByText('มานี')).toBeTruthy();
    expect(screen.getByText(HIDDEN_NAME)).toBeTruthy();
    noNameAnywhere('guest101');
  });

  it(`a server that never sends it does not leave the room stuck: names appear after ${BLOCK_WAIT_MS} ms, and later joiners do not wait`, async () => {
    const h = await mount(lobbyUi, { auto: false, events: [] });
    // ชุดแรกเริ่มนับตั้งแต่ roomCreated (ตัวจับเวลาจริง) — เข้าห้องใหม่ภายใต้ตัวจับเวลาปลอมเพื่อคุมเวลา
    jest.useFakeTimers();
    await fire(h, 'roomJoined', roomPayload(ROOM));
    await act(async () => void jest.advanceTimersByTime(BLOCK_WAIT_MS - 1));
    noNameAnywhere('guest101');
    await act(async () => void jest.advanceTimersByTime(1));
    expect(screen.getByText('guest101')).toBeTruthy();
    await fire(h, 'playerListUpdate', { players: [...ROOM.players, { ...PLAYERS.a, id: 'P4', nickname: 'guest202' }] });
    expect(screen.getByText('guest202')).toBeTruthy();
  });

  it('a player who joins later is not named until the next `blockedPlayers`', async () => {
    const h = await mount(lobbyUi);
    h.fake.blocks.auto = false;
    await fire(h, 'playerListUpdate', { players: [...ROOM.players, { ...PLAYERS.a, id: 'P4', nickname: 'guest202' }] });
    noNameAnywhere('guest202');
    expect(screen.getByText('guest101')).toBeTruthy(); // คนที่ตรวจแล้วไม่กระพริบ
    await fire(h, 'blockedPlayers', { pids: [] });
    expect(screen.getByText('guest202')).toBeTruthy();
  });

  it('two hidden players are numbered; "ดู" reveals one, "ซ่อน" hides it again; report shows the masked name', async () => {
    await mount(lobbyUi, { blocked: ['P2', 'P3'] });
    expect(screen.getByText(`${HIDDEN_NAME} (1)`)).toBeTruthy();
    expect(screen.getByText(`${HIDDEN_NAME} (2)`)).toBeTruthy();
    expect(screen.getAllByTestId('avatar-hidden', { includeHiddenElements: true })).toHaveLength(2);
    await fireEvent.press(screen.getByTestId('report-P2'));
    expect(screen.getByText(`รายงาน ${HIDDEN_NAME} (1)?`)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('report-dialog-cancel'));
    await fireEvent.press(screen.getByTestId('reveal-P2'));
    expect(screen.getByText('guest101')).toBeTruthy();
    expect(screen.getByText('คุณบล็อกไว้')).toBeTruthy();
    noNameAnywhere('มานี');
    await fireEvent.press(screen.getByTestId('reveal-P2'));
    noNameAnywhere('guest101');
  });

  it('disconnect and skipped-turn notices do not name a blocked player', async () => {
    const h = await mount(lobbyUi, { blocked: ['P2'] });
    await fire(h, 'playerDisconnected', { nickname: 'guest101' });
    expect(notice()).toBe(`${HIDDEN_NAME} หลุดการเชื่อมต่อ กำลังรอกลับมา...`);
    await fire(h, 'clueTimedOut', { skippedNickname: 'guest101', voluntary: false });
    expect(notice()).toBe(`${HIDDEN_NAME} หมดเวลาใบ้ ข้ามไปคนถัดไป`);
  });

  it('clue screen: name, turn order, wait line and every clue are hidden; each clue reveals on its own', async () => {
    await mount(clueUi, {
      blocked: ['P2'],
      events: [
        ['gameStarted', gameStartedPayload({ isYourTurn: false, currentTurnId: 'P2', currentTurnNickname: 'guest101' })],
        ['clueSubmitted', clueTurnPayload({ clues: [{ id: 'P2', nickname: 'guest101', clue: 'ไมอามี', skipped: false }, { id: 'P2', nickname: 'guest101', clue: 'สีชมพู', skipped: false }], currentTurnId: 'P2', currentTurnNickname: 'guest101' })],
      ],
    });
    noNameAnywhere('guest101');
    expect(screen.queryByText('ไมอามี')).toBeNull();
    expect(screen.getByTestId('waiting-clue')).toHaveTextContent(`รอ ${HIDDEN_NAME} พูดคำใบ้…`);
    expect(screen.getByText(`2. ${HIDDEN_NAME}`)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('clue:P2:0'));
    expect(screen.getByText('ไมอามี')).toBeTruthy();
    expect(screen.queryByText('สีชมพู')).toBeNull();
    noNameAnywhere('guest101'); // ดูคำใบ้ไม่ได้เปิดชื่อ
    expect(screen.getByTestId('report-P2')).toBeTruthy();
    expect(screen.queryByTestId('block-P2')).toBeNull();
  });

  // คนที่บล็อกออกจากห้องไปแล้ว แล้วเราโหลดหน้าใหม่: server รวม pid ของเขาใน blockedPlayers
  it('someone who already left: their leftover clue and name stay hidden', async () => {
    const h = await mount(clueUi, {
      events: [
        ['gameStarted', gameStartedPayload()],
        ['clueSubmitted', clueTurnPayload({ clues: [{ id: 'P2', nickname: 'guest101', clue: 'ไมอามี', skipped: false }] })],
      ],
    });
    h.fake.blocks.auto = false;
    await fire(h, 'playerListUpdate', { players: ROOM.players.filter((p) => p.id !== 'P2') });
    await fire(h, 'blockedPlayers', { pids: ['P2'] });
    noNameAnywhere('guest101');
    expect(screen.queryByText('ไมอามี')).toBeNull();
  });

  it('the hidden names follow the departed: from leftover clues, or the full `nicknames` list when the server sends it', () => {
    const start = applyBlocked(NO_BLOCKS, [{ id: 'P2', nickname: 'guest101' }], ['P2']);
    expect(start.blockedNames).toEqual(['guest101']);
    const listed = applyBlocked(start, [], ['P2', 'P9'], ['guest101', 'guest999']);
    expect(listed.blockedNames).toEqual(['guest101', 'guest999']);
    expect(applyBlocked(listed, [], [], []).blockedNames).toEqual([]);
  });

  it('voting: "ดู" is not a vote; the hidden row can still be voted for', async () => {
    const h = await mount(votingUi, {
      blocked: ['P2'],
      events: [
        ['gameStarted', gameStartedPayload()],
        ['cluePhaseComplete', { clues: votingClues, players: ROOM.players }],
      ],
    });
    expect(screen.getByText('คำใบ้ซ่อนไว้')).toBeTruthy();
    expect(screen.queryByText('*** · ไมอามี')).toBeNull();
    noNameAnywhere('guest101');
    await fireEvent.press(screen.getByTestId('reveal-P2'));
    expect(h.fake.count('submitVote')).toBe(0);
    expect(screen.getByText('guest101')).toBeTruthy();
    expect(screen.getByText('*** · ไมอามี')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('reveal-P2'));
    await fireEvent.press(screen.getByTestId('vote-P2'));
    expect(h.fake.sent('submitVote')).toEqual(['P2']);
  });

  it('result: the eliminated line, the black-sheep card and the board are masked; tapping the card reveals', async () => {
    await mount((h) => <ResultScreen services={h.services} />, {
      blocked: ['P2'],
      events: [
        ['gameStarted', gameStartedPayload()],
        ['roundResult', roundResultPayload()],
      ],
    });
    noNameAnywhere('guest101');
    expect(screen.getByTestId('eliminated')).toHaveTextContent(`ผู้เล่นที่ถูกโหวตออก: ${HIDDEN_NAME}`);
    expect(screen.getByTestId('blacksheep-name')).toHaveTextContent(HIDDEN_NAME);
    expect(screen.getByText('แตะเพื่อดูชื่อ')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('sheep-card'));
    expect(screen.getByTestId('blacksheep-name')).toHaveTextContent('guest101');
    expect(screen.getByText('แตะเพื่อซ่อนอีกครั้ง')).toBeTruthy();
  });

  it('quiz reveal and final screens mask a blocked player (winner card: tap to reveal)', async () => {
    await mount((h) => <QuizRevealScreen services={h.services} />, { blocked: ['P2'], events: [['quizQuestionReveal', quizRevealPayload()]] });
    noNameAnywhere('guest101');
    expect(screen.getByTestId('result-P2')).toHaveTextContent(new RegExp(HIDDEN_NAME));
  });

  it('quiz finished: the winner card is masked until tapped, the board too', async () => {
    await mount((h) => <QuizFinishedScreen services={h.services} />, {
      blocked: ['P2'],
      events: [['quizFinished', { scoreboard: [{ nickname: 'guest101', avatar: null, points: 900 }], winners: [{ nickname: 'guest101', avatar: null, points: 900 }] }]],
    });
    noNameAnywhere('guest101');
    expect(screen.getByText('แตะเพื่อดูชื่อ')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('winner-solo'));
    expect(screen.getAllByText('guest101').length).toBeGreaterThan(0);
  });

  it('a blocked player who left is still masked on the scoreboard', async () => {
    const h = await mount((h) => <ResultScreen services={h.services} />, {
      blocked: ['P2'],
      events: [
        ['gameStarted', gameStartedPayload()],
        ['roundResult', roundResultPayload({ blacksheepNickname: 'มานี', eliminatedNickname: 'มานี' })],
      ],
    });
    h.fake.blocks.pids = [];
    await fire(h, 'playerListUpdate', { players: [PLAYERS.me, PLAYERS.b] });
    noNameAnywhere('guest101');
  });
});

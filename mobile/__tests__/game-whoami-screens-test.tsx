import { act, fireEvent, screen } from '@testing-library/react-native';

import WhoamiRevealScreen from '../src/screens/WhoamiRevealScreen';
import WhoamiTurnScreen from '../src/screens/WhoamiTurnScreen';
import { PLAYERS, roomPayload, whoamiRevealPayload, whoamiStartedPayload, whoamiTurnUpdatePayload } from '../test-utils/fakeSocket';
import { renderGameScreen, setupGame, type GameHarness } from '../test-utils/gameHarness';
import { flush } from '../test-utils/harness';

const ROOM = { players: [PLAYERS.me, PLAYERS.a, PLAYERS.b], mode: 'whoami' };
type Ui = (h: GameHarness) => React.ReactElement;

async function mount(ui: Ui, events: [string, unknown][], { host = true }: { host?: boolean } = {}) {
  const h = await setupGame();
  await renderGameScreen(h, ui(h));
  await act(async () => {
    h.fake.fire('roomCreated', roomPayload({ ...ROOM, isHost: host }));
    for (const [event, payload] of events) h.fake.fire(event, payload);
    await flush();
  });
  return h;
}
const fire = (h: GameHarness, event: string, payload?: unknown) => act(async () => void h.fake.fire(event, payload));
const started = (over: Record<string, unknown> = {}) => ['whoamiRoundStarted', whoamiStartedPayload(over)] as [string, unknown];

const PENDING_ME = { askerId: 'P2', askerNickname: 'guest101', targetId: 'ME', targetNickname: 'สมชาย', question: 'เล่นในอังกฤษไหม' };
const PENDING_OTHER = { askerId: 'ME', askerNickname: 'สมชาย', targetId: 'P2', targetNickname: 'guest101', question: 'เล่นในอังกฤษไหม' };

describe('<WhoamiTurnScreen> (T-2101 · B-812…B-814)', () => {
  const ui: Ui = () => <WhoamiTurnScreen />;

  // F-18 · review.md #155 (จ)
  it('never shows the name of a blocked player, on screen or to a screen reader', async () => {
    const h = await mount(ui, [started(), ['whoamiTurnUpdate', whoamiTurnUpdatePayload({ pendingQuestion: PENDING_ME })]]);
    expect(screen.queryAllByText(/guest101/).length).toBeGreaterThan(0);
    await fire(h, 'blockedPlayers', { pids: ['P2'], nicknames: ['guest101'] });
    expect(screen.queryByText(/guest101/)).toBeNull();
    expect(screen.queryAllByLabelText(/guest101/)).toHaveLength(0);
    expect(screen.getByTestId('pending-question')).toBeTruthy();
  });

  it('shows the other players’ identities, hides your own ("?"), the turn counter and the countdown', async () => {
    await mount(ui, [started()]);
    expect(screen.getByText('คุณคือใคร?')).toBeTruthy();
    expect(screen.getByTestId('other-P2')).toHaveTextContent('guest101', { exact: false });
    expect(screen.getByTestId('other-P2')).toHaveTextContent('เมสซี่', { exact: false });
    expect(screen.getByTestId('other-P3')).toHaveTextContent('โรนัลโด้', { exact: false });
    expect(screen.queryByTestId('other-ME')).toBeNull();
    expect(screen.getByTestId('turn-counter')).toHaveTextContent('ตาที่ 1 / 12', { exact: false });
    expect(Number(screen.getByTestId('countdown-timer-seconds').props.children)).toBeGreaterThanOrEqual(29);
    expect(screen.getByTestId('log-empty').props.children).toBe('ยังไม่มีคำถาม');
  });

  it('your turn: asks the next player (trimmed, capped at 120), clears the field, and the question goes to the right target', async () => {
    const h = await mount(ui, [started()]);
    expect(screen.getByText('ถึงตาคุณ · ถาม guest101')).toBeTruthy();
    expect(screen.getByTestId('ask-input').props.maxLength).toBe(120);
    expect(screen.getByTestId('ask-send').props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.changeText(screen.getByTestId('ask-input'), '   ');
    expect(screen.getByTestId('ask-send').props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.changeText(screen.getByTestId('ask-input'), '  เล่นในอังกฤษไหม ');
    await fireEvent.press(screen.getByTestId('ask-send'));
    expect(h.fake.sent('whoamiAskQuestion')).toEqual([{ targetId: 'P2', question: 'เล่นในอังกฤษไหม' }]);
    expect(screen.getByTestId('ask-input').props.value).toBe('');
  });

  it('after asking, the asker waits for the target to answer (naming who is being asked)', async () => {
    const h = await mount(ui, [started()]);
    await fire(h, 'whoamiTurnUpdate', whoamiTurnUpdatePayload({ pendingQuestion: PENDING_OTHER }));
    expect(screen.queryByTestId('ask-input')).toBeNull();
    expect(screen.getByTestId('whoami-status').props.children).toBe('รอ guest101 ตอบคำถามของ สมชาย...');
  });

  it('when you are asked: shows the question and yes / no / unsure, each sending its value', async () => {
    const h = await mount(ui, [started({ currentTurnId: 'P2', currentTurnNickname: 'guest101', nextTargetId: 'ME', nextTargetNickname: 'สมชาย' })]);
    expect(screen.getByTestId('whoami-status').props.children).toBe('รอ guest101 ถามหรือทาย...');
    await fire(h, 'whoamiTurnUpdate', whoamiTurnUpdatePayload({ currentTurnId: 'P2', currentTurnNickname: 'guest101', nextTargetId: 'ME', pendingQuestion: PENDING_ME }));
    expect(screen.getByText('guest101 ถามคุณ')).toBeTruthy();
    expect(screen.getByTestId('pending-question')).toHaveTextContent('เล่นในอังกฤษไหม', { exact: false });
    for (const [value, label] of [['yes', 'ใช่'], ['no', 'ไม่ใช่'], ['unsure', 'ไม่แน่ใจ']]) {
      expect(screen.getByTestId(`answer-${value}`).props.accessibilityLabel).toBe(label);
    }
    await fireEvent.press(screen.getByTestId('answer-unsure'));
    expect(h.fake.sent('whoamiAnswerQuestion')).toEqual(['unsure']);
  });

  it('question history lists who asked whom, with the answer', async () => {
    const h = await mount(ui, [started()]);
    await fire(h, 'whoamiTurnUpdate', whoamiTurnUpdatePayload({ questionLog: [{ askerNickname: 'สมชาย', targetNickname: 'guest101', question: 'เล่นในอังกฤษไหม', answer: 'yes' }, { askerNickname: 'guest101', targetNickname: 'มานี', question: 'โค้ชหรือเปล่า', answer: 'unsure' }] }));
    expect(screen.queryByTestId('log-empty')).toBeNull();
    expect(screen.getByTestId('log-0')).toHaveTextContent('สมชาย ถาม guest101', { exact: false });
    expect(screen.getByTestId('log-0')).toHaveTextContent('ใช่', { exact: false });
    expect(screen.getByTestId('log-1')).toHaveTextContent('ไม่แน่ใจ', { exact: false });
  });

  it('guessing: opens a searchable list, confirm stays disabled until a pick, cancel sends nothing, confirm sends the entity id', async () => {
    const h = await mount(ui, [started()]);
    await fireEvent.press(screen.getByTestId('guess-open'));
    expect(screen.getByTestId('guess-confirm').props.accessibilityState).toMatchObject({ disabled: true });
    expect(screen.getByTestId('guess-option-11')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('guess-search'), 'เปป');
    expect(screen.queryByTestId('guess-option-11')).toBeNull();
    expect(screen.getByTestId('guess-option-13')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('guess-cancel'));
    expect(h.fake.count('whoamiSubmitGuess')).toBe(0);
    expect(screen.queryByTestId('guess-search')).toBeNull();

    await fireEvent.press(screen.getByTestId('guess-open'));
    await fireEvent.press(screen.getByTestId('guess-option-12'));
    expect(screen.getByTestId('guess-confirm').props.accessibilityState).toMatchObject({ disabled: false });
    await fireEvent.press(screen.getByTestId('guess-confirm'));
    expect(h.fake.sent('whoamiSubmitGuess')).toEqual([12]);
    expect(screen.queryByTestId('guess-search')).toBeNull();
  });

  it('the guess list closes by itself when the turn moves on, and does not reappear on the next turn', async () => {
    const h = await mount(ui, [started()]);
    await fireEvent.press(screen.getByTestId('guess-open'));
    expect(screen.getByTestId('guess-search')).toBeTruthy();
    await fire(h, 'whoamiTurnUpdate', whoamiTurnUpdatePayload({ currentTurnId: 'P2', currentTurnNickname: 'guest101', nextTargetId: 'P3', meta: { type: 'timeout' } }));
    expect(screen.queryByTestId('guess-search')).toBeNull();
    await fire(h, 'whoamiTurnUpdate', whoamiTurnUpdatePayload({ currentTurnId: 'ME', currentTurnNickname: 'สมชาย', nextTargetId: 'P2' }));
    expect(screen.queryByTestId('guess-search')).toBeNull();
    expect(screen.getByTestId('guess-open')).toBeTruthy();
  });

  it('once you guessed right you only wait; others who guessed right are marked', async () => {
    const h = await mount(ui, [started()]);
    await fire(h, 'whoamiTurnUpdate', whoamiTurnUpdatePayload({ currentTurnId: 'P2', currentTurnNickname: 'guest101', finishedPids: ['ME', 'P3'] }));
    expect(screen.getByTestId('whoami-status').props.children).toBe('คุณทายตัวตนตัวเองถูกแล้ว รอเพื่อนคนอื่นเล่นต่อ...');
    expect(screen.getByTestId('other-P3')).toHaveTextContent('ทายถูกแล้ว', { exact: false });
    expect(screen.getByTestId('other-P2')).not.toHaveTextContent('ทายถูกแล้ว', { exact: false });
  });

  it('has the leave arrow with a confirm', async () => {
    const h = await mount(ui, [started()]);
    await fireEvent.press(screen.getByTestId('leave-room'));
    await fireEvent.press(screen.getByTestId('leave-dialog-confirm'));
    expect(h.fake.count('leaveRoom')).toBe(1);
  });
});

describe('<WhoamiRevealScreen> (T-2101 · B-815)', () => {
  const ui: Ui = (h) => <WhoamiRevealScreen services={h.services} />;
  const reveal = ['whoamiReveal', whoamiRevealPayload()] as [string, unknown];

  it('reveals everyone’s identity with right/wrong marks, and the in-room scores', async () => {
    await mount(ui, [started(), reveal]);
    expect(screen.getByText('เฉลยตัวตนทุกคน!')).toBeTruthy();
    expect(screen.getByTestId('reveal-ME')).toHaveTextContent('เปป กวาร์ดิโอล่า', { exact: false });
    expect(screen.getByTestId('guessed-P2').props.accessibilityLabel).toBe('ทายถูก');
    expect(screen.getByTestId('guessed-P3').props.accessibilityLabel).toBe('ทายไม่ถูก');
    expect(screen.getByTestId('rank-row-0').props.accessibilityLabel).toBe('อันดับ 1 guest101 5 แต้ม');
    expect(screen.queryByText(/เหรียญ/)).toBeNull();
  });

  it('ready / countdown / end-game work like the blacksheep result (with host confirm)', async () => {
    const h = await mount(ui, [started(), reveal]);
    expect(screen.getByTestId('ready-timer', { includeHiddenElements: true })).toBeTruthy();
    await fireEvent.press(screen.getByTestId('ready-button'));
    expect(h.fake.count('readyForNextRound')).toBe(1);
    expect(screen.getByText('รอผู้เล่นคนอื่น...')).toBeTruthy();
    await fire(h, 'readyProgress', { readyCount: 3, totalPlayers: 3 });
    expect(screen.queryByTestId('ready-timer', { includeHiddenElements: true })).toBeNull();
    await fireEvent.press(screen.getByTestId('end-game'));
    await fireEvent.press(screen.getByTestId('end-game-dialog-confirm'));
    expect(h.fake.count('playAgain')).toBe(1);
  });

  it('a non-host has no end-game button; the leave arrow is there', async () => {
    await mount(ui, [started(), reveal], { host: false });
    expect(screen.queryByTestId('end-game')).toBeNull();
    expect(screen.getByTestId('leave-room')).toBeTruthy();
  });
});

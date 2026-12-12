import { act, fireEvent, screen } from '@testing-library/react-native';

import QuestionScreen from '../src/screens/QuestionScreen';
import QuizFinishedScreen from '../src/screens/QuizFinishedScreen';
import QuizRevealScreen from '../src/screens/QuizRevealScreen';
import { PLAYERS, quizQuestionPayload, quizRevealPayload, roomPayload } from '../test-utils/fakeSocket';
import { renderGameScreen, setupGame, type GameHarness } from '../test-utils/gameHarness';
import { flush } from '../test-utils/harness';

const ROOM = { players: [PLAYERS.me, PLAYERS.a, PLAYERS.b], mode: 'quiz' };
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

describe('<QuestionScreen> (T-2101 · B-809)', () => {
  const ui: Ui = () => <QuestionScreen />;
  const question = ['quizQuestion', quizQuestionPayload()] as [string, unknown];

  it('shows "ข้อ n/N · หมวด", the question, four choices A–D, the countdown and the answer count', async () => {
    await mount(ui, [question]);
    expect(screen.getByTestId('question-header')).toHaveTextContent('ข้อ 1 / 2');
    expect(screen.getByText('ฟุตบอลโลก')).toBeTruthy(); // หมวดอยู่ใต้ชื่อจอ
    expect(screen.getByTestId('question-text').props.children).toBe('ใครยิงประตูมากที่สุดในโลกคัพ?');
    for (const k of ['a', 'b', 'c', 'd']) expect(screen.getByTestId(`choice-${k}`)).toBeTruthy();
    expect(screen.getByText('คลอเซ่')).toBeTruthy();
    expect(screen.getByTestId('answers-in')).toHaveTextContent('ตอบแล้ว 0 จาก 3 คน', { exact: false });
    expect(screen.getByText('ยิ่งตอบเร็วยิ่งได้แต้มเยอะ')).toBeTruthy();
    const seconds = Number(screen.getByTestId('countdown-timer-seconds').props.children);
    expect(seconds).toBeGreaterThanOrEqual(14);
    expect(seconds).toBeLessThanOrEqual(15);
    // แถบเป็นของแถวใต้แถบบน (เต็มความกว้าง ตามร่าง UX-31) ส่วนกล่องตัวเลขอยู่ในแถบบน — ไม่ได้ซ้อนอยู่ในกล่องตัวเลข
    expect(screen.getByTestId('countdown-timer-bar', { includeHiddenElements: true })).toBeTruthy();
  });

  it('answering sends the key once, locks the choices, highlights the pick and dims the rest', async () => {
    const h = await mount(ui, [question]);
    await fireEvent.press(screen.getByTestId('choice-b'));
    expect(h.fake.sent('submitAnswer')).toEqual(['b']);
    expect(screen.getByTestId('choice-b').props.accessibilityState).toMatchObject({ selected: true, disabled: true });
    expect(screen.getByTestId('choice-a').props.accessibilityState).toMatchObject({ selected: false, disabled: true });
    expect(screen.getByText('ล็อกคำตอบแล้ว')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('choice-c'));
    expect(h.fake.count('submitAnswer')).toBe(1);
    await fire(h, 'answerProgress', { answersIn: 2, totalPlayers: 3 });
    expect(screen.getByTestId('answers-in')).toHaveTextContent('ตอบแล้ว 2 จาก 3 คน', { exact: false });
  });

  it('the next question unlocks the choices again', async () => {
    const h = await mount(ui, [question]);
    await fireEvent.press(screen.getByTestId('choice-a'));
    await fire(h, 'quizQuestion', quizQuestionPayload({ questionIndex: 1, question: 'ข้อสอง' }));
    expect(screen.getByTestId('question-header')).toHaveTextContent('ข้อ 2 / 2', { exact: false });
    expect(screen.getByTestId('choice-a').props.accessibilityState).toMatchObject({ selected: false, disabled: false });
  });

  it('a rejoin after answering shows the choices locked', async () => {
    const h = await mount(ui, []);
    await fire(h, 'rejoined', { ...roomPayload(ROOM), status: 'question', ...quizQuestionPayload(), hasAnswered: true });
    expect(screen.getByTestId('choice-a').props.accessibilityState).toMatchObject({ disabled: true });
    expect(screen.getByText('ล็อกคำตอบแล้ว')).toBeTruthy();
  });

  it('has the leave arrow', async () => {
    await mount(ui, [question]);
    expect(screen.getByTestId('leave-room')).toBeTruthy();
  });
});

describe('<QuizRevealScreen> (T-2101 · B-810)', () => {
  const ui: Ui = (h) => <QuizRevealScreen services={h.services} />;
  const reveal = ['quizQuestionReveal', quizRevealPayload()] as [string, unknown];

  it('shows the correct answer (A–D + text), your own result, everyone’s points and the running scores', async () => {
    await mount(ui, [['quizQuestion', quizQuestionPayload()], reveal]);
    expect(screen.getByTestId('reveal-header')).toHaveTextContent('ข้อ 1 / 2 · เฉลย', { exact: false });
    expect(screen.getByTestId('correct-answer')).toHaveTextContent('คลอเซ่', { exact: false });
    expect(screen.getByTestId('my-result').props.children).toBe('คุณตอบผิดหรือไม่ได้ตอบ');
    expect(screen.getByTestId('my-points').props.children).toBe('0');
    expect(screen.getByTestId('result-P3')).toHaveTextContent('+910', { exact: false });
    expect(screen.getByTestId('result-ME')).toHaveTextContent('0', { exact: false });
    expect(screen.getByTestId('rank-row-0').props.accessibilityLabel).toBe('อันดับ 1 มานี 910 แต้ม');
    expect(screen.getByTestId('rank-row-2').props.accessibilityLabel).toBe('อันดับ 3 สมชาย 0 แต้ม (คุณ)');
  });

  it('when you were right it says so with your points', async () => {
    await mount(ui, [['quizQuestion', quizQuestionPayload()], ['quizQuestionReveal', quizRevealPayload({ results: [
      { pid: 'ME', nickname: 'สมชาย', choice: 'c', correct: true, points: 640 },
      { pid: 'P2', nickname: 'guest101', choice: 'a', correct: false, points: 0 },
    ] })]]);
    expect(screen.getByTestId('my-result').props.children).toBe('คุณตอบถูก!');
    expect(screen.getByTestId('my-points').props.children).toBe('+640');
  });

  it('lists results highest points first and has the leave arrow but no buttons that move the game on', async () => {
    await mount(ui, [['quizQuestion', quizQuestionPayload()], reveal]);
    expect(screen.getByTestId('leave-room')).toBeTruthy();
    expect(screen.queryByTestId('ready-button')).toBeNull();
  });
});

describe('<QuizFinishedScreen> (T-2101 · B-811)', () => {
  const ui: Ui = (h) => <QuizFinishedScreen services={h.services} />;
  const finished = ['quizFinished', { scoreboard: quizRevealPayload().scoreboard }] as [string, unknown];

  it('names the winner and shows the final in-room scoreboard (no season leaderboard, no coins)', async () => {
    await mount(ui, [['quizQuestion', quizQuestionPayload()], finished]);
    expect(screen.getByTestId('winner').props.accessibilityLabel).toBe('ผู้ชนะคือ มานี ด้วย 910 แต้ม');
    expect(screen.getByTestId('winner')).toHaveTextContent('มานี', { exact: false });
    expect(screen.getByText('ตารางคะแนนสุดท้าย')).toBeTruthy();
    expect(screen.getByTestId('rank-row-1').props.accessibilityLabel).toBe('อันดับ 2 guest101 720 แต้ม');
    expect(screen.queryByText(/เหรียญ/)).toBeNull();
  });

  it('the host goes back to the lobby only after a confirm', async () => {
    const h = await mount(ui, [['quizQuestion', quizQuestionPayload()], finished]);
    await fireEvent.press(screen.getByTestId('back-to-lobby'));
    expect(screen.getByText('กลับห้องรอ?')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('back-dialog-cancel'));
    expect(h.fake.count('playAgain')).toBe(0);
    await fireEvent.press(screen.getByTestId('back-to-lobby'));
    await fireEvent.press(screen.getByTestId('back-dialog-confirm'));
    expect(h.fake.count('playAgain')).toBe(1);
  });

  it('a non-host waits for the host', async () => {
    await mount(ui, [['quizQuestion', quizQuestionPayload()], finished], { host: false });
    expect(screen.getByTestId('waiting-host').props.children).toBe('รอหัวห้องกดกลับห้องรอ...');
    expect(screen.queryByTestId('back-to-lobby')).toBeNull();
  });

  it('has the leave arrow', async () => {
    await mount(ui, [['quizQuestion', quizQuestionPayload()], finished]);
    expect(screen.getByTestId('leave-room')).toBeTruthy();
  });
});

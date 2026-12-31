import { act, fireEvent, screen } from '@testing-library/react-native';
import { Animated, StyleSheet } from 'react-native';

import ClueScreen from '../src/screens/ClueScreen';
import ResultScreen from '../src/screens/ResultScreen';
import VotingScreen from '../src/screens/VotingScreen';
import {
  PLAYERS,
  clueTurnPayload,
  gameStartedPayload,
  roomPayload,
  roundResultPayload,
  votingClues,
} from '../test-utils/fakeSocket';
import { renderGameScreen, setupGame, type GameHarness } from '../test-utils/gameHarness';
import { flush } from '../test-utils/harness';

const ROOM = { players: [PLAYERS.me, PLAYERS.a, PLAYERS.b] };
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

describe('<ClueScreen> (T-2101 · B-801…B-804)', () => {
  const clueUi: Ui = (h) => <ClueScreen services={h.services} />;
  const started = (over: Record<string, unknown> = {}) => ['gameStarted', gameStartedPayload(over)] as [string, unknown];

  it('shows the category, round n/N, your own word, the turn order and the countdown', async () => {
    await mount(clueUi, [started({ isYourTurn: false, currentTurnId: 'P2', currentTurnNickname: 'guest101' })]);
    expect(screen.getByText('หมวด นักเตะ')).toBeTruthy();
    expect(screen.getByTestId('clue-round')).toHaveTextContent('ใบ้คำ · รอบ 1/3');
    expect(screen.getByTestId('your-word').props.children).toBe('เมสซี่');
    expect(screen.getByText('อย่าพูดคำนี้ตรงๆ · ถ้าคุณเป็นแกะดำ ให้ฟังคนอื่นแล้วเดาให้เนียน')).toBeTruthy();
    expect(screen.getByTestId('turn-order')).toBeTruthy();
    expect(screen.getByText('2. guest101').props.accessibilityState).toMatchObject({ selected: true });
    expect(screen.getByText('1. สมชาย').props.accessibilityState).toMatchObject({ selected: false });
    const seconds = Number(screen.getByTestId('countdown-timer-seconds').props.children);
    expect(seconds).toBeGreaterThanOrEqual(29);
    expect(seconds).toBeLessThanOrEqual(30);
    // แถบเป็นของแถวใต้แถบบน (เต็มความกว้าง ตามร่าง UX-31) ส่วนกล่องตัวเลขอยู่ในแถบบน — ไม่ได้ซ้อนอยู่ในกล่องตัวเลข
    expect(screen.getByTestId('countdown-timer-bar', { includeHiddenElements: true })).toBeTruthy();
  });

  it('lists clues as the server sent them (censored values stay censored), "(ข้ามตา)" for skips, and waits for the speaker', async () => {
    await mount(clueUi, [
      started({ isYourTurn: false, currentTurnId: 'P3', currentTurnNickname: 'มานี' }),
      ['clueSubmitted', clueTurnPayload({ clues: [{ id: 'P2', nickname: 'guest101', clue: '***', skipped: false }, { id: 'ME', nickname: 'สมชาย', clue: '', skipped: true }], currentTurnId: 'P3', currentTurnNickname: 'มานี' })],
    ]);
    expect(screen.getByText('***')).toBeTruthy();
    expect(screen.getByText('(ข้ามตา)')).toBeTruthy();
    expect(screen.getByTestId('waiting-clue').props.children.join('')).toBe('รอ มานี พูดคำใบ้…');
    expect(screen.queryByTestId('clue-input')).toBeNull();
    expect(screen.queryByTestId('skip-turn')).toBeNull();
  });

  it('report buttons: one per clue of another player; none for yourself or a skipped turn; report sends only the pid', async () => {
    const h = await mount(clueUi, [
      started({ isYourTurn: false, currentTurnId: 'P3', currentTurnNickname: 'มานี' }),
      ['clueSubmitted', clueTurnPayload({ clues: [{ id: 'ME', nickname: 'สมชาย', clue: 'a', skipped: false }, { id: 'P2', nickname: 'guest101', clue: 'b', skipped: false }, { id: 'P3', nickname: 'มานี', clue: '', skipped: true }], currentTurnId: 'P3' })],
    ]);
    expect(screen.queryByTestId('report-ME')).toBeNull();
    expect(screen.queryByTestId('report-P3')).toBeNull();
    await fireEvent.press(screen.getByTestId('report-P2'));
    await fireEvent.press(screen.getByTestId('report-dialog-confirm'));
    expect(h.fake.sent('reportPlayer')).toEqual([{ reportedId: 'P2' }]);
    await fire(h, 'playerReported', { message: 'ส่งรายงานแล้ว (จากเซิร์ฟเวอร์)' });
    expect(screen.getByTestId('notice-text').props.children).toBe('ส่งรายงานแล้ว (จากเซิร์ฟเวอร์)');
  });

  it('your turn: send is disabled for blank text, trims, sends submitClue, and clears the field; the field is capped at 60', async () => {
    const h = await mount(clueUi, [started()]);
    expect(screen.getByText('ถึงตาคุณแล้ว! พิมพ์คำใบ้ของคุณ')).toBeTruthy();
    expect(screen.getByTestId('clue-input').props.maxLength).toBe(60);
    expect(StyleSheet.flatten(screen.getByTestId('clue-input').props.style)).toMatchObject({ position: 'relative' }); // เว็บ: ไม่งั้นแผ่นพื้นหลังทับตัวหนังสือที่พิมพ์
    expect(screen.getByTestId('clue-send').props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.changeText(screen.getByTestId('clue-input'), '   ');
    expect(screen.getByTestId('clue-send').props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.changeText(screen.getByTestId('clue-input'), '  ยิงไกล ');
    await fireEvent.press(screen.getByTestId('clue-send'));
    expect(h.fake.sent('submitClue')).toEqual(['ยิงไกล']);
    expect(screen.getByTestId('clue-input').props.value).toBe('');
  });

  it('submitting from the keyboard also sends; skip turn sends skipTurn; the input disappears once the turn passes and comes back empty next time', async () => {
    const h = await mount(clueUi, [started()]);
    await fireEvent.changeText(screen.getByTestId('clue-input'), 'ซ้าย');
    await fireEvent(screen.getByTestId('clue-input'), 'submitEditing');
    expect(h.fake.sent('submitClue')).toEqual(['ซ้าย']);
    await fireEvent.changeText(screen.getByTestId('clue-input'), 'พิมพ์ค้างไว้');
    await fire(h, 'clueSubmitted', clueTurnPayload());
    expect(screen.queryByTestId('clue-input')).toBeNull();
    await fire(h, 'clueSubmitted', clueTurnPayload({ currentTurnId: 'ME', currentTurnNickname: 'สมชาย' }));
    expect(screen.getByTestId('clue-input').props.value).toBe('');
    await fireEvent.press(screen.getByTestId('skip-turn'));
    expect(h.fake.count('skipTurn')).toBe(1);
  });

  it('a rejoin into the clue phase shows the turn order the server sends (an older server sends none)', async () => {
    const h = await mount(clueUi, []);
    const clue = { ...roomPayload(ROOM), status: 'clue', category: 'นักเตะ', yourWord: 'เมสซี่', ...clueTurnPayload(), isYourTurn: false, turnTimeoutMs: 30000 };
    await fire(h, 'rejoined', clue);
    expect(screen.getByTestId('your-word')).toBeTruthy();
    expect(screen.queryByTestId('turn-order')).toBeNull();
    await fire(h, 'rejoined', { ...clue, turnOrder: ['มานี', 'สมชาย'] });
    expect(screen.getByTestId('turn-order')).toHaveTextContent(/1\. มานี.*2\. สมชาย/);
  });

  it('has a leave arrow with a confirm (B-816): cancel stays, confirm sends leaveRoom', async () => {
    const h = await mount(clueUi, [started()]);
    await fireEvent.press(screen.getByTestId('leave-room'));
    expect(screen.getByText('ออกจากห้องนี้?')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('leave-dialog-cancel'));
    expect(h.fake.count('leaveRoom')).toBe(0);
    await fireEvent.press(screen.getByTestId('leave-room'));
    await fireEvent.press(screen.getByTestId('leave-dialog-confirm'));
    expect(h.fake.count('leaveRoom')).toBe(1);
  });
});

describe('<VotingScreen> (T-2101 · B-805 · B-806)', () => {
  const votingUi: Ui = (h) => <VotingScreen services={h.services} />;
  const complete = ['cluePhaseComplete', { clues: votingClues, players: [PLAYERS.me, PLAYERS.a, PLAYERS.b] }] as [string, unknown];

  it('lists everyone except you with one line of clues each (skips excluded) and the vote count', async () => {
    await mount(votingUi, [gameStartedFor(), complete]);
    expect(screen.queryByTestId('vote-ME')).toBeNull();
    expect(screen.getByText('*** · ไมอามี')).toBeTruthy();
    expect(screen.getAllByText('—')).toHaveLength(1); // มานี ข้ามตา = ไม่มีคำใบ้
    expect(screen.getByTestId('votes-in')).toHaveTextContent('โหวตแล้ว 0 จาก 3 คน');
  });

  it('voting for a player sends the pid, locks every button, highlights the pick and waits', async () => {
    const h = await mount(votingUi, [gameStartedFor(), complete]);
    await fireEvent.press(screen.getByTestId('vote-P2'));
    expect(h.fake.sent('submitVote')).toEqual(['P2']);
    expect(screen.getByTestId('vote-P2').props.accessibilityState).toMatchObject({ selected: true, disabled: true });
    expect(screen.getByTestId('vote-P3').props.accessibilityState).toMatchObject({ selected: false, disabled: true });
    expect(screen.getByTestId('vote-skip').props.accessibilityState).toMatchObject({ disabled: true });
    expect(screen.getByText('ส่งโหวตแล้ว รอเพื่อนคนอื่น...')).toBeTruthy();
    // ไม่ส่งซ้ำเมื่อกดอีก
    await fireEvent.press(screen.getByTestId('vote-P3'));
    expect(h.fake.count('submitVote')).toBe(1);
    await fire(h, 'voteProgress', { votesIn: 2, totalPlayers: 3 });
    expect(screen.getByTestId('votes-in')).toHaveTextContent('โหวตแล้ว 2 จาก 3 คน');
  });

  it('skipping the vote sends "skip" and relabels the button', async () => {
    const h = await mount(votingUi, [gameStartedFor(), complete]);
    expect(screen.getByText('ข้ามโหวตรอบนี้')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('vote-skip'));
    expect(h.fake.sent('submitVote')).toEqual(['skip']);
    expect(screen.getByText('ข้ามโหวตแล้ว')).toBeTruthy();
  });

  it('while disconnected the vote is not sent and not marked as cast (the player can retry)', async () => {
    const h = await mount(votingUi, [gameStartedFor(), complete]);
    await act(async () => void h.fake.drop());
    await fireEvent.press(screen.getByTestId('vote-P2'));
    expect(h.fake.count('submitVote')).toBe(0);
    expect(screen.getByTestId('vote-P2').props.accessibilityState).toMatchObject({ disabled: false });
    expect(screen.getByTestId('notice-text').props.children).toContain('ยังไม่ได้เชื่อมต่อ');
  });

  it('a rejoin after you already voted shows everything locked', async () => {
    const h = await mount(votingUi, []);
    await fire(h, 'rejoined', { ...roomPayload(ROOM), status: 'voting', clues: votingClues, hasVoted: true, votesIn: 1, totalPlayers: 3 });
    expect(screen.getByTestId('vote-P2').props.accessibilityState).toMatchObject({ disabled: true });
    expect(screen.getByText('ส่งโหวตแล้ว รอเพื่อนคนอื่น...')).toBeTruthy();
  });

  it('has the leave arrow', async () => {
    await mount(votingUi, [gameStartedFor(), complete]);
    expect(screen.getByTestId('leave-room')).toBeTruthy();
  });
});

function gameStartedFor() {
  return ['gameStarted', gameStartedPayload()] as [string, unknown];
}

describe('<ResultScreen> (T-2101 · B-807 · B-808 · B-817)', () => {
  const resultUi: Ui = (h) => <ResultScreen services={h.services} />;
  const result = (over: Record<string, unknown> = {}) => ['roundResult', roundResultPayload(over)] as [string, unknown];

  it('villagers win: title, who was voted out, the blacksheep, both words, in-room scores with this round’s points and your row marked', async () => {
    await mount(resultUi, [gameStartedFor(), result()]);
    expect(screen.getByTestId('outcome-title').props.children).toBe('ชาวบ้านชนะ!');
    expect(screen.getByText('จับแกะดำได้สำเร็จ')).toBeTruthy();
    expect(screen.getByTestId('eliminated').props.children.join('')).toBe('ผู้เล่นที่ถูกโหวตออก: guest101');
    expect(screen.getByTestId('blacksheep-name').props.children).toBe('guest101');
    expect(screen.getByTestId('majority-word').props.children).toBe('เมสซี่');
    expect(screen.getByTestId('blacksheep-word').props.children).toBe('โรนัลโด้');
    expect(screen.getByTestId('rank-row-0').props.accessibilityLabel).toBe('อันดับ 1 สมชาย 3 +1 (คุณ)');
    expect(screen.getByTestId('rank-row-1').props.accessibilityLabel).toBe('อันดับ 2 มานี 1');
  });

  it('shows confetti once for a villagers win (not again on ready progress) and never for a blacksheep win', async () => {
    const timing = jest.spyOn(Animated, 'timing');
    const h = await mount(resultUi, [gameStartedFor(), result()]);
    expect(screen.getAllByTestId('confetti', { includeHiddenElements: true })).toHaveLength(1);
    const started = timing.mock.calls.length;
    await fire(h, 'readyProgress', { readyCount: 1, totalPlayers: 3 });
    expect(screen.getAllByTestId('confetti', { includeHiddenElements: true })).toHaveLength(1);
    expect(timing.mock.calls.length).toBe(started);
    timing.mockRestore();

    const h2 = await mount(resultUi, [gameStartedFor(), result({ outcome: 'blacksheep_win_survived', eliminatedNickname: 'มานี' })]);
    expect(h2).toBeTruthy();
    expect(screen.getAllByTestId('outcome-title').at(-1)?.props.children).toBe('แกะดำชนะ!');
  });

  it('ready flow: button sends readyForNextRound once and turns into "รอผู้เล่นคนอื่น..."; the count and timer follow the server', async () => {
    const h = await mount(resultUi, [gameStartedFor(), result()]);
    expect(screen.getByTestId('ready-count').props.children.join('')).toBe('พร้อมแล้ว 0/3 คน');
    expect(screen.getByTestId('ready-timer', { includeHiddenElements: true })).toBeTruthy();
    const seconds = Number(screen.getByTestId('ready-timer-seconds').props.children);
    expect(seconds).toBeGreaterThanOrEqual(29);
    await fireEvent.press(screen.getByTestId('ready-button'));
    expect(h.fake.count('readyForNextRound')).toBe(1);
    expect(screen.getByText('รอผู้เล่นคนอื่น...')).toBeTruthy();
    expect(screen.getByTestId('ready-button').props.accessibilityState).toMatchObject({ disabled: true });
    await fire(h, 'readyProgress', { readyCount: 3, totalPlayers: 3 });
    expect(screen.getByTestId('ready-count').props.children.join('')).toBe('พร้อมแล้ว 3/3 คน');
    expect(screen.queryByTestId('ready-timer', { includeHiddenElements: true })).toBeNull(); // ครบแล้ว = ซ่อนตัวจับเวลา
  });

  it('host can end the game back to the lobby only after a confirm; a non-host has no such button', async () => {
    const h = await mount(resultUi, [gameStartedFor(), result()]);
    await fireEvent.press(screen.getByTestId('end-game'));
    await fireEvent.press(screen.getByTestId('end-game-dialog-cancel'));
    expect(h.fake.count('playAgain')).toBe(0);
    await fireEvent.press(screen.getByTestId('end-game'));
    await fireEvent.press(screen.getByTestId('end-game-dialog-confirm'));
    expect(h.fake.count('playAgain')).toBe(1);
  });

  it('a non-host has no end-game button', async () => {
    await mount(resultUi, [gameStartedFor(), result()], { host: false });
    expect(screen.queryByTestId('end-game')).toBeNull();
  });

  it('has no coin text and no season leaderboard link (B-817 · §3.17)', async () => {
    await mount(resultUi, [gameStartedFor(), result()]);
    expect(screen.queryByText(/เหรียญ/)).toBeNull();
    expect(screen.queryByText(/ตารางคะแนน/)).toBeNull();
  });

  it('a rejoin into the reveal still counts down from the server-given ready time', async () => {
    const h = await mount(resultUi, []);
    const { readyTimeoutMs: _t, ...bare } = roundResultPayload();
    await fire(h, 'rejoined', { ...roomPayload(ROOM), status: 'reveal', result: bare, readyCount: 1, totalPlayers: 3, readyTimeoutMs: 30000, alreadyReady: true });
    const seconds = Number(screen.getByTestId('ready-timer-seconds').props.children);
    expect(seconds).toBeGreaterThanOrEqual(29);
    expect(screen.getByTestId('ready-button').props.accessibilityState).toMatchObject({ disabled: true });
  });

  it('has the leave arrow', async () => {
    await mount(resultUi, [gameStartedFor(), result()]);
    expect(screen.getByTestId('leave-room')).toBeTruthy();
  });
});

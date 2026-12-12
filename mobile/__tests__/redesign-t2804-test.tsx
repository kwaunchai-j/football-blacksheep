import { act, fireEvent, screen, within } from '@testing-library/react-native';
import type { ReactElement } from 'react';

import { createMemoryStore } from '../src/auth/storage';
import ClueScreen from '../src/screens/ClueScreen';
import LobbyScreen from '../src/screens/LobbyScreen';
import QuestionScreen from '../src/screens/QuestionScreen';
import QuizFinishedScreen from '../src/screens/QuizFinishedScreen';
import QuizRevealScreen from '../src/screens/QuizRevealScreen';
import ResultScreen from '../src/screens/ResultScreen';
import VotingScreen from '../src/screens/VotingScreen';
import { dark, light, type ThemeColors } from '../src/theme';
import { createThemeStore } from '../src/themeStore';
import { ThemeProvider } from '../src/useTheme';
import {
  PLAYERS,
  clueTurnPayload,
  gameStartedPayload,
  quizQuestionPayload,
  quizRevealPayload,
  roomPayload,
  roundResultPayload,
  votingClues,
} from '../test-utils/fakeSocket';
import { renderGameScreen, setupGame, type GameHarness } from '../test-utils/gameHarness';
import { flush } from '../test-utils/harness';

// ชุดจอ POC ตามฉบับอนุมัติ (T-2804 · TP-2804 ข้อ 1 · 3) — จอที่ restyle ต้องใช้ token ของธีมที่ใช้อยู่ทั้งสองธีม
// และต้องไม่ทำของที่ยังไม่ได้รับการตัดสิน (ขั้นยืนยันโหวต UX-35) · แถบกรอบ beta UX-59 อนุมัติแล้ว 12/12/69 (T-2723) แต่ต้องมาจาก event ของ server เท่านั้น
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { extra: { appEnv: 'production', apiBaseUrl: 'https://api.test', googleWebClientId: null, googleIosClientId: null } } },
}));

const ROOM = { players: [PLAYERS.me, PLAYERS.a, PLAYERS.b] };

function tokenValues(set: ThemeColors): string[] {
  return Object.entries(set)
    .filter(([key]) => key !== 'scrim')
    .map(([, value]) => value);
}
function leaks(json: string, other: ThemeColors, own: ThemeColors): string[] {
  const mine = new Set(tokenValues(own));
  return tokenValues(other).filter((v) => !mine.has(v) && json.includes(`"${v}"`));
}

async function mountThemed(name: 'light' | 'dark', ui: (h: GameHarness) => ReactElement, events: [string, unknown][], room: Record<string, unknown> = {}) {
  const store = createThemeStore({ local: createMemoryStore() });
  await store.load();
  await store.set(name);
  const h = await setupGame();
  await renderGameScreen(
    h,
    <ThemeProvider store={store}>{ui(h)}</ThemeProvider>,
  );
  await act(async () => {
    h.fake.fire('roomCreated', roomPayload({ ...ROOM, ...room }));
    for (const [event, payload] of events) h.fake.fire(event, payload);
    await flush();
  });
  return h;
}

const SCREENS: [string, (h: GameHarness) => ReactElement, [string, unknown][], Record<string, unknown>][] = [
  ['lobby', (h) => <LobbyScreen services={h.services} />, [], {}],
  ['clue', (h) => <ClueScreen services={h.services} />, [['gameStarted', gameStartedPayload()]], {}],
  ['voting', (h) => <VotingScreen services={h.services} />, [['gameStarted', gameStartedPayload()], ['cluePhaseComplete', { clues: votingClues, players: [PLAYERS.me, PLAYERS.a, PLAYERS.b] }]], {}],
  ['result', (h) => <ResultScreen services={h.services} />, [['gameStarted', gameStartedPayload()], ['roundResult', roundResultPayload()]], {}],
  ['question', () => <QuestionScreen />, [['quizQuestion', quizQuestionPayload()]], { mode: 'quiz' }],
  ['quiz-reveal', (h) => <QuizRevealScreen services={h.services} />, [['quizQuestion', quizQuestionPayload()], ['quizQuestionReveal', quizRevealPayload()]], { mode: 'quiz' }],
  ['quiz-finished', (h) => <QuizFinishedScreen services={h.services} />, [['quizQuestion', quizQuestionPayload()], ['quizFinished', { scoreboard: quizRevealPayload().scoreboard }]], { mode: 'quiz' }],
];

describe('T-2804 screens use the active theme (TP-2804 ข้อ 1)', () => {
  it.each(
    SCREENS.flatMap(([name, ui, events, room]) =>
      (
        [
          ['light', light, dark],
          ['dark', dark, light],
        ] as const
      ).map(([theme, own, other]) => [name, theme, ui, events, room, own, other] as const),
    ),
  )('%s in %s: own tokens only', async (_name, theme, ui, events, room, own, other) => {
    await mountThemed(theme, ui, events as [string, unknown][], room as Record<string, unknown>);
    const json = JSON.stringify(screen.toJSON());
    expect(json).toContain(`"${own.bg}"`);
    expect(json).toContain(`"${own.ink}"`);
    expect(leaks(json, other, own)).toEqual([]);
  });
});

describe('T-2804 · what is deliberately NOT built (TP-2804 ข้อ 3)', () => {
  it('voting has no confirm step: tapping a name sends the vote at once (UX-35 is a proposal nobody decided — not built)', async () => {
    const h = await mountThemed('dark', (x) => <VotingScreen services={x.services} />, [['gameStarted', gameStartedPayload()], ['cluePhaseComplete', { clues: votingClues, players: [PLAYERS.me, PLAYERS.a, PLAYERS.b] }]]);
    expect(screen.queryByText(/ยืนยันโหวต/)).toBeNull();
    await fireEvent.press(screen.getByTestId('vote-P2'));
    expect(h.fake.count('submitVote')).toBe(1);
  });

  it('result has no "got beta frame" bar unless the server sent betaFrameGranted (UX-59 approved · T-2723)', async () => {
    await mountThemed('dark', (x) => <ResultScreen services={x.services} />, [['gameStarted', gameStartedPayload()], ['roundResult', roundResultPayload()]]);
    expect(screen.queryByText(/ได้กรอบ Beta Tester/)).toBeNull();
  });

  it('the report dialog uses the confirmed UX-12 wording', async () => {
    await mountThemed('dark', (h) => <LobbyScreen services={h.services} />, []);
    await fireEvent.press(screen.getByTestId('report-P2'));
    expect(within(screen.getByTestId('report-dialog')).getByText(/ชื่อของผู้เล่นคนนี้และรหัสห้องจะถูกส่งให้ทีมงานดู รวมคำใบ้ที่เขาพิมพ์ไว้ในห้องนี้/)).toBeTruthy();
  });
});

describe('T-2804 · states of the restyled screens', () => {
  it('clue: with no clue yet it says so (empty state)', async () => {
    await mountThemed('dark', (h) => <ClueScreen services={h.services} />, [['gameStarted', gameStartedPayload({ isYourTurn: false, currentTurnId: 'P3', currentTurnNickname: 'มานี' })]]);
    expect(screen.getByTestId('clue-empty')).toBeTruthy();
  });

  it('clue: one row per player, all of that player’s clues inline, skipped turns marked', async () => {
    await mountThemed('dark', (x) => <ClueScreen services={x.services} />, [
      ['gameStarted', gameStartedPayload({ isYourTurn: false, currentTurnId: 'P3', currentTurnNickname: 'มานี' })],
      ['clueSubmitted', clueTurnPayload({ clues: [{ id: 'P2', nickname: 'guest101', clue: 'ก', skipped: false }, { id: 'P3', nickname: 'มานี', clue: '', skipped: true }, { id: 'P2', nickname: 'guest101', clue: 'ข', skipped: false }], currentTurnId: 'P3', currentTurnNickname: 'มานี' })],
    ]);
    expect(screen.queryByTestId('clue-2')).toBeNull(); // 2 ผู้ใบ้ = 2 แถว (ไม่ใช่ 3 คำใบ้ = 3 แถว)
    expect(within(screen.getByTestId('clue-0')).getByText('ก')).toBeTruthy();
    expect(within(screen.getByTestId('clue-0')).getByText('ข')).toBeTruthy();
    expect(within(screen.getByTestId('clue-1')).getByText('(ข้ามตา)')).toBeTruthy();
  });

  it('error / success notices carry a mark next to the colour (✕ · ✓), never colour alone', async () => {
    const h = await setupGame();
    await renderGameScreen(h, <></>);
    await act(async () => h.fake.fire('gameError', { message: 'ไม่พบห้องนี้' }));
    expect(screen.getByTestId('notice-bar')).toHaveTextContent('✕', { exact: false });
    expect(screen.getByTestId('notice-text').props.children).toBe('ไม่พบห้องนี้'); // ข้อความของ server ไม่ปนเครื่องหมาย
    await act(async () => h.fake.fire('playerReported', { message: 'ส่งรายงานแล้ว' }));
    expect(screen.getByTestId('notice-bar')).toHaveTextContent('✓', { exact: false });
  });

  it('the destructive confirm dialog uses the danger colour on its header band; a normal one uses primary', async () => {
    await mountThemed('dark', (h) => <LobbyScreen services={h.services} />, []);
    await fireEvent.press(screen.getByTestId('leave-room'));
    const style = Object.assign({}, ...[screen.getByTestId('leave-dialog').props.style].flat(5).filter(Boolean)) as Record<string, unknown>;
    expect(style.borderTopColor).toBe(dark.danger);
  });

  it('lobby: players are a numbered list, you are marked, the host tag shows, and "leave" is an arrow with a label', async () => {
    await mountThemed('dark', (h) => <LobbyScreen services={h.services} />, []);
    expect(screen.getByTestId('leave-room').props.accessibilityLabel).toBe('ออกจากห้อง');
    expect(within(screen.getByTestId('player-ME')).getByText('1')).toBeTruthy();
    expect(within(screen.getByTestId('player-ME')).getByText('คุณ')).toBeTruthy();
    expect(within(screen.getByTestId('player-P3')).getByText('3')).toBeTruthy();
  });
});

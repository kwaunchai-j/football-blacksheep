import { act, fireEvent, screen, within } from '@testing-library/react-native';
import { BackHandler, Share } from 'react-native';

import LobbyScreen from '../src/screens/LobbyScreen';
import { PLAYERS, roomPayload } from '../test-utils/fakeSocket';
import { renderGameScreen, setupGame, type GameHarness } from '../test-utils/gameHarness';
import { FULL_CONFIG, flush } from '../test-utils/harness';

async function lobby(opts: Parameters<typeof setupGame>[0] = {}, room: Record<string, unknown> = {}) {
  const h = await setupGame(opts);
  await renderGameScreen(h, <LobbyScreen services={h.services} />);
  await act(async () => {
    h.fake.fire('roomCreated', roomPayload(room));
    await flush();
  });
  return h;
}
const fire = (h: GameHarness, event: string, payload?: unknown) => act(async () => void h.fake.fire(event, payload));

// T-2101 (B-701…B-706) · T-2104 · PN-12 · MA-14 · RM-17
describe('<LobbyScreen> (T-2101)', () => {
  it('shows the room code, mode, clue rounds and who is in the room — names exactly as the server sent them', async () => {
    await lobby({}, { players: [PLAYERS.me, PLAYERS.a, PLAYERS.b], clueRoundsRequired: 5 });
    expect(screen.getByTestId('room-code')).toHaveTextContent('AB12C');
    expect(screen.getByTestId('room-code').props.accessibilityLabel).toBe('รหัสห้อง A B 1 2 C');
    expect(screen.getByText('ห้องรอ · แกะดำ')).toBeTruthy();
    expect(screen.getByTestId('lobby-subtitle').props.children).toBe('5 รอบใบ้ · ระดับมาตรฐาน');
    expect(screen.getByText('สมชาย')).toBeTruthy();
    expect(screen.getByText('guest101')).toBeTruthy();
    expect(screen.getByText('มานี')).toBeTruthy();
    expect(screen.getByTestId('player-count')).toHaveTextContent('3 / 12 คน');
    expect(screen.getByTestId('host-badge-ME')).toBeTruthy();
    expect(screen.queryByTestId('host-badge-P2')).toBeNull();
  });

  it('draws avatars with frames: the beta frame shows for a guest too', async () => {
    await lobby({}, { players: [{ ...PLAYERS.me, avatar: { kind: 'letter', ref: null, frameCode: 'beta_tester' } }, { ...PLAYERS.a, avatar: { kind: 'letter', ref: null, frameCode: 'beta_tester' } }] });
    expect(screen.getAllByText('BETA').length).toBeGreaterThanOrEqual(2);
  });

  it('start needs 3–12 players and the host: disabled with hint below 3, enabled at 3, sends startRound', async () => {
    const h = await lobby();
    expect(screen.getByTestId('start-round').props.accessibilityState).toMatchObject({ disabled: true });
    expect(screen.getByTestId('start-hint').props.children).toBe('ต้องมีผู้เล่นอย่างน้อย 3 คนถึงจะเริ่มได้');
    await fire(h, 'playerListUpdate', { players: [PLAYERS.me, PLAYERS.a] });
    expect(screen.getByTestId('start-round').props.accessibilityState).toMatchObject({ disabled: true });
    await fire(h, 'playerListUpdate', { players: [PLAYERS.me, PLAYERS.a, PLAYERS.b] });
    expect(screen.getByTestId('start-round').props.accessibilityState).toMatchObject({ disabled: false });
    await fireEvent.press(screen.getByTestId('start-round'));
    expect(h.fake.count('startRound')).toBe(1);
  });

  // ผู้ใช้ตัดสิน 2026-12-27: ห้องที่สร้างจากเว็บรับได้ 30 คน — จอเชื่อค่า maxPlayers จาก server ไม่ใช่เดาจากแพลตฟอร์ม
  const crowd = (n: number) => Array.from({ length: n }, (_, i) => (i === 0 ? PLAYERS.me : { ...PLAYERS.a, id: `X${i}`, nickname: `guest${i}`, isHost: false }));

  it('a web room (maxPlayers: 30) shows "n / 30", says it is a web room, and can start with more than 12 — also in the app', async () => {
    const h = await lobby({}, { maxPlayers: 30, players: crowd(20) });
    expect(screen.getByTestId('player-count')).toHaveTextContent('20 / 30 คน');
    expect(screen.getByTestId('lobby-subtitle')).toHaveTextContent(/ห้องจากเว็บ/);
    expect(screen.getByText('guest19')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('start-round'));
    expect(h.fake.count('startRound')).toBe(1);
    await fire(h, 'playerListUpdate', { players: crowd(31) });
    expect(screen.getByTestId('start-round').props.accessibilityState).toMatchObject({ disabled: true });
  });

  it('a capped room (maxPlayers: 12, or a server that does not send it) keeps the 12 limit', async () => {
    const h = await lobby({}, { maxPlayers: 12, players: crowd(12) });
    expect(screen.getByTestId('player-count')).toHaveTextContent('12 / 12 คน');
    expect(screen.getByTestId('start-round').props.accessibilityState).toMatchObject({ disabled: false });
    await fire(h, 'playerListUpdate', { players: crowd(13) });
    expect(screen.getByTestId('start-round').props.accessibilityState).toMatchObject({ disabled: true });
  });

  it('a non-host sees "รอหัวห้องเริ่มเกม..." and no start button', async () => {
    await lobby({}, { isHost: false, players: [PLAYERS.a, { ...PLAYERS.me, isHost: false }] });
    expect(screen.getByTestId('waiting-host').props.children).toBe('รอหัวห้องเริ่มเกม...');
    expect(screen.queryByTestId('start-round')).toBeNull();
  });

  it('a disconnected player is dimmed with a "lost connection" label', async () => {
    await lobby({}, { players: [PLAYERS.me, { ...PLAYERS.a, connected: false }] });
    expect(screen.getByText('หลุดการเชื่อมต่อ')).toBeTruthy();
  });

  it('shares the room code through the system share sheet', async () => {
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction', activityType: undefined });
    await lobby();
    await fireEvent.press(screen.getByTestId('share-code'));
    expect(share).toHaveBeenCalledWith({ message: expect.stringContaining('AB12C') });
    share.mockRestore();
  });

  it('leaving asks first; cancel keeps you in, confirm sends leaveRoom', async () => {
    const h = await lobby();
    expect(screen.queryByTestId('leave-dialog')).toBeNull();
    await fireEvent.press(screen.getByTestId('leave-room'));
    expect(screen.getByTestId('leave-dialog')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('leave-dialog-cancel'));
    expect(h.fake.count('leaveRoom')).toBe(0);
    await fireEvent.press(screen.getByTestId('leave-room'));
    await fireEvent.press(screen.getByTestId('leave-dialog-confirm'));
    expect(h.fake.count('leaveRoom')).toBe(1);
  });

  it('the Android back button asks to leave instead of exiting', async () => {
    const handlers: (() => boolean)[] = []; // expo-router/react-navigation ก็ลงทะเบียนด้วย — จำลองลำดับแบบ Android (ตัวหลังสุดก่อน จนมีตัวที่ตอบ true)
    const add = jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_e, cb) => {
      handlers.push(cb as () => boolean);
      return { remove: jest.fn() };
    });
    const h = await lobby();
    let handled: boolean | undefined;
    await act(async () => {
      handled = [...handlers].reverse().some((fn) => fn());
    });
    expect(handled).toBe(true);
    expect(screen.getByTestId('leave-dialog')).toBeTruthy();
    expect(h.fake.count('leaveRoom')).toBe(0);
    add.mockRestore();
  });

  describe('report button (T-2104 · MD-5 · MD-11 · R-13)', () => {
    it('is next to every OTHER player and not next to yourself', async () => {
      await lobby({}, { players: [PLAYERS.me, PLAYERS.a, PLAYERS.b] });
      expect(screen.queryByTestId('report-ME')).toBeNull();
      expect(screen.getByTestId('report-P2')).toBeTruthy();
      expect(screen.getByTestId('report-P3')).toBeTruthy();
    });

    it('asks first; the dialog does not promise a punishment; confirm sends reportedId = the pid only', async () => {
      const h = await lobby({ kind: 'guest' }, { players: [PLAYERS.me, PLAYERS.a] });
      await fireEvent.press(screen.getByTestId('report-P2'));
      const dialog = screen.getByTestId('report-dialog');
      expect(within(dialog).getByText('รายงาน guest101?')).toBeTruthy();
      expect(within(dialog).getByText(/ไม่มีผลอัตโนมัติ/)).toBeTruthy();
      expect(within(dialog).getByText(/ชื่อของผู้เล่นคนนี้และรหัสห้องจะถูกส่งให้ทีมงานดู รวมคำใบ้ที่เขาพิมพ์ไว้ในห้องนี้ \(ถ้ามี\)/)).toBeTruthy();
      expect(JSON.stringify(screen.toJSON())).not.toMatch(/ลงโทษ|แบน|ระงับบัญชี/);
      expect(JSON.stringify(screen.toJSON())).not.toMatch(/ครั้งต่อห้อง|3 ครั้ง/); // ตัวเลขเพดานเป็นของ server (UQ-27)
      expect(h.fake.count('reportPlayer')).toBe(0);
      await fireEvent.press(screen.getByTestId('report-dialog-confirm'));
      expect(h.fake.sent('reportPlayer')).toEqual([{ reportedId: 'P2' }]);
      expect(screen.queryByTestId('report-dialog')).toBeNull();
    });

    it('cancel sends nothing', async () => {
      const h = await lobby({}, { players: [PLAYERS.me, PLAYERS.a] });
      await fireEvent.press(screen.getByTestId('report-P2'));
      await fireEvent.press(screen.getByTestId('report-dialog-cancel'));
      expect(h.fake.count('reportPlayer')).toBe(0);
    });

    it('shows the server confirmation and the server error text (cap per room) as sent', async () => {
      const h = await lobby({}, { players: [PLAYERS.me, PLAYERS.a] });
      await fire(h, 'playerReported', { reportedName: 'guest101', remaining: 2, message: 'ส่งรายงานให้ทีมงานตรวจแล้ว ขอบคุณที่ช่วยดูแลชุมชน' });
      expect(screen.getByTestId('notice-text').props.children).toBe('ส่งรายงานให้ทีมงานตรวจแล้ว ขอบคุณที่ช่วยดูแลชุมชน');
      await fire(h, 'gameError', { message: 'รายงานได้สูงสุด 3 ครั้งต่อห้อง' });
      expect(screen.getByTestId('notice-text').props.children).toBe('รายงานได้สูงสุด 3 ครั้งต่อห้อง');
    });
  });

  it('beta: no coin text anywhere, no coin note', async () => {
    await lobby();
    expect(JSON.stringify(screen.toJSON())).not.toMatch(/เหรียญ/);
    expect(screen.queryByTestId('lobby-coin-note')).toBeNull();
  });
});

describe('<LobbyScreen> — feature hiding', () => {
  it('economy on + a hard room: the coin note appears', async () => {
    await lobby({ config: FULL_CONFIG }, { difficulty: 'hard' });
    expect(await screen.findByTestId('lobby-coin-note')).toBeTruthy();
  });

  it('economy on but a standard room: no coin note', async () => {
    await lobby({ config: FULL_CONFIG });
    expect(screen.queryByTestId('lobby-coin-note')).toBeNull();
  });
});

import { act, fireEvent, screen } from '@testing-library/react-native';

import WhoamiScreen from '../src/screens/WhoamiScreen';
import { PLAYERS, roomPayload, whoamiPayload } from '../test-utils/fakeSocket';
import { renderGameScreen, setupGame, type GameHarness } from '../test-utils/gameHarness';
import { flush } from '../test-utils/harness';

const ROOM = { players: [PLAYERS.me, PLAYERS.a, PLAYERS.b], mode: 'whoami' };

function fakeDevice() {
  let onChange: (active: boolean) => void = () => {};
  const unwatch = jest.fn();
  return {
    keepAwake: jest.fn(async () => {}),
    watchActive: jest.fn((fn: (active: boolean) => void) => {
      onChange = fn;
      return unwatch;
    }),
    unwatch,
    setActive: (active: boolean) => onChange(active),
  };
}

async function mount({ host = true, payload = whoamiPayload() }: { host?: boolean; payload?: Record<string, unknown> } = {}) {
  const h = await setupGame();
  const device = fakeDevice();
  const view = await renderGameScreen(h, <WhoamiScreen services={h.services} device={device} />);
  await act(async () => {
    h.fake.fire('roomCreated', roomPayload({ ...ROOM, isHost: host }));
    h.fake.fire('whoamiRoundStarted', payload);
    await flush();
  });
  return { ...h, device, view };
}
const fire = (h: GameHarness, event: string, payload?: unknown) => act(async () => void h.fake.fire(event, payload));

describe('<WhoamiScreen> — เล่นในวง คนละเครื่อง', () => {
  it("shows every friend's name and only a question mark for your own", async () => {
    await mount();
    expect(screen.getByTestId('other-P2')).toHaveTextContent('guest101', { exact: false });
    expect(screen.getByTestId('name-P2').props.children).toBe('เมสซี่');
    expect(screen.getByTestId('name-P3').props.children).toBe('โรนัลโด้');
    expect(screen.getByTestId('my-name').props.children).toBe('?');
    expect(screen.getByTestId('my-name').props.accessibilityLabel).toBe('ยังไม่เปิดดู');
  });

  it('has nothing to type and no countdown: the game is spoken', async () => {
    await mount();
    expect(screen.queryByTestId('countdown-timer-seconds')).toBeNull();
    expect(JSON.stringify(screen.toJSON())).not.toMatch(/TextInput/);
  });

  it('looking at your own name asks first; cancel sends nothing; after that the button is gone', async () => {
    const h = await mount();
    await fireEvent.press(screen.getByTestId('reveal-mine'));
    await fireEvent.press(screen.getByTestId('whoami-dialog-cancel'));
    expect(h.fake.count('whoamiRevealMine')).toBe(0);
    await fireEvent.press(screen.getByTestId('reveal-mine'));
    await fireEvent.press(screen.getByTestId('whoami-dialog-confirm'));
    expect(h.fake.count('whoamiRevealMine')).toBe(1);
    await fire(h, 'whoamiUpdate', whoamiPayload({ mine: 'ซีดาน' }));
    expect(screen.getByTestId('my-name').props.children).toBe('ซีดาน');
    expect(screen.queryByTestId('reveal-mine')).toBeNull();
  });

  it('marks a friend who has looked at their own name', async () => {
    const h = await mount();
    expect(screen.queryByText(/เปิดดูแล้ว/)).toBeNull();
    const { others } = whoamiPayload();
    await fire(h, 'whoamiUpdate', whoamiPayload({ others: [{ ...others[0], revealed: true }, others[1]] }));
    expect(screen.getByTestId('other-P2')).toHaveTextContent('เปิดดูแล้ว', { exact: false });
    expect(screen.getByTestId('other-P3')).not.toHaveTextContent('เปิดดูแล้ว', { exact: false });
  });

  it('only the host can start the next round or end the game', async () => {
    const h = await mount({ host: false });
    expect(screen.queryByTestId('next-round')).toBeNull();
    expect(screen.queryByTestId('end-game')).toBeNull();
    expect(screen.getByTestId('waiting-host')).toBeTruthy();
    // หัวห้องหลุดนาน server ย้ายหัวห้องมาที่เรา → ปุ่มต้องขึ้น ไม่งั้นวงค้าง
    await fire(h, 'playerListUpdate', { players: [{ ...PLAYERS.me, isHost: true }, { ...PLAYERS.a, isHost: false }, { ...PLAYERS.b, isHost: false }] });
    expect(screen.getByTestId('next-round')).toBeTruthy();
  });

  it('a blocked player: the nickname is covered, tap to show; the footballer name stays (needed to play)', async () => {
    const h = await mount();
    await fire(h, 'blockedPlayers', { pids: ['P2'], nicknames: ['guest101'] });
    expect(screen.queryByText(/guest101/)).toBeNull();
    expect(screen.queryAllByLabelText(/guest101/)).toHaveLength(0);
    expect(screen.getByTestId('name-P2').props.children).toBe('เมสซี่');
    await fireEvent.press(screen.getByTestId('reveal-P2'));
    expect(screen.getByTestId('other-P2')).toHaveTextContent('guest101', { exact: false });
  });

  it('keeps the screen on while playing, asks again after coming back, and lets go on leaving', async () => {
    const { device, view } = await mount();
    expect(device.keepAwake.mock.calls).toEqual([[true]]);
    device.setActive(false);
    expect(device.keepAwake).toHaveBeenCalledTimes(1);
    device.setActive(true);
    expect(device.keepAwake.mock.calls).toEqual([[true], [true]]);
    await act(async () => void view.unmount());
    expect(device.unwatch).toHaveBeenCalled();
    expect(device.keepAwake).toHaveBeenLastCalledWith(false);
  });

});

import { act, fireEvent, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import HomeScreen from '../src/screens/HomeScreen';
import { renderGameScreen, setupGame } from '../test-utils/gameHarness';
import { FULL_CONFIG, flush, makeUser } from '../test-utils/harness';

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { extra: { appEnv: 'development', apiBaseUrl: 'http://192.168.1.50:3000', googleWebClientId: null, googleIosClientId: null } } },
}));

const extra = { profile: () => <Text>profile-route</Text>, headsup: () => <Text>headsup-route</Text>, leaderboard: () => <Text>leaderboard-route</Text> };

async function open(opts?: Parameters<typeof setupGame>[0]) {
  const h = await setupGame(opts);
  await renderGameScreen(h, <HomeScreen services={h.services} />, extra);
  return h;
}

// T-2101 · T-2107 · MA-14 · RC-1 · PN-12 · RM-8
describe('<HomeScreen> (T-2101 · T-2107)', () => {
  it('shows only publicName (MA-14) and no coin / price / ad / shop / Hard text anywhere (beta)', async () => {
    await open();
    expect(screen.getByTestId('home-user').props.children).toBe('สมชาย');
    expect(JSON.stringify(screen.toJSON())).not.toMatch(/เหรียญ|ซื้อ|ราคา|โฆษณา|ร้านค้า|Hard|ยาก|coin/i);
    expect(screen.queryByTestId('entry-headsup')).toBeNull();
    expect(screen.queryByTestId('entry-leaderboard')).toBeNull();
  });

  it('create room: the three modes are a radio group (blacksheep selected); no text implies a cost (RC-1)', async () => {
    await open();
    expect(screen.getByTestId('mode-blacksheep').props.accessibilityState).toMatchObject({ selected: true });
    expect(screen.getByTestId('mode-quiz')).toBeTruthy();
    expect(screen.getByTestId('mode-whoami')).toBeTruthy();
    expect(screen.getByLabelText('สร้างห้อง')).toBeTruthy();
    expect(screen.queryByText(/ฟรี|เสีย/)).toBeNull();
  });

  it('create room sends the chosen mode and clue rounds — never a nickname', async () => {
    const h = await open();
    await fireEvent.press(screen.getByTestId('rounds-5'));
    await fireEvent.press(screen.getByTestId('create-room'));
    await act(async () => void (await flush()));
    expect(h.fake.sent('createRoom')).toEqual([{ pid: 'ME', mode: 'blacksheep', clueRounds: 5, difficulty: 'standard' }]);

    await act(async () => h.fake.fire('gameError', { message: 'x' }));
    await fireEvent.press(screen.getByTestId('mode-quiz'));
    expect(screen.queryByTestId('rounds-5')).toBeNull(); // รอบใบ้เป็นของแกะดำเท่านั้น
    await fireEvent.press(screen.getByTestId('create-room'));
    await act(async () => void (await flush()));
    expect(h.fake.sent('createRoom')[1]).toMatchObject({ mode: 'quiz', clueRounds: undefined });
  });

  it('the create button shows busy and everything is locked while the server has not answered', async () => {
    await open();
    await fireEvent.press(screen.getByTestId('create-room'));
    await act(async () => void (await flush()));
    expect(screen.getByTestId('create-room').props.accessibilityState).toMatchObject({ busy: true, disabled: true });
    expect(screen.getByTestId('join-queue').props.accessibilityState).toMatchObject({ disabled: true });
  });

  it('join by code: field opens on demand, code is upper-cased/trimmed, the button needs exactly 5 characters', async () => {
    const h = await open();
    expect(screen.queryByTestId('join-code-input')).toBeNull();
    await fireEvent.press(screen.getByTestId('toggle-join'));
    const input = screen.getByTestId('join-code-input');
    expect(screen.getByTestId('join-room').props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.changeText(input, 'ab1');
    expect(screen.getByTestId('join-room').props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.changeText(input, ' ab1 2c ');
    expect(screen.getByTestId('join-room').props.accessibilityState).toMatchObject({ disabled: false });
    await fireEvent.press(screen.getByTestId('join-room'));
    await act(async () => void (await flush()));
    expect(h.fake.sent('joinRoom')).toEqual([{ code: 'AB12C', pid: 'ME' }]);
  });

  it.each(['guest', 'member'] as const)('free queue entry for a %s: sends joinQueue (standard), with no price', async (kind) => {
    const h = await open({ kind });
    expect(screen.getByLabelText('สุ่มหาผู้เล่น')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('join-queue'));
    await act(async () => void (await flush()));
    expect(h.fake.sent('joinQueue')).toEqual([{ pid: 'ME', queue: 'standard' }]);
  });

  it('guest: same actions, shows guest<number> from the server and the guest beta frame in the header avatar', async () => {
    await open({ kind: 'guest' });
    expect(screen.getByTestId('home-user').props.children).toBe('guest101');
    expect(screen.getAllByText('BETA').length).toBeGreaterThan(0);
    expect(screen.getByTestId('create-room')).toBeTruthy();
  });

  it('says so while the socket is not connected', async () => {
    await open({ connected: false });
    expect(screen.getByTestId('home-offline')).toBeTruthy();
  });

  it('full release mode: Heads Up and leaderboard entries appear (read from features), still no Hard option or coin UI', async () => {
    await open({ config: FULL_CONFIG, user: makeUser({ coins: 99 }) });
    expect(await screen.findByTestId('entry-headsup')).toBeTruthy();
    expect(screen.getByTestId('entry-leaderboard')).toBeTruthy();
    expect(JSON.stringify(screen.toJSON())).not.toMatch(/Hard|ยาก|99/);
  });

  it('the profile link goes to the profile route', async () => {
    await open();
    await fireEvent.press(screen.getByTestId('home-profile-link'));
    expect(await screen.findByText('profile-route')).toBeTruthy();
  });

  it('shows the build profile + API_BASE_URL (dev builds)', async () => {
    await open();
    expect(screen.getByTestId('api-base-url').props.children.join('')).toContain('http://192.168.1.50:3000');
  });
});

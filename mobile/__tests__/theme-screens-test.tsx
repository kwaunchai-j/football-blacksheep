import { act, fireEvent, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { createMemoryStore, THEME_PREFERENCE_KEY } from '../src/auth/storage';
import PlayerAvatar from '../src/components/PlayerAvatar';
import { dark, light, type ThemeColors } from '../src/theme';
import { createThemeStore } from '../src/themeStore';
import { ThemeProvider } from '../src/useTheme';
import HomeScreen from '../src/screens/HomeScreen';
import ProfileScreen from '../src/screens/ProfileScreen';
import { renderGameScreen, setupGame } from '../test-utils/gameHarness';
import { BETA_CONFIG, flush, makeServices, makeUser, renderWithSafeArea } from '../test-utils/harness';

// จอจริงใน "สองธีม" (T-2802 · TP-2802 ข้อ 3 · 5 · 6) — จอที่ย้ายมาอ่านสีผ่าน useTheme() ต้องใช้ token ของธีมที่ใช้อยู่เท่านั้น
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { extra: { appEnv: 'production', apiBaseUrl: 'https://api.test', googleWebClientId: null, googleIosClientId: null } } },
}));
let mockDevice: 'light' | 'dark' = 'dark';
jest.mock('react-native/Libraries/Utilities/useColorScheme', () => ({ __esModule: true, default: () => mockDevice }));

async function themeStore(preference?: 'light' | 'dark') {
  const local = createMemoryStore();
  const store = createThemeStore({ local });
  await store.load();
  if (preference) await store.set(preference);
  return { store, local };
}

// token ที่ใช้เป็นสีของตัวหนังสือ/พื้น (ไม่รวม scrim ที่เหมือนกันทั้งสองธีม · onPrimary ของ light = bg ของ light จึงตัดออกเมื่อเทียบกับธีมตรงข้าม)
function tokenValues(set: ThemeColors): string[] {
  return Object.entries(set)
    .filter(([key]) => key !== 'scrim')
    .map(([, value]) => value);
}
function leaks(json: string, other: ThemeColors, own: ThemeColors): string[] {
  const mine = new Set(tokenValues(own));
  return tokenValues(other).filter((v) => !mine.has(v) && json.includes(`"${v}"`));
}

describe('migrated screens use the active theme (TP-2802 ข้อ 3)', () => {
  it.each([
    ['light', light, dark],
    ['dark', dark, light],
  ] as const)('<HomeScreen> in %s: uses its own tokens and none of the other theme', async (name, own, other) => {
    const { store } = await themeStore(name);
    const h = await setupGame();
    await renderGameScreen(
      h,
      <ThemeProvider store={store}>
        <HomeScreen services={h.services} />
      </ThemeProvider>,
      { profile: () => <Text>p</Text> },
    );
    const json = JSON.stringify(screen.toJSON());
    expect(json).toContain(`"${own.bg}"`); // พื้นจอ
    expect(json).toContain(`"${own.surface}"`); // การ์ดโหมด
    expect(json).toContain(`"${own.ink}"`);
    expect(leaks(json, other, own)).toEqual([]);
  });

  it('<ProfileScreen> carries the theme picker and switching it re-colours the screen at once (member and guest)', async () => {
    for (const kind of ['member', 'guest'] as const) {
      const user = makeUser({ kind });
      const h = makeServices(
        {
          'GET /api/app/config': { body: BETA_CONFIG },
          'GET /api/auth/me': { body: { user } },
          'GET /api/frames': { body: { frames: [] } },
          'GET /api/profile/options': { body: { presets: [], frames: [], user } },
        },
        { token: { kind, value: 'T' } },
      );
      h.services.startSync();
      await h.services.session.load();
      await flush();
      const { store, local } = await themeStore('dark');
      const view = await renderWithSafeArea(
        <ThemeProvider store={store}>
          <ProfileScreen services={h.services} />
        </ThemeProvider>,
      );
      await flush();
      expect(screen.getByTestId('theme-picker')).toBeTruthy();
      expect(leaks(JSON.stringify(screen.toJSON()), light, dark)).toEqual([]);

      await fireEvent.press(screen.getByTestId('theme-light'));
      await flush();
      const json = JSON.stringify(screen.toJSON());
      expect(json).toContain(`"${light.bg}"`);
      expect(leaks(json, dark, light)).toEqual([]);
      expect(local.dump()[THEME_PREFERENCE_KEY]).toBe('light');
      // ไม่มีคำขอไป server เพราะเปลี่ยนธีม (ไม่ส่งค่าธีม)
      expect(h.server.calls.filter((c) => c.method !== 'GET')).toEqual([]);
      view.unmount();
    }
  });

  it('frame colours are identical in both themes (beta frame badge) — TP-2802 ข้อ 5', async () => {
    const badgeStyle = async (name: 'light' | 'dark') => {
      const { store } = await themeStore(name);
      const view = await renderWithSafeArea(
        <ThemeProvider store={store}>
          <PlayerAvatar name="guest101" avatar={{ kind: 'letter', ref: null, frameCode: 'beta_tester' }} size={96} />
        </ThemeProvider>,
      );
      const style = Object.assign({}, ...[screen.getByTestId('profile-frame-badge').props.style].flat(5).filter(Boolean)) as Record<string, unknown>;
      const textStyle = Object.assign({}, ...[screen.getByText('BETA').props.style].flat(5).filter(Boolean)) as Record<string, unknown>;
      view.unmount();
      return { background: style.backgroundColor, border: style.borderColor, text: textStyle.color };
    };
    const inDark = await badgeStyle('dark');
    const inLight = await badgeStyle('light');
    expect(inLight).toEqual(inDark);
    expect(inDark.background).toBeTruthy();
  });

  it('the device theme drives the screens when the preference is system', async () => {
    mockDevice = 'light';
    const local = createMemoryStore();
    const store = createThemeStore({ local });
    await store.load();
    const h = await setupGame();
    await renderGameScreen(
      h,
      <ThemeProvider store={store}>
        <HomeScreen services={h.services} />
      </ThemeProvider>,
      { profile: () => <Text>p</Text> },
    );
    expect(JSON.stringify(screen.toJSON())).toContain(`"${light.bg}"`);
    await act(async () => void store.set('dark'));
    expect(JSON.stringify(screen.toJSON())).toContain(`"${dark.bg}"`);
    mockDevice = 'dark';
  });
});

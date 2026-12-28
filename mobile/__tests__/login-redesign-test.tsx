import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import type { LoginActions } from '../src/auth/loginActions';
import { createMemoryStore } from '../src/auth/storage';
import LoginScreen from '../src/screens/LoginScreen';
import { GOOGLE_BUTTON, dark, light } from '../src/theme';
import { createThemeStore } from '../src/themeStore';
import { ThemeProvider } from '../src/useTheme';
import { flush, renderWithSafeArea } from '../test-utils/harness';

// Login ในหน้าตาใหม่ (T-2803 · TP-2803 ข้อ 2 · UX-25 · UX-30) — ปุ่ม Google/Apple ตามข้อกำหนดแบรนด์ · ทรงตรง · ทั้งสองธีม
const mockApple = jest.fn();
jest.mock('expo-apple-authentication', () => {
  const { Pressable: P, Text: T } = jest.requireActual('react-native');
  return {
    AppleAuthenticationButton: (props: { onPress: () => void; buttonStyle: number; cornerRadius: number; style: unknown }) => {
      mockApple(props);
      return (
        <P testID="apple-button" onPress={props.onPress}>
          <T>apple</T>
        </P>
      );
    },
    AppleAuthenticationButtonStyle: { WHITE: 0, WHITE_OUTLINE: 1, BLACK: 2 },
    AppleAuthenticationButtonType: { SIGN_IN: 0 },
  };
});

let mockDevice: 'light' | 'dark' = 'dark';
jest.mock('react-native/Libraries/Utilities/useColorScheme', () => ({ __esModule: true, default: () => mockDevice }));

function actions(over: Partial<LoginActions> = {}): LoginActions {
  return { guest: jest.fn(async () => ({}) as never), google: jest.fn(async () => ({}) as never), apple: jest.fn(async () => ({}) as never), ...over };
}

async function open(theme: 'dark' | 'light', props: Partial<React.ComponentProps<typeof LoginScreen>> = {}) {
  const store = createThemeStore({ local: createMemoryStore() });
  await store.load();
  await store.set(theme);
  const a = actions();
  await renderWithSafeArea(
    <ThemeProvider store={store}>
      <LoginScreen apiBaseUrl="http://test" actions={a} googleConfigured apple={null} {...props} />
    </ThemeProvider>,
  );
  return a;
}

const flat = (node: { props: { style?: unknown } }) => StyleSheet.flatten(node.props.style as never) as Record<string, unknown>;
const hasSkew = (style: unknown) => JSON.stringify(StyleSheet.flatten(style as never) ?? {}).includes('skewX');

describe.each([
  ['dark', dark, GOOGLE_BUTTON.dark],
  ['light', light, GOOGLE_BUTTON.light],
] as const)('<LoginScreen> in the %s theme (T-2803)', (name, colors, brand) => {
  it('Google button follows the Google brand sheet: theme fill, 1px stroke, text colour, straight corners, 56 high', async () => {
    await open(name);
    const google = flat(screen.getByTestId('login-google'));
    expect(google).toMatchObject({ backgroundColor: brand.fill, borderColor: brand.stroke, borderWidth: 1, minHeight: 56 });
    expect(hasSkew(google)).toBe(false); // ทรงตรง (UX-30)
    const label = screen.getByText('เข้าสู่ระบบด้วย Google');
    expect(flat(label).color).toBe(brand.text);
  });

  it('Google "G" is the four-colour logo (4 paths in the 4 brand colours) on a white plate in both themes', async () => {
    await open(name);
    const text = JSON.stringify(screen.toJSON());
    expect(text.match(/"type":"RNSVGPath"/g)?.length).toBeGreaterThanOrEqual(4 + 5); // G 4 เส้น + โลโก้ C 5 แท่ง
    for (const hex of Object.values(GOOGLE_BUTTON.logo)) expect(text).toContain(String(parseInt('FF' + hex.slice(1), 16))); // สีที่ react-native-svg แปลงเป็นตัวเลข ARGB
    expect(text).toContain('"backgroundColor":"' + GOOGLE_BUTTON.logoBackground + '"'); // แผ่นพื้นขาวหลังโลโก้
  });

  it('guest button is the primary straight button: theme primary fill, onPrimary label, 56 high — same weight as Google', async () => {
    await open(name);
    expect(flat(screen.getByTestId('login-guest')).minHeight).toBe(56);
    expect(flat(screen.getByText('เล่นแบบ guest')).color).toBe(colors.onPrimary);
    expect(JSON.stringify(screen.toJSON())).toContain('"backgroundColor":"' + colors.primary + '","borderColor":"' + colors.primary + '"');
    const plateStyle = JSON.stringify(screen.toJSON()).match(/"backgroundColor":"[^"]+","borderColor":"[^"]+"[^}]*/g)?.join('|') ?? '';
    expect(plateStyle).not.toContain('skewX'); // ทรงตรง (UX-30)
  });

  it('shows the logo and the three mode names; never lists the hidden whoami mode', async () => {
    await open(name);
    expect(screen.getByLabelText('FUTDiva')).toBeTruthy();
    for (const m of ['แกะดำ', 'ทายคำถาม', 'ทายนักเตะบนหัว']) expect(screen.getByText(m, { includeHiddenElements: true })).toBeTruthy();
    expect(screen.queryByText(/ใครคือใคร|ฉันคือใคร/, { includeHiddenElements: true })).toBeNull();
  });

  it('Apple button: white on dark, black on light, straight corners of radius 4 (UX-25 · UX-30)', async () => {
    mockApple.mockClear();
    await open(name, { apple: { isAvailable: async () => true } });
    await screen.findByTestId('apple-button');
    const last = mockApple.mock.calls.at(-1)?.[0] as { buttonStyle: number; cornerRadius: number; style: unknown };
    expect(last.buttonStyle).toBe(name === 'dark' ? 0 : 2); // WHITE / BLACK
    expect(last.cornerRadius).toBe(4);
    expect(flat({ props: { style: last.style } })).toMatchObject({ height: 56 });
  });
});

describe('<LoginScreen> states (T-2803)', () => {
  it('error: a red mark + the message sit ABOVE the buttons, and the message text is unchanged', async () => {
    const a = actions({ guest: jest.fn(async () => Promise.reject(new Error('DEVELOPER_ERROR'))) });
    await open('dark', { actions: a });
    await fireEvent.press(screen.getByTestId('login-guest'));
    const err = await screen.findByTestId('login-error');
    expect(err.props.children).toBe('เข้าสู่ระบบไม่สำเร็จ กรุณาลองใหม่');
    expect(err.props.accessibilityRole).toBe('alert');
    expect(screen.getByText('✕', { includeHiddenElements: true })).toBeTruthy(); // ไม่พึ่งสีอย่างเดียว
    const order = (JSON.stringify(screen.toJSON()).match(/login-error|login-guest/g) ?? []) as string[];
    expect(order.indexOf('login-error')).toBeLessThan(order.indexOf('login-guest'));
  });

  it('busy guest: the button shows a spinner with "กำลังเข้า…", the Google button is locked and shows no spinner of its own', async () => {
    let finish: () => void = () => undefined;
    const a = actions({ guest: jest.fn(() => new Promise<never>((resolve) => (finish = () => resolve({} as never)))) });
    await open('dark', { actions: a });
    await fireEvent.press(screen.getByTestId('login-guest'));
    expect(screen.getByText('กำลังเข้า…')).toBeTruthy();
    expect(screen.getByTestId('login-guest').props.accessibilityState).toMatchObject({ busy: true, disabled: true });
    expect(screen.getByTestId('login-google').props.accessibilityState).toMatchObject({ busy: false, disabled: true });
    await act(async () => {
      finish();
      await flush();
    });
  });

  it('busy Google: the Google button says "กำลังเข้า…" with a spinner and guest is locked', async () => {
    let finish: () => void = () => undefined;
    const a = actions({ google: jest.fn(() => new Promise<never>((resolve) => (finish = () => resolve({} as never)))) });
    await open('light', { actions: a });
    await fireEvent.press(screen.getByTestId('login-google'));
    expect(screen.getByText('กำลังเข้า…')).toBeTruthy();
    expect(screen.getByTestId('login-google').props.accessibilityState).toMatchObject({ busy: true });
    expect(screen.getByTestId('login-guest').props.accessibilityState).toMatchObject({ disabled: true });
    await act(async () => {
      finish();
      await flush();
    });
    await waitFor(() => expect(screen.queryByText('กำลังเข้า…')).toBeNull());
  });

  it('Google not configured: the button is dimmed and locked, the reason is written under it, guest keeps working', async () => {
    await open('dark', { googleConfigured: false });
    expect(screen.getByTestId('login-google').props.accessibilityState).toMatchObject({ disabled: true });
    expect(flat(screen.getByTestId('login-google')).opacity).toBe(0.5);
    expect(screen.getByText('ยังไม่ได้ตั้งค่า Google Sign-In ในแอปรุ่นนี้')).toBeTruthy();
    expect(screen.getByTestId('login-guest').props.accessibilityState).toMatchObject({ disabled: false });
  });

  it('keeps every original hint (guest explanation, Apple/Android note)', async () => {
    await open('dark', { apple: { isAvailable: async () => true } });
    await screen.findByTestId('apple-button');
    expect(screen.getByText(/บัญชี guest ผูกกับเครื่องนี้ · ลบแอปแล้วจะได้ guest ใหม่/)).toBeTruthy();
    expect(screen.getByTestId('login-apple-note').props.children).toMatch(/Android ไม่ได้/);
  });
});

import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { createMemoryStore, THEME_PREFERENCE_KEY } from '../src/auth/storage';
import Button from '../src/components/Button';
import ThemePicker from '../src/components/ThemePicker';
import { dark, light } from '../src/theme';
import { createThemeStore } from '../src/themeStore';
import { ThemeProvider, useTheme } from '../src/useTheme';

// สลับธีมจริงผ่าน ThemeProvider + useTheme() (T-2802 · MA-17 · TP-2802 ข้อ 5 · 6)
let mockDevice: 'light' | 'dark' | null | undefined = 'dark';
jest.mock('react-native/Libraries/Utilities/useColorScheme', () => ({ __esModule: true, default: () => mockDevice }));

function Probe() {
  const t = useTheme();
  return (
    <>
      <Text testID="probe-name">{t.name}</Text>
      <Text testID="probe-pref">{t.preference}</Text>
      <Text testID="probe-bg" style={{ color: t.colors.bg }}>
        x
      </Text>
    </>
  );
}

async function mount(initial?: string) {
  const local = createMemoryStore();
  if (initial !== undefined) await local.setItem(THEME_PREFERENCE_KEY, initial);
  const store = createThemeStore({ local });
  await store.load();
  // tick: ให้ทดสอบ "เครื่องเปลี่ยนโหมดระหว่างเปิดแอป" ได้ — useColorScheme ที่ mock อ่านตัวแปร mockDevice ตอน render
  const App = ({ tick }: { tick: number }) => (
    <ThemeProvider store={store}>
      <Probe />
      <ThemePicker key={tick} />
    </ThemeProvider>
  );
  const view = await render(<App tick={0} />);
  const deviceChanged = () => act(async () => view.rerender(<App tick={Date.now()} />));
  return { store, local, view, deviceChanged };
}

const name = () => screen.getByTestId('probe-name').props.children as string;

describe('theme switching', () => {
  beforeEach(() => {
    mockDevice = 'dark';
  });

  it("default is 'system': follows a dark device", async () => {
    await mount();
    expect(screen.getByTestId('probe-pref').props.children).toBe('system');
    expect(name()).toBe('dark');
    expect(screen.getByTestId('probe-bg').props.style.color).toBe(dark.bg);
  });

  it("'system' follows a light device, and follows a change of the device while the app is open", async () => {
    mockDevice = 'light';
    const { deviceChanged } = await mount();
    expect(name()).toBe('light');
    mockDevice = 'dark'; // เครื่องสลับเป็นโหมดมืดระหว่างเปิดแอป
    await deviceChanged();
    expect(name()).toBe('dark');
  });

  it("an explicit 'light' / 'dark' wins over the device and applies immediately (no restart)", async () => {
    mockDevice = 'dark';
    await mount();
    await fireEvent.press(screen.getByTestId('theme-light'));
    expect(name()).toBe('light');
    expect(screen.getByTestId('probe-bg').props.style.color).toBe(light.bg);
    mockDevice = 'light';
    await fireEvent.press(screen.getByTestId('theme-dark'));
    expect(name()).toBe('dark');
    await fireEvent.press(screen.getByTestId('theme-system'));
    expect(name()).toBe('light'); // กลับไปตามเครื่อง
  });

  it('the picker offers system / light / dark, marks the active one without relying on colour alone, and persists the choice', async () => {
    const { local } = await mount();
    expect(screen.getByTestId('theme-system').props.accessibilityState).toMatchObject({ selected: true, checked: true });
    expect(screen.getByTestId('theme-light').props.accessibilityState).toMatchObject({ selected: false });
    await fireEvent.press(screen.getByTestId('theme-dark'));
    expect(screen.getByTestId('theme-dark').props.accessibilityState).toMatchObject({ selected: true });
    expect(screen.getByText('✓ มืด')).toBeTruthy(); // เครื่องหมาย ✓ ไม่ใช่สีอย่างเดียว
    expect(screen.getByText('ตามเครื่อง')).toBeTruthy();
    expect(screen.getByText('สว่าง')).toBeTruthy();
    expect(local.dump()[THEME_PREFERENCE_KEY]).toBe('dark');
  });

  it('a saved choice survives a restart (new store + provider)', async () => {
    mockDevice = 'dark';
    await mount('light');
    expect(name()).toBe('light');
  });

  it("a corrupt saved value means 'system'", async () => {
    mockDevice = 'light';
    await mount('not-a-theme');
    expect(screen.getByTestId('probe-pref').props.children).toBe('system');
    expect(name()).toBe('light');
  });

  it('components read their colours from the active theme (button label)', async () => {
    const store = createThemeStore({ local: createMemoryStore() });
    await store.load();
    await store.set('light');
    await render(
      <ThemeProvider store={store}>
        <Button testID="b" label="ตกลง" onPress={() => undefined} />
              </ThemeProvider>,
    );
    const label = screen.getByText('ตกลง');
    const flat = (style: unknown): Record<string, unknown> => Object.assign({}, ...[style].flat(5).filter(Boolean));
    expect(flat(label.props.style).color).toBe(light.onPrimary);
    await act(async () => void store.set('dark'));
    expect(flat(screen.getByText('ตกลง').props.style).color).toBe(dark.onPrimary);
  });

  it('without a provider the dark theme is used (single components render standalone)', async () => {
    await render(<Button label="ปุ่ม" onPress={() => undefined} />);
    const flat = (style: unknown): Record<string, unknown> => Object.assign({}, ...[style].flat(5).filter(Boolean));
    expect(flat(screen.getByText('ปุ่ม').props.style).color).toBe(dark.onPrimary);
  });
});

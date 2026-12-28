import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { ApiError } from '../src/api/client';
import type { LoginActions } from '../src/auth/loginActions';
import LoginScreen from '../src/screens/LoginScreen';
import { flush, renderWithSafeArea } from '../test-utils/harness';

// ปุ่ม Apple ทางการเป็น native view — ในเทสต์แทนด้วย Pressable ธรรมดา
jest.mock('expo-apple-authentication', () => {
  const { Pressable: P, Text: T } = jest.requireActual('react-native');
  return {
    AppleAuthenticationButton: ({ onPress }: { onPress: () => void }) => (
      <P testID="apple-button" onPress={onPress}>
        <T>apple</T>
      </P>
    ),
    AppleAuthenticationButtonStyle: { WHITE: 0 },
    AppleAuthenticationButtonType: { SIGN_IN: 0 },
  };
});

function actions(over: Partial<LoginActions> = {}): LoginActions {
  return { guest: jest.fn(async () => ({}) as never), google: jest.fn(async () => ({}) as never), apple: jest.fn(async () => ({}) as never), ...over };
}

describe('<LoginScreen> (T-2001)', () => {
  it('shows guest and Google; no Apple button and no Apple note when the device has no Apple sign-in (Android)', async () => {
    await renderWithSafeArea(<LoginScreen apiBaseUrl="http://test" actions={actions()} googleConfigured apple={null} />);
    expect(screen.getByTestId('login-guest')).toBeTruthy();
    expect(screen.getByTestId('login-google')).toBeTruthy();
    expect(screen.queryByTestId('apple-button')).toBeNull();
    expect(screen.queryByTestId('login-apple-note')).toBeNull();
  });

  it('shows the Apple button with the "Android can not use Apple members" note on iOS (MA-8)', async () => {
    await renderWithSafeArea(<LoginScreen apiBaseUrl="http://test" actions={actions()} googleConfigured apple={{ isAvailable: async () => true }} />);
    expect(await screen.findByTestId('apple-button')).toBeTruthy();
    expect(screen.getByTestId('login-apple-note').props.children).toMatch(/Android ไม่ได้/);
  });

  it('hides Apple when the OS says it is not available', async () => {
    await renderWithSafeArea(<LoginScreen apiBaseUrl="http://test" actions={actions()} googleConfigured apple={{ isAvailable: async () => false }} />);
    await flush();
    expect(screen.queryByTestId('apple-button')).toBeNull();
  });

  it('disables the Google button and says why while the client ID is not configured', async () => {
    const a = actions();
    await renderWithSafeArea(<LoginScreen apiBaseUrl="http://test" actions={a} googleConfigured={false} apple={null} />);
    expect(screen.getByTestId('login-google-unconfigured')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('login-google'));
    expect(a.google).not.toHaveBeenCalled();
  });

  it('each button runs its own action', async () => {
    const a = actions();
    await renderWithSafeArea(<LoginScreen apiBaseUrl="http://test" actions={a} googleConfigured apple={{ isAvailable: async () => true }} />);
    await fireEvent.press(screen.getByTestId('login-guest'));
    await waitFor(() => expect(a.guest).toHaveBeenCalledTimes(1));
    await fireEvent.press(screen.getByTestId('login-google'));
    await waitFor(() => expect(a.google).toHaveBeenCalledTimes(1));
    await fireEvent.press(await screen.findByTestId('apple-button'));
    await waitFor(() => expect(a.apple).toHaveBeenCalledTimes(1));
  });

  it('blocks a second tap while a login is running', async () => {
    let finish: () => void = () => undefined;
    const a = actions({ guest: jest.fn(() => new Promise<never>((resolve) => (finish = () => resolve({} as never)))) });
    await renderWithSafeArea(<LoginScreen apiBaseUrl="http://test" actions={a} googleConfigured apple={null} />);
    await fireEvent.press(screen.getByTestId('login-guest'));
    await fireEvent.press(screen.getByTestId('login-guest'));
    await fireEvent.press(screen.getByTestId('login-google'));
    expect(a.guest).toHaveBeenCalledTimes(1);
    expect(a.google).not.toHaveBeenCalled();
    finish();
    await flush();
  });

  it('shows the server message on failure and the screen stays usable', async () => {
    const a = actions({ guest: jest.fn(async () => Promise.reject(new ApiError(429, 'ลองใหม่ภายหลัง'))) });
    await renderWithSafeArea(<LoginScreen apiBaseUrl="http://test" actions={a} googleConfigured apple={null} />);
    await fireEvent.press(screen.getByTestId('login-guest'));
    expect((await screen.findByTestId('login-error')).props.children).toBe('ลองใหม่ภายหลัง');
    await fireEvent.press(screen.getByTestId('login-guest'));
    await waitFor(() => expect(a.guest).toHaveBeenCalledTimes(2));
  });

  it('does not show native error text raw', async () => {
    const a = actions({ google: jest.fn(async () => Promise.reject(new Error('DEVELOPER_ERROR 10'))) });
    await renderWithSafeArea(<LoginScreen apiBaseUrl="http://test" actions={a} googleConfigured apple={null} />);
    await fireEvent.press(screen.getByTestId('login-google'));
    expect((await screen.findByTestId('login-error')).props.children).toBe('เข้าสู่ระบบไม่สำเร็จ กรุณาลองใหม่');
  });

  it('a cancelled login (null) shows no error', async () => {
    const a = actions({ google: jest.fn(async () => null) });
    await renderWithSafeArea(<LoginScreen apiBaseUrl="http://test" actions={a} googleConfigured apple={null} />);
    await fireEvent.press(screen.getByTestId('login-google'));
    await waitFor(() => expect(a.google).toHaveBeenCalled());
    await flush();
    expect(screen.queryByTestId('login-error')).toBeNull();
  });

  it('does not mention coins or a signup bonus (POC has no coins — Q-22)', async () => {
    await renderWithSafeArea(<LoginScreen apiBaseUrl="http://test" actions={actions()} googleConfigured apple={{ isAvailable: async () => true }} />);
    await screen.findByTestId('apple-button');
    const all = JSON.stringify(screen.toJSON());
    expect(all).not.toMatch(/เหรียญ|โบนัส/);
  });
});

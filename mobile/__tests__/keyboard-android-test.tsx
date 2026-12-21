import { screen } from '@testing-library/react-native';
import { Platform, Text } from 'react-native';

import Screen from '../src/components/Screen';
import ScreenFrame from '../src/components/ScreenFrame';
import { renderWithSafeArea } from '../test-utils/harness';

jest.mock('react-native/Libraries/Components/Keyboard/KeyboardAvoidingView', () => {
  const { View } = jest.requireActual('react-native');
  return { __esModule: true, default: ({ behavior, ...rest }: { behavior?: string }) => <View testID={`keyboard-${behavior ?? 'none'}`} {...rest} /> };
});

// พบบนมือถือจำลอง Android 2026-12-19: Android แบบ edge-to-edge ระบบไม่ย่อจอให้เมื่อแป้นพิมพ์ขึ้น → กรอบจอต้องหลบแป้นพิมพ์เองทั้งสองแพลตฟอร์ม
// เทสต์นี้คุมแค่ว่ากรอบจอสั่งให้หลบ — การจัดวางจริงต้องดูบนเครื่อง (deploy.md §12 ข้อ 18)
describe('แป้นพิมพ์ไม่บังช่องกรอก', () => {
  const original = Platform.OS;
  afterEach(() => {
    Platform.OS = original;
  });

  for (const os of ['android', 'ios'] as const) {
    it.each([
      ['Screen', Screen],
      ['ScreenFrame', ScreenFrame],
    ])(`${os}: %s ใช้ KeyboardAvoidingView แบบ padding`, async (_name, Frame) => {
      Platform.OS = os;
      await renderWithSafeArea(
        <Frame>
          <Text>เนื้อหา</Text>
        </Frame>,
      );
      expect(screen.getByText('เนื้อหา')).toBeTruthy();
      expect(screen.getByTestId('keyboard-padding')).toBeTruthy();
    });
  }
});

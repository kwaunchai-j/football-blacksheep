import { act, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';

import Confetti from '../src/components/Confetti';

// #94 · MA-17 — เอฟเฟกต์ฉลองต้องเคารพการตั้งค่า "ลดการเคลื่อนไหว" ของเครื่อง
describe('<Confetti> reduce motion (#94)', () => {
  afterEach(() => jest.restoreAllMocks());

  it('motion allowed: pieces fall (the overlay is there)', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
    await render(<Confetti />);
    await act(async () => void (await Promise.resolve()));
    expect(screen.getByTestId('confetti', { includeHiddenElements: true })).toBeTruthy();
  });

  it('reduce motion on: nothing is drawn or animated', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    await render(<Confetti />);
    await act(async () => {
      for (let i = 0; i < 5; i++) await Promise.resolve();
    });
    expect(screen.queryByTestId('confetti', { includeHiddenElements: true })).toBeNull();
  });
});

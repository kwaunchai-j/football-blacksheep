import { act, fireEvent, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { NOTICE_MS } from '../src/components/NoticeBar';
import { roomPayload } from '../test-utils/fakeSocket';
import { renderGameScreen, setupGame } from '../test-utils/gameHarness';

describe('<NoticeBar>', () => {
  it('shows a server message, dismisses on tap, and disappears by itself', async () => {
    jest.useFakeTimers();
    try {
      const h = await setupGame();
      await renderGameScreen(h, <Text>x</Text>);
      await act(async () => h.fake.fire('gameError', { message: 'ไม่พบห้องนี้' }));
      expect(screen.getByTestId('notice-text').props.children).toBe('ไม่พบห้องนี้');
      expect(screen.getByTestId('notice-bar').props.accessibilityRole).toBe('alert');
      await fireEvent.press(screen.getByTestId('notice-bar'));
      expect(screen.queryByTestId('notice-bar')).toBeNull();

      await act(async () => h.fake.fire('gameError', { message: 'อีกข้อความ' }));
      expect(screen.getByTestId('notice-text')).toBeTruthy();
      await act(async () => void jest.advanceTimersByTime(NOTICE_MS + 1));
      expect(screen.queryByTestId('notice-bar')).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  it('shows "reconnecting" only while the connection is down and the player is in a room', async () => {
    const h = await setupGame();
    await renderGameScreen(h, <Text>x</Text>);
    await act(async () => h.fake.drop());
    expect(screen.queryByTestId('reconnecting-banner')).toBeNull(); // หน้าแรก — ไม่รบกวน
    await act(async () => h.fake.fire('roomCreated', roomPayload()));
    expect(screen.getByTestId('reconnecting-banner')).toBeTruthy();
    await act(async () => h.fake.connect());
    expect(screen.queryByTestId('reconnecting-banner')).toBeNull();
  });
});

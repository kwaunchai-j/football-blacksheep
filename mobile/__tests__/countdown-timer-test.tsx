import { StyleSheet } from 'react-native';
import { act, render, screen } from '@testing-library/react-native';

import CountdownTimer from '../src/components/CountdownTimer';
import { dark } from '../src/theme';

// ตัวจับเวลา กล่องตัวเลข + แถบ (UX-31 · B-801 · B-808 · B-809 · B-812) — ใช้ fake timers ควบคุมเวลา
describe('<CountdownTimer>', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(1_000_000);
  });
  afterEach(() => jest.useRealTimers());

  const flat = (id: string) => StyleSheet.flatten(screen.getByTestId(id, { includeHiddenElements: true }).props.style);

  it('shows the seconds left (rounded up), a full blue (primary) box and a full bar at the start', async () => {
    await render(<CountdownTimer deadline={1_030_000} totalMs={30_000} />);
    expect(screen.getByTestId('countdown-timer-seconds').props.children).toBe(30);
    expect(screen.getByTestId('countdown-timer').props.accessibilityLabel).toBe('เหลือ 30 วินาที');
    expect(flat('countdown-timer-box').backgroundColor).toBe(dark.primary);
    expect(flat('countdown-timer-bar').backgroundColor).toBe(dark.primary);
    expect(flat('countdown-timer-bar').width).toBe('100%');
  });

  it('drains with time and changes colour blue → yellow → red (green is reserved for correct/success — MA-17)', async () => {
    await render(<CountdownTimer deadline={1_030_000} totalMs={30_000} />);
    await act(async () => void jest.advanceTimersByTime(10_000 + 200));
    expect(screen.getByTestId('countdown-timer-seconds').props.children).toBe(20);
    expect(parseFloat(String(flat('countdown-timer-bar').width))).toBeLessThan(100);
    expect(flat('countdown-timer-box').backgroundColor).toBe(dark.primary);
    expect(flat('countdown-timer-bar').backgroundColor).toBe(dark.primary);
    await act(async () => void jest.advanceTimersByTime(8_000)); // เหลือ ~12s = 40%
    expect(flat('countdown-timer-box').backgroundColor).toBe(dark.warn);
    expect(flat('countdown-timer-bar').backgroundColor).toBe(dark.warn);
    await act(async () => void jest.advanceTimersByTime(8_000)); // เหลือ ~4s = 13%
    expect(flat('countdown-timer-box').backgroundColor).toBe(dark.danger);
    expect(flat('countdown-timer-bar').backgroundColor).toBe(dark.danger);
  });

  it('stops at 0 with an empty bar and never goes negative', async () => {
    await render(<CountdownTimer deadline={1_005_000} totalMs={30_000} />);
    await act(async () => void jest.advanceTimersByTime(60_000));
    expect(screen.getByTestId('countdown-timer-seconds').props.children).toBe(0);
    expect(flat('countdown-timer-bar').width).toBe('0%');
  });

  it('a new deadline resets it immediately and the label shows', async () => {
    const { rerender } = await render(<CountdownTimer deadline={1_005_000} totalMs={30_000} label="กดพร้อมภายใน" />);
    await act(async () => void jest.advanceTimersByTime(4_000));
    await rerender(<CountdownTimer deadline={1_034_000} totalMs={30_000} label="กดพร้อมภายใน" />);
    expect(screen.getByTestId('countdown-timer-seconds').props.children).toBe(30);
    expect(screen.getByText('กดพร้อมภายใน')).toBeTruthy();
  });

  it('with no total (unknown) it shows an empty bar instead of crashing', async () => {
    await render(<CountdownTimer deadline={1_005_000} totalMs={0} />);
    expect(flat('countdown-timer-bar').width).toBe('0%');
  });
});

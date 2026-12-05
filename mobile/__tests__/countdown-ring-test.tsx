import { act, render, screen } from '@testing-library/react-native';

import CountdownRing, { RING_TICKS } from '../src/components/CountdownRing';
import { DANGER, HIGHLIGHT, SUCCESS } from '../src/theme';

// วงนับถอยหลัง (B-801 · B-808 · B-809 · B-812) — ใช้ fake timers ควบคุมเวลา
describe('<CountdownRing>', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(1_000_000);
  });
  afterEach(() => jest.useRealTimers());

  const lit = () => screen.queryAllByTestId('ring-tick-lit', { includeHiddenElements: true });

  it('shows the seconds left (rounded up), all ticks lit and green at the start', async () => {
    await render(<CountdownRing deadline={1_030_000} totalMs={30_000} />);
    expect(screen.getByTestId('countdown-ring-seconds').props.children).toBe(30);
    expect(lit()).toHaveLength(RING_TICKS);
    expect(screen.getByTestId('countdown-ring').props.accessibilityLabel).toBe('เหลือ 30 วินาที');
    expect(lit()[0].props.style.backgroundColor).toBe(SUCCESS);
  });

  it('drains with time and changes colour green → yellow → red', async () => {
    await render(<CountdownRing deadline={1_030_000} totalMs={30_000} />);
    await act(async () => void jest.advanceTimersByTime(10_000 + 200));
    expect(screen.getByTestId('countdown-ring-seconds').props.children).toBe(20);
    expect(lit().length).toBeLessThan(RING_TICKS);
    expect(lit()[0].props.style.backgroundColor).toBe(SUCCESS);
    await act(async () => void jest.advanceTimersByTime(8_000)); // เหลือ ~12s = 40%
    expect(lit()[0].props.style.backgroundColor).toBe(HIGHLIGHT);
    await act(async () => void jest.advanceTimersByTime(8_000)); // เหลือ ~4s = 13%
    expect(lit()[0].props.style.backgroundColor).toBe(DANGER);
  });

  it('stops at 0 with no ticks lit and never goes negative', async () => {
    await render(<CountdownRing deadline={1_005_000} totalMs={30_000} />);
    await act(async () => void jest.advanceTimersByTime(60_000));
    expect(screen.getByTestId('countdown-ring-seconds').props.children).toBe(0);
    expect(lit()).toHaveLength(0);
  });

  it('a new deadline resets it immediately and the label shows', async () => {
    const { rerender } = await render(<CountdownRing deadline={1_005_000} totalMs={30_000} label="กดพร้อมภายใน" />);
    await act(async () => void jest.advanceTimersByTime(4_000));
    await rerender(<CountdownRing deadline={1_034_000} totalMs={30_000} label="กดพร้อมภายใน" />);
    expect(screen.getByTestId('countdown-ring-seconds').props.children).toBe(30);
    expect(screen.getByText('กดพร้อมภายใน')).toBeTruthy();
  });

  it('with no total (unknown) it shows nothing lit instead of crashing', async () => {
    await render(<CountdownRing deadline={1_005_000} totalMs={0} />);
    expect(lit()).toHaveLength(0);
  });
});

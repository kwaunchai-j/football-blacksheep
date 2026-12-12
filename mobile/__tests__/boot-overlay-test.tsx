import { act, fireEvent, screen } from '@testing-library/react-native';
import { AccessibilityInfo, Animated } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import BootOverlay, { SLOW_AFTER_MS } from '../src/components/BootOverlay';
import { renderWithSafeArea } from '../test-utils/harness';

// จอโหลดของแอป (T-2803 · TP-2803 ข้อ 1 · UX-24 ฉบับแก้ · MA-17) — สามสถานะ: ปกติ · ช้า · ล้ม+ลองใหม่ · ลดการเคลื่อนไหว
const GENERIC = 'โหลดข้อมูลผู้ใช้ไม่สำเร็จ';
const METRICS = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };

async function setup(error: string | null = null, extra: { slowAfterMs?: number } = {}) {
  const onRetry = jest.fn();
  const onSignOut = jest.fn();
  const view = await renderWithSafeArea(<BootOverlay error={error} onRetry={onRetry} onSignOut={onSignOut} {...extra} />);
  return { onRetry, onSignOut, view };
}

describe('<BootOverlay> (T-2803)', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('normal: says it is loading, shows the logo and an indeterminate bar with no percentage, and no buttons', async () => {
    await setup();
    expect(screen.getByTestId('boot-overlay')).toBeTruthy();
    expect(screen.getByTestId('boot-status').props.children).toBe('กำลังเรียกตัวลงสนาม');
    expect(screen.getByText('กำลังโหลดข้อมูล…')).toBeTruthy();
    expect(screen.getByLabelText('FUTDiva')).toBeTruthy(); // โลโก้เดียวกับ splash
    const bar = screen.getByRole('progressbar');
    expect(bar.props.accessibilityLabel).toBe('กำลังโหลดข้อมูล');
    expect(bar.props.accessibilityValue).toBeUndefined(); // ไม่มีเปอร์เซ็นต์ที่ไม่ได้มาจากข้อมูลจริง
    expect(screen.queryByText(/%/)).toBeNull();
    expect(screen.queryByTestId('boot-retry')).toBeNull();
    expect(screen.queryByTestId('boot-signout')).toBeNull();
  });

  it('slow: after the threshold it says so and offers retry + sign out, while still loading', async () => {
    await setup();
    await act(async () => void jest.advanceTimersByTime(SLOW_AFTER_MS - 1));
    expect(screen.queryByTestId('boot-slow')).toBeNull();
    await act(async () => void jest.advanceTimersByTime(1));
    expect(screen.getByTestId('boot-slow').props.children).toBe('ช้ากว่าปกตินิดนึง');
    expect(screen.getByText('ยังโหลดอยู่ ลองเช็กสัญญาณเน็ตดู')).toBeTruthy();
    expect(screen.getByText('กำลังโหลดข้อมูล…')).toBeTruthy(); // ยังโหลดอยู่ ไม่ใช่ล้ม
    expect(screen.getByRole('progressbar')).toBeTruthy();
    expect(screen.getByTestId('boot-retry')).toBeTruthy();
    expect(screen.getByTestId('boot-signout')).toBeTruthy();
    expect(screen.queryByTestId('boot-error')).toBeNull();
  });

  it('slow: retry and sign out call their handlers', async () => {
    const { onRetry, onSignOut } = await setup(null, { slowAfterMs: 10 });
    await act(async () => void jest.advanceTimersByTime(10));
    await fireEvent.press(screen.getByTestId('boot-retry'));
    expect(onRetry).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByTestId('boot-signout'));
    expect(onSignOut).toHaveBeenCalledTimes(1);
  });

  it('failed: red alert "load failed" with the stop bar, retry is the primary action and sign out is secondary', async () => {
    const { onRetry, onSignOut } = await setup(GENERIC);
    const title = screen.getByTestId('boot-error');
    expect(title.props.children).toBe('โหลดข้อมูลผู้เล่นไม่สำเร็จ');
    expect(title.props.accessibilityRole).toBe('alert');
    expect(screen.getByText('เช็กอินเทอร์เน็ตแล้วลองใหม่')).toBeTruthy();
    expect(screen.getByText('✕ หยุดโหลดแล้ว')).toBeTruthy();
    expect(screen.queryByRole('progressbar')).toBeNull(); // ล้มแล้วไม่มีแถบวิ่ง
    expect(screen.queryByText('กำลังโหลดข้อมูล…')).toBeNull();
    await fireEvent.press(screen.getByTestId('boot-retry'));
    await fireEvent.press(screen.getByTestId('boot-signout'));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(onSignOut).toHaveBeenCalledTimes(1);
  });

  it('failed with a specific server message: that message replaces the generic hint (nothing is lost)', async () => {
    await setup('บัญชีนี้ถูกระงับ');
    expect(screen.getByText('บัญชีนี้ถูกระงับ')).toBeTruthy();
    expect(screen.queryByText('เช็กอินเทอร์เน็ตแล้วลองใหม่')).toBeNull();
  });

  it('failed never turns into "slow" (the slow timer is for the loading state only)', async () => {
    await setup(GENERIC, { slowAfterMs: 10 });
    await act(async () => void jest.advanceTimersByTime(1000));
    expect(screen.queryByTestId('boot-slow')).toBeNull();
    expect(screen.getByTestId('boot-error')).toBeTruthy();
  });

  it('retry from the failed state starts a fresh loading state and the slow timer restarts from zero', async () => {
    const { view } = await setup(GENERIC, { slowAfterMs: 100 });
    await act(async () => void jest.advanceTimersByTime(500));
    await view.rerender(<SafeAreaProvider initialMetrics={METRICS}><BootOverlay error={null} onRetry={jest.fn()} onSignOut={jest.fn()} slowAfterMs={100} /></SafeAreaProvider>);
    expect(screen.getByTestId('boot-status').props.children).toBe('กำลังเรียกตัวลงสนาม');
    await act(async () => void jest.advanceTimersByTime(99));
    expect(screen.queryByTestId('boot-slow')).toBeNull();
    await act(async () => void jest.advanceTimersByTime(1));
    expect(screen.getByTestId('boot-slow')).toBeTruthy();
  });

  // วนอนิเมชัน 2 ตัว (ส่วนโค้ง + แถบ) — ตัวแรกถูกสร้างก่อนรู้ค่าเครื่อง ต้องถูกหยุดเมื่อรู้ว่าเครื่องตั้ง "ลดการเคลื่อนไหว"
  function trackLoops() {
    const stops: jest.Mock[] = [];
    const real = Animated.loop.bind(Animated);
    jest.spyOn(Animated, 'loop').mockImplementation((anim, cfg) => {
      const loop = real(anim, cfg);
      const stop = jest.fn(loop.stop.bind(loop));
      loop.stop = stop;
      stops.push(stop);
      return loop;
    });
    return stops;
  }

  it('motion on: the arc and the bar both loop and keep running', async () => {
    const stops = trackLoops();
    await setup();
    await act(async () => void (await Promise.resolve()));
    expect(stops).toHaveLength(2);
    for (const stop of stops) expect(stop).not.toHaveBeenCalled();
  });

  it('reduced motion: nothing spins or slides (loops stopped), but the screen still says it is loading', async () => {
    (AccessibilityInfo.isReduceMotionEnabled as jest.Mock).mockResolvedValue(true);
    const stops = trackLoops();
    await setup();
    await act(async () => void (await Promise.resolve()));
    expect(stops.length).toBeGreaterThan(0);
    for (const stop of stops) expect(stop).toHaveBeenCalled();
    expect(screen.getByText('กำลังโหลดข้อมูล…')).toBeTruthy();
    expect(screen.getByTestId('boot-status')).toBeTruthy();
    expect(JSON.stringify(screen.toJSON())).toContain('"rotate":"0deg"'); // ส่วนโค้งนิ่งที่ด้านบน
  });
});

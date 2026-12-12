import * as SplashScreen from 'expo-splash-screen';

import { SPLASH_MAX_HOLD_MS, holdSplash, releaseSplash } from '../src/splash';

// splash ที่ค้างจน JS บูตเสร็จ (T-2803 · MA-17) — ห้ามทำให้แอปล้ม ไม่ว่า native module จะตอบอย่างไร
jest.mock('expo-splash-screen', () => ({ preventAutoHideAsync: jest.fn(), hideAsync: jest.fn() }));
const prevent = SplashScreen.preventAutoHideAsync as jest.Mock;
const hide = SplashScreen.hideAsync as jest.Mock;

describe('src/splash.ts (T-2803)', () => {
  beforeEach(() => {
    prevent.mockReset().mockResolvedValue(true);
    hide.mockReset().mockResolvedValue(undefined);
  });

  it('holdSplash asks the native splash to stay; releaseSplash hides it', () => {
    holdSplash();
    expect(prevent).toHaveBeenCalledTimes(1);
    releaseSplash();
    expect(hide).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['rejects', () => Promise.reject(new Error('native says no'))],
    ['throws', () => {
      throw new Error('no native module (Expo Go)');
    }],
    ['returns nothing', () => undefined],
  ])('never throws or leaves an unhandled rejection when the native call %s', async (_name, impl) => {
    prevent.mockImplementation(impl);
    hide.mockImplementation(impl);
    expect(() => holdSplash()).not.toThrow();
    expect(() => releaseSplash()).not.toThrow();
    await Promise.resolve();
  });

  it('has a safety timer of a few seconds (long enough to read the session, short enough not to look frozen)', () => {
    expect(SPLASH_MAX_HOLD_MS).toBeGreaterThanOrEqual(3000);
    expect(SPLASH_MAX_HOLD_MS).toBeLessThanOrEqual(10000);
  });
});

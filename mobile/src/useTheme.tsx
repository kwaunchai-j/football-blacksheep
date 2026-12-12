// ตัวอ่านธีมของทุกจอ/คอมโพเนนต์ (T-2802 · MA-17): `useTheme()` เป็น hook เดียวที่ให้สี — ห้ามใส่ค่าสีตรงในจอ
// `system` ตามการเปลี่ยนของเครื่องขณะเปิดแอป (useColorScheme ของ RN ฟัง Appearance + userInterfaceStyle 'automatic')
// 'light'/'dark' ชนะค่าเครื่อง มีผลทันทีไม่ต้องเปิดแอปใหม่ · ไม่มี ThemeProvider ครอบ (เช่น เทสต์ที่เรนเดอร์คอมโพเนนต์เดี่ยว) = ธีม dark ตามค่าตั้งต้นของแอป
import { createContext, useContext, useEffect, useMemo, useSyncExternalStore, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';
import * as SystemUI from 'expo-system-ui';

import { makeTheme, resolveThemeName, type Theme, type ThemePreference } from './theme';
import type { ThemeStore } from './themeStore';

export type ThemeContextValue = Theme & { preference: ThemePreference; setPreference: (preference: ThemePreference) => void };

const DEFAULT_THEME = makeTheme('dark');
const DEFAULT_VALUE: ThemeContextValue = { ...DEFAULT_THEME, preference: 'system', setPreference: () => undefined };

const ThemeContext = createContext<ThemeContextValue>(DEFAULT_VALUE);

export function ThemeProvider({ store, children }: { store: ThemeStore; children: ReactNode }) {
  const state = useSyncExternalStore(store.subscribe, store.get, store.get);
  const device = useColorScheme();
  const name = resolveThemeName(state.preference, device);

  useEffect(() => {
    void store.load();
  }, [store]);

  const value = useMemo<ThemeContextValue>(
    () => ({ ...makeTheme(name), preference: state.preference, setPreference: (p) => void store.set(p) }),
    [name, state.preference, store],
  );

  // พื้นหลังของ root view ฝั่ง native (เห็นตอนคีย์บอร์ดขึ้น/สลับจอ) ให้ตามธีม — พลาดไม่ใช่เรื่องใหญ่
  const bg = value.colors.bg;
  useEffect(() => {
    try {
      void SystemUI.setBackgroundColorAsync(bg).catch(() => undefined);
    } catch {
      // ไม่มี native module (เช่นในเทสต์) — ข้าม
    }
  }, [bg]);

  // รออ่านค่าที่เก็บไว้ก่อนวาดจอแรก กันธีมกะพริบ (อ่านไม่ได้ก็ resolve เป็น 'system' ไม่ค้าง)
  if (!state.loaded) return null;
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}

/** สร้าง StyleSheet จากธีมปัจจุบัน — factory (ฟังก์ชันระดับโมดูล) ถูกเรียกใหม่เมื่อธีมเปลี่ยนเท่านั้น */
export function useThemedStyles<T>(factory: (theme: Theme) => T): T {
  const { name } = useTheme();
  const theme = useMemo(() => makeTheme(name), [name]);
  return useMemo(() => factory(theme), [factory, theme]);
}

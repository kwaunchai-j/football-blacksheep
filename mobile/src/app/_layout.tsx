import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { entryGate } from '../auth/entryGate';
import { useSession } from '../auth/useSession';
import { useUserState } from '../auth/useUser';
import BootOverlay from '../components/BootOverlay';
import NoticeBar from '../components/NoticeBar';
import WebFrame from '../components/WebFrame';
import GameNavigator from '../game/GameNavigator';
import GameProvider from '../game/GameProvider';
import { headsUpDevice } from '../game/headsupDevice';
import { useFeatures } from '../features/useFeatures';
import { services } from '../servicesInstance';
import { SPLASH_MAX_HOLD_MS, holdSplash, releaseSplash } from '../splash';
import { themeStore } from '../themeInstance';
import { ThemeProvider, useTheme } from '../useTheme';
import { setupWeb } from '../webSetup';

// splash ค้างตั้งแต่ก่อน render แรก — ปล่อยเมื่อธีมและ session ในเครื่องอ่านเสร็จ (AppShell) หรือครบ SPLASH_MAX_HOLD_MS (กันค้าง) · T-2803 · MA-17
holdSplash();
setupWeb(); // ฟอนต์บนเว็บ · native = ไม่ทำอะไร

// เปลือกการนำทางของแอป (T-1203) — Expo Router (file-based) ตามคำแนะนำของ Expo สำหรับแอปใหม่
// https://docs.expo.dev/router/introduction/ · https://docs.expo.dev/router/advanced/protected/
// จอเกมในห้องเดิมสลับตามสถานะที่ server ส่งมา (client/src/App.jsx: SCREENS[screen]) ไม่ใช่ URL — GameProvider เก็บสถานะจาก socket (T-2101) และ GameNavigator พาไปจอที่ตรงกับสถานะนั้น
// ไม่มี header ของ router: จอเดิมมีหัวของตัวเอง (ดู NO_TOPBAR ใน client/src/App.jsx) และปุ่มออกจากห้อง
//
// ทางเข้า (T-2001 · T-2002): ไม่มี token → login · สมาชิกยังไม่ตั้งชื่อ → set-name (ข้ามไม่ได้ PN-7) · นอกนั้นเข้าแอป — ใช้ Stack.Protected
// ที่ซ่อนจอเกม **ทุกจอ** จนกว่าจะผ่านด่าน (deep link/ปุ่มย้อนก็ข้ามไม่ได้) · ด่านนี้เป็นแค่ UX ด่านจริงอยู่ที่ server (requireAuth · GA-4)
// จอที่ปิดตาม release mode (T-2707 · RM-8): leaderboard ← features.leaderboard · headsup ← features.headsup (โค้ดยังอยู่ใน binary)
export default function RootLayout() {
  // app.config `orientation: 'default'` ให้จอ Heads Up หมุนได้ (RM-19 3.6) — ที่เหลือของแอปล็อกแนวตั้งตั้งแต่เปิดแอป · ล็อกไม่ได้ (ไม่มี native module) = ข้าม
  useEffect(() => {
    void headsUpDevice.lockPortrait();
  }, []);

  // กันเหนียว: ต่อให้บูตล้มทุกทางก็ไม่ค้างที่ splash (TP-2803 ข้อ 1)
  useEffect(() => {
    const t = setTimeout(releaseSplash, SPLASH_MAX_HOLD_MS);
    return () => clearTimeout(t);
  }, []);

  // ธีมต้องอยู่นอกสุด: BootOverlay/NoticeBar/ทุกจออ่านสีผ่าน useTheme() (T-2802 · MA-17) — ThemeProvider รออ่านค่าธีมที่เก็บไว้ก่อนวาดจอแรก
  return (
    <ThemeProvider store={themeStore}>
      <WebFrame>
        <AppShell />
      </WebFrame>
    </ThemeProvider>
  );
}

function AppShell() {
  const { name, colors } = useTheme();
  const [sessionLoaded, setSessionLoaded] = useState(false);

  // ผูก features/user/frames กับ session ก่อน load() เพื่อให้ token ที่โหลดได้กระตุ้นการโหลด config + /me
  useEffect(() => {
    const stopSync = services.startSync();
    // อ่าน session ล้ม = ถือว่าไม่มี session (ไปหน้า login) — ไม่ค้างที่ splash/จอโหลด
    void services.session
      .load()
      .catch(() => undefined)
      .finally(() => setSessionLoaded(true));
    void services.age.load();
    return stopSync;
  }, []);

  // อ่าน session ในเครื่องเสร็จ (สำเร็จหรือไม่ก็ตาม — .finally ข้างบน) = บูตฝั่ง JS เสร็จ → ปล่อย splash ให้ BootOverlay/จอ login ทำต่อ
  const age = useSyncExternalStore(services.age.subscribe, services.age.get, services.age.get);
  const deletion = useSyncExternalStore(services.deletion.subscribe, services.deletion.get, services.deletion.get);
  const booted = sessionLoaded && age !== 'checking';
  useEffect(() => {
    if (booted) releaseSplash();
  }, [booted]);

  const session = useSession(services.session);
  const user = useUserState(services.user);
  const { features } = useFeatures(services.features);
  const gate = entryGate({ sessionLoaded, age, deletion, session, user });
  const inApp = gate === 'app';

  return (
    <SafeAreaProvider>
      {/* สถานะห้อง/เกมจาก socket (T-2101) — ต่อ socket ตัวเดียวของแอป · ต้องอยู่เหนือ Stack เพื่อให้ทุกจออ่านได้ */}
      <GameProvider services={services}>
        {/* style = สีไอคอนแถบสถานะ: พื้นมืด → ไอคอนสว่าง · พื้นสว่าง → ไอคอนเข้ม */}
        <StatusBar style={name === 'dark' ? 'light' : 'dark'} />
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
          {/* login อยู่ใต้ overlay ระหว่าง booting/error เพื่อให้ Stack มีจอที่เข้าถึงได้เสมอ */}
          <Stack.Protected guard={gate === 'login' || gate === 'booting' || gate === 'error'}>
            <Stack.Screen name="login" />
          </Stack.Protected>
          {/* F-18: ด่านอายุ 13 ปี และบัญชีรอลบ — ระหว่างนั้นไม่มีจออื่นให้ไป */}
          <Stack.Protected guard={gate === 'age'}>
            <Stack.Screen name="age" options={{ gestureEnabled: false }} />
          </Stack.Protected>
          <Stack.Protected guard={gate === 'deletion-pending'}>
            <Stack.Screen name="deletion-pending" options={{ gestureEnabled: false }} />
          </Stack.Protected>
          <Stack.Protected guard={gate === 'set-name'}>
            <Stack.Screen name="set-name" options={{ gestureEnabled: false }} />
          </Stack.Protected>
          <Stack.Protected guard={inApp}>
            <Stack.Screen name="index" />
            <Stack.Screen name="profile" />
            <Stack.Screen name="delete-account" />
            <Stack.Screen name="blocked-players" />
            {/* จอในห้อง: เปลี่ยนตามสถานะของ server (GameNavigator) — ปัดย้อนกลับไม่ได้ ออกผ่านปุ่มออก + ยืนยันเท่านั้น */}
            <Stack.Screen name="queue" options={{ gestureEnabled: false }} />
            <Stack.Screen name="lobby" options={{ gestureEnabled: false }} />
            <Stack.Screen name="clue" options={{ gestureEnabled: false }} />
            <Stack.Screen name="voting" options={{ gestureEnabled: false }} />
            <Stack.Screen name="result" options={{ gestureEnabled: false }} />
            <Stack.Screen name="question" options={{ gestureEnabled: false }} />
            <Stack.Screen name="quiz-reveal" options={{ gestureEnabled: false }} />
            <Stack.Screen name="quiz-finished" options={{ gestureEnabled: false }} />
            <Stack.Screen name="whoami-turn" options={{ gestureEnabled: false }} />
            <Stack.Screen name="whoami-reveal" options={{ gestureEnabled: false }} />
          </Stack.Protected>
          <Stack.Protected guard={inApp && features.leaderboard}>
            <Stack.Screen name="leaderboard" />
          </Stack.Protected>
          <Stack.Protected guard={inApp && features.headsup}>
            {/* ปัดย้อนกลับไม่ได้: กลางเกมต้องออกผ่านปุ่ม ✕ + กล่องยืนยัน (UX-54) — จอนี้ปลดแนวนอนเอง (RM-19 3.6) */}
            <Stack.Screen name="headsup" options={{ gestureEnabled: false }} />
          </Stack.Protected>
        </Stack>
        {inApp ? <GameNavigator /> : null}
        <NoticeBar />
        {gate === 'booting' || gate === 'error' ? (
          <BootOverlay
            error={gate === 'error' ? user.error : null}
            onRetry={() => void services.user.refresh()}
            onSignOut={() => void services.signOut()}
          />
        ) : null}
      </GameProvider>
    </SafeAreaProvider>
  );
}

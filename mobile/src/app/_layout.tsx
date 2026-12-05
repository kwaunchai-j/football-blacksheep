import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { entryGate } from '../auth/entryGate';
import { useSession } from '../auth/useSession';
import { useUserState } from '../auth/useUser';
import BootOverlay from '../components/BootOverlay';
import NoticeBar from '../components/NoticeBar';
import GameNavigator from '../game/GameNavigator';
import GameProvider from '../game/GameProvider';
import { useFeatures } from '../features/useFeatures';
import { services } from '../servicesInstance';
import { BG_BASE } from '../theme';

// เปลือกการนำทางของแอป (T-1203) — Expo Router (file-based) ตามคำแนะนำของ Expo สำหรับแอปใหม่
// https://docs.expo.dev/router/introduction/ · https://docs.expo.dev/router/advanced/protected/
// จอเกมในห้องเดิมสลับตามสถานะที่ server ส่งมา (client/src/App.jsx: SCREENS[screen]) ไม่ใช่ URL — GameProvider เก็บสถานะจาก socket (T-2101) และ GameNavigator พาไปจอที่ตรงกับสถานะนั้น
// ไม่มี header ของ router: จอเดิมมีหัวของตัวเอง (ดู NO_TOPBAR ใน client/src/App.jsx) และปุ่มออกจากห้อง
//
// ทางเข้า (T-2001 · T-2002): ไม่มี token → login · สมาชิกยังไม่ตั้งชื่อ → set-name (ข้ามไม่ได้ PN-7) · นอกนั้นเข้าแอป — ใช้ Stack.Protected
// ที่ซ่อนจอเกม **ทุกจอ** จนกว่าจะผ่านด่าน (deep link/ปุ่มย้อนก็ข้ามไม่ได้) · ด่านนี้เป็นแค่ UX ด่านจริงอยู่ที่ server (requireAuth · GA-4)
// จอที่ปิดตาม release mode (T-2707 · RM-8): leaderboard ← features.leaderboard · headsup ← features.headsup (โค้ดยังอยู่ใน binary)
export default function RootLayout() {
  const [sessionLoaded, setSessionLoaded] = useState(false);

  // ผูก features/user/frames กับ session ก่อน load() เพื่อให้ token ที่โหลดได้กระตุ้นการโหลด config + /me
  useEffect(() => {
    const stopSync = services.startSync();
    void services.session.load().finally(() => setSessionLoaded(true));
    return stopSync;
  }, []);

  const session = useSession(services.session);
  const user = useUserState(services.user);
  const { features } = useFeatures(services.features);
  const gate = entryGate({ sessionLoaded, session, user });
  const inApp = gate === 'app';

  return (
    <SafeAreaProvider>
      {/* สถานะห้อง/เกมจาก socket (T-2101) — ต่อ socket ตัวเดียวของแอป · ต้องอยู่เหนือ Stack เพื่อให้ทุกจออ่านได้ */}
      <GameProvider services={services}>
        <StatusBar style="light" />
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: BG_BASE } }}>
          {/* login อยู่ใต้ overlay ระหว่าง booting/error เพื่อให้ Stack มีจอที่เข้าถึงได้เสมอ */}
          <Stack.Protected guard={gate === 'login' || gate === 'booting' || gate === 'error'}>
            <Stack.Screen name="login" />
          </Stack.Protected>
          <Stack.Protected guard={gate === 'set-name'}>
            <Stack.Screen name="set-name" options={{ gestureEnabled: false }} />
          </Stack.Protected>
          <Stack.Protected guard={inApp}>
            <Stack.Screen name="index" />
            <Stack.Screen name="profile" />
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
            <Stack.Screen name="headsup" />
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

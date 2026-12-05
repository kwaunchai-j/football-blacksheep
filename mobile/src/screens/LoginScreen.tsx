import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { loginErrorMessage, type LoginActions } from '../auth/loginActions';
import type { AppleAdapter } from '../auth/nativeProviders';
import AppleButton from '../components/AppleButton';
import Button from '../components/Button';
import Screen from '../components/Screen';
import { DANGER, INK, INK_MUTED, INK_SUBTLE } from '../theme';

// จอเข้าระบบ (T-2001 · MA-7 · MA-8 · GA-2) — guest · Google · Apple (iOS เท่านั้น)
// ไม่มีจอแยกสำหรับ "รอตรวจ session": layout ตัดสินแล้วว่าไม่มี token ถึงมาที่จอนี้ · พอ login สำเร็จ session เปลี่ยน → layout พาไปต่อเอง
// ไม่แสดงเหรียญ/โบนัสสมัคร (POC ไม่มีเหรียญ — Q-22) และไม่บอกว่าข้อมูล guest จะย้ายตามเมื่อสมัคร (PQ-22 ยังไม่ตัดสิน)
type Method = 'guest' | 'google' | 'apple';

export type LoginScreenProps = {
  actions: LoginActions;
  /** มี client ID ของ Google ครบหรือยัง (ผู้ใช้เป็นผู้ให้ค่า) — ไม่ครบ = ปิดปุ่มและบอกเหตุผล */
  googleConfigured: boolean;
  /** null = ไม่ใช่ iOS → ไม่มีปุ่ม Apple */
  apple: Pick<AppleAdapter, 'isAvailable'> | null;
};

export default function LoginScreen({ actions, googleConfigured, apple }: LoginScreenProps) {
  const [busy, setBusy] = useState<Method | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [appleAvailable, setAppleAvailable] = useState(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    apple
      ?.isAvailable()
      .then((ok) => !cancelled && setAppleAvailable(ok))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [apple]);

  async function run(method: Method, action: () => Promise<unknown>) {
    if (busy) return; // กันกดซ้อนระหว่างรอ
    setBusy(method);
    setError(null);
    try {
      await action(); // สำเร็จ → session เปลี่ยน → layout พาออกจากจอนี้ · ยกเลิก (null) ไม่ใช่ error
    } catch (err) {
      if (mounted.current) setError(loginErrorMessage(err));
    } finally {
      if (mounted.current) setBusy(null);
    }
  }

  return (
    <Screen>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.title}>
          FUTDiva
        </Text>
        <Text style={styles.subtitle}>เข้าสู่ระบบเพื่อเริ่มเล่น</Text>
      </View>

      <View style={styles.group}>
        <Button
          testID="login-guest"
          label="เล่นแบบ guest"
          variant="primary"
          busy={busy === 'guest'}
          disabled={busy !== null && busy !== 'guest'}
          onPress={() => void run('guest', () => actions.guest())}
        />
        <Text style={styles.hint}>บัญชี guest ผูกกับเครื่องนี้ · ลบแอปแล้วจะได้ guest ใหม่ · ตั้งชื่อเองและเลือกรูปโปรไฟล์ไม่ได้</Text>
      </View>

      <View style={styles.group}>
        <Button
          testID="login-google"
          label="เข้าสู่ระบบด้วย Google"
          variant="secondary"
          busy={busy === 'google'}
          disabled={!googleConfigured || (busy !== null && busy !== 'google')}
          onPress={() => void run('google', () => actions.google())}
        />
        {googleConfigured ? null : (
          <Text testID="login-google-unconfigured" style={styles.hint}>
            ยังไม่ได้ตั้งค่า Google Sign-In ในแอปรุ่นนี้
          </Text>
        )}
      </View>

      {appleAvailable ? (
        <View style={styles.group} testID="login-apple-group">
          <AppleButton disabled={busy !== null} onPress={() => void run('apple', () => actions.apple())} />
          <Text testID="login-apple-note" style={styles.hint}>
            สมาชิกที่สมัครด้วย Apple เข้าจาก Android ไม่ได้ — ถ้าจะเล่นข้ามเครื่องหรือข้ามแพลตฟอร์ม ให้ใช้ Google
          </Text>
        </View>
      ) : null}

      {error ? (
        <Text testID="login-error" accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.error}>
          {error}
        </Text>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: 6, marginBottom: 8 },
  title: { color: INK, fontSize: 32, fontWeight: '700' },
  subtitle: { color: INK_MUTED, fontSize: 16 },
  group: { gap: 8 },
  hint: { color: INK_SUBTLE, fontSize: 13, lineHeight: 18 },
  error: { color: DANGER, fontSize: 14 },
});

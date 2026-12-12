import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { loginErrorMessage, type LoginActions } from '../auth/loginActions';
import type { AppleAdapter } from '../auth/nativeProviders';
import AppleButton from '../components/AppleButton';
import Button from '../components/Button';
import GoogleButton from '../components/GoogleButton';
import Logo from '../components/LogoC';
import Screen from '../components/Screen';
import { type Theme } from '../theme';
import { useThemedStyles } from '../useTheme';

// จอเข้าระบบ (T-2001 · MA-7 · MA-8 · GA-2) — guest · Google · Apple (iOS เท่านั้น)
// ไม่มีจอแยกสำหรับ "รอตรวจ session": layout ตัดสินแล้วว่าไม่มี token ถึงมาที่จอนี้ · พอ login สำเร็จ session เปลี่ยน → layout พาไปต่อเอง
// ไม่แสดงเหรียญ/โบนัสสมัคร (POC ไม่มีเหรียญ — Q-22) และไม่บอกว่าข้อมูล guest จะย้ายตามเมื่อสมัคร (PQ-22 ยังไม่ตัดสิน)
type Method = 'guest' | 'google' | 'apple';

// ชื่อโหมดบนจอ Login (UX-25) — ข้อความคงที่ตามฉบับอนุมัติ
const LOGIN_MODES = ['แกะดำ', 'ทายคำถาม', 'ทายนักเตะบนหัว'] as const;

export type LoginScreenProps = {
  actions: LoginActions;
  /** มี client ID ของ Google ครบหรือยัง (ผู้ใช้เป็นผู้ให้ค่า) — ไม่ครบ = ปิดปุ่มและบอกเหตุผล */
  googleConfigured: boolean;
  /** null = ไม่ใช่ iOS → ไม่มีปุ่ม Apple */
  apple: Pick<AppleAdapter, 'isAvailable'> | null;
};

export default function LoginScreen({ actions, googleConfigured, apple }: LoginScreenProps) {
  const styles = useThemedStyles(makeStyles);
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
    <Screen bare>
      {/* ส่วนบน (UX-25): โลโก้ + ชื่อ 3 โหมด บนเส้นกลางสนาม — ชื่อโหมดเป็นข้อความคงที่ตามฉบับอนุมัติ (ยังไม่ login จึงยังไม่รู้ว่าโหมดไหนเปิด · ไม่ใช่ทางเข้า) */}
      <View style={styles.top}>
        <View pointerEvents="none" style={styles.pitchLine} />
        <View pointerEvents="none" style={styles.pitchCircle} />
        <View style={styles.logoPatch}>
          <Logo big />
        </View>
        <View style={styles.modes} accessibilityLabel="โหมดเกม แกะดำ ทายคำถาม ทายนักเตะบนหัว">
          {LOGIN_MODES.map((m, i) => (
            <Text key={m} importantForAccessibility="no" style={[styles.mode, i > 0 && styles.modeDivider]}>
              {m}
            </Text>
          ))}
        </View>
      </View>

      <View style={styles.bottom}>
        {error ? (
          <View style={styles.errorRow}>
            <Text accessible={false} style={styles.errorMark}>
              ✕
            </Text>
            <Text testID="login-error" accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.error}>
              {error}
            </Text>
          </View>
        ) : null}

        {/* ปุ่มทรงตรงมุม 4 ทุกปุ่ม: ปุ่ม Google/Apple มีข้อกำหนดแบรนด์ (UX-30) — guest กับ Google น้ำหนักเท่ากัน (สูง 56) */}
        <Button
          testID="login-guest"
          label="เล่นแบบ guest"
          variant="primary"
          shape="straight"
          busy={busy === 'guest'}
          busyLabel="กำลังเข้า…"
          disabled={busy !== null && busy !== 'guest'}
          onPress={() => void run('guest', () => actions.guest())}
        />
        <Text style={[styles.hint, styles.hintAfter]}>บัญชี guest ผูกกับเครื่องนี้ · ลบแอปแล้วจะได้ guest ใหม่ · ตั้งชื่อเองและเลือกรูปโปรไฟล์ไม่ได้</Text>

        <GoogleButton
          testID="login-google"
          label="เข้าสู่ระบบด้วย Google"
          busy={busy === 'google'}
          disabled={!googleConfigured || (busy !== null && busy !== 'google')}
          onPress={() => void run('google', () => actions.google())}
        />
        {googleConfigured ? null : (
          <Text testID="login-google-unconfigured" style={styles.hint}>
            ยังไม่ได้ตั้งค่า Google Sign-In ในแอปรุ่นนี้
          </Text>
        )}

        {appleAvailable ? (
          <View style={styles.appleGroup} testID="login-apple-group">
            <AppleButton disabled={busy !== null} onPress={() => void run('apple', () => actions.apple())} />
            <Text testID="login-apple-note" style={styles.hint}>
              สมาชิกที่สมัครด้วย Apple เข้าจาก Android ไม่ได้ — ถ้าจะเล่นข้ามเครื่องหรือข้ามแพลตฟอร์ม ให้ใช้ Google
            </Text>
          </View>
        ) : null}
      </View>
    </Screen>
  );
}

const makeStyles = ({ colors: c, fonts: f }: Theme) =>
  StyleSheet.create({
    top: { flex: 1, minHeight: 280, alignItems: 'center', justifyContent: 'center', gap: 14, overflow: 'hidden' },
    // เส้นกลางสนาม + วงกลางสนาม (ร่าง .lg-top .pitch) — ตกแต่งอย่างเดียว ใช้สี pitch
    pitchLine: { position: 'absolute', left: 0, right: 0, top: '50%', height: 2, backgroundColor: c.pitch },
    pitchCircle: { position: 'absolute', alignSelf: 'center', top: '50%', marginTop: -150, width: 300, height: 300, borderRadius: 150, borderWidth: 2, borderColor: c.pitch },
    logoPatch: { backgroundColor: c.bg, paddingVertical: 14, paddingHorizontal: 18 },
    modes: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', backgroundColor: c.bg, paddingVertical: 2, paddingHorizontal: 6 },
    mode: { color: c.muted, fontFamily: f.displaySemiBold, fontSize: 13, lineHeight: 20, paddingHorizontal: 10 },
    modeDivider: { borderLeftWidth: 2, borderLeftColor: c.primary },
    bottom: { paddingHorizontal: 20, paddingBottom: 24, gap: 8 },
    errorRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'center', gap: 6, marginBottom: 6 },
    errorMark: { color: c.danger, fontFamily: f.displayBold, fontSize: 15, lineHeight: 22 },
    error: { flexShrink: 1, color: c.danger, fontFamily: f.bodySemiBold, fontSize: 15, lineHeight: 22, textAlign: 'center' },
    hint: { color: c.muted, fontFamily: f.body, fontSize: 13, lineHeight: 19, textAlign: 'center' },
    hintAfter: { marginBottom: 8 },
    appleGroup: { gap: 8, marginTop: 8 },
  });

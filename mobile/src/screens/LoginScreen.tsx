import { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';

import { loginErrorMessage, type LoginActions } from '../auth/loginActions';
import type { AppleAdapter } from '../auth/nativeProviders';
import AppleButton from '../components/AppleButton';
import { RETRY_LABEL, SLOW_AFTER_MS, SLOW_DETAIL, SLOW_TITLE } from '../components/BootOverlay';
import Button from '../components/Button';
import GoogleButton from '../components/GoogleButton';
import Logo from '../components/LogoC';
import PolicyLink from '../components/PolicyLink';
import Screen from '../components/Screen';
import { type Theme } from '../theme';
import { useThemedStyles } from '../useTheme';

// จอเข้าระบบ (T-2001 · MA-7 · MA-8 · GA-2) — guest · Google · Apple (iOS เท่านั้น)
// ไม่มีจอแยกสำหรับ "รอตรวจ session": layout ตัดสินแล้วว่าไม่มี token ถึงมาที่จอนี้ · พอ login สำเร็จ session เปลี่ยน → layout พาไปต่อเอง
// ไม่แสดงเหรียญ/โบนัสสมัคร (POC ไม่มีเหรียญ — Q-22) และไม่บอกว่าข้อมูล guest จะย้ายตามเมื่อสมัคร (PQ-22 ยังไม่ตัดสิน)
// server ตอบช้า (review.md #128): เกิน SLOW_AFTER_MS = บอกแบบเดียวกับจอเปิดแอป + "ลองใหม่" (ยกเลิกคำขอเก่าแล้วยิงใหม่ · คำขอเดิมยังรอต่อจนกว่าจะกด)
type Method = 'guest' | 'google' | 'apple';

const GUEST_HINT =
  Platform.OS === 'web'
    ? 'บัญชี guest ผูกกับเบราว์เซอร์นี้ · ล้างข้อมูลเว็บแล้วจะได้ guest ใหม่ · ตั้งชื่อเองและเลือกรูปโปรไฟล์ไม่ได้'
    : 'บัญชี guest ผูกกับเครื่องนี้ · ลบแอปแล้วจะได้ guest ใหม่ · ตั้งชื่อเองและเลือกรูปโปรไฟล์ไม่ได้';

// ชื่อโหมดบนจอ Login (UX-25) — ข้อความคงที่ตามฉบับอนุมัติ
const LOGIN_MODES = ['แกะดำ', 'ทายคำถาม', 'ทายนักเตะบนหัว'] as const;

export type LoginScreenProps = {
  actions: LoginActions;
  /** มี client ID ของ Google ครบหรือยัง (ผู้ใช้เป็นผู้ให้ค่า) — ไม่ครบ = ปิดปุ่มและบอกเหตุผล */
  googleConfigured: boolean;
  /** null = ไม่ใช่ iOS → ไม่มีปุ่ม Apple */
  apple: Pick<AppleAdapter, 'isAvailable'> | null;
  /** เหตุที่ถูกพากลับมาหน้านี้ (เช่น บัญชีถูกปิด — review.md #137) · หายเมื่อกดเข้าระบบ */
  notice?: string | null;
  onDismissNotice?: () => void;
  /** ฐาน URL ของ server — ใช้เปิดหน้านโยบาย (F-18 ST-9) */
  apiBaseUrl: string;
};

export default function LoginScreen({ actions, googleConfigured, apple, notice = null, onDismissNotice, apiBaseUrl }: LoginScreenProps) {
  const styles = useThemedStyles(makeStyles);
  const [busy, setBusy] = useState<Method | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [slow, setSlow] = useState(false);
  const [appleAvailable, setAppleAvailable] = useState(false);
  const mounted = useRef(true);
  // ครั้งที่กำลังรอผล — ผลของครั้งอื่น (ถูกแทนด้วย "ลองใหม่" แล้ว) ไม่มีสิทธิ์แตะจอ
  const current = useRef<AbortController | null>(null);
  const slowTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function watchSlow(waiting: boolean) {
    if (slowTimer.current) clearTimeout(slowTimer.current);
    slowTimer.current = null;
    setSlow(false);
    if (waiting) slowTimer.current = setTimeout(() => setSlow(true), SLOW_AFTER_MS);
  }

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (slowTimer.current) clearTimeout(slowTimer.current);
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

  async function start(method: Method) {
    const attempt = new AbortController();
    current.current?.abort();
    current.current = attempt;
    setBusy(method);
    setError(null);
    watchSlow(false);
    onDismissNotice?.();
    try {
      // สำเร็จ → session เปลี่ยน → layout พาออกจากจอนี้ · ยกเลิก (null) ไม่ใช่ error
      await actions[method]({
        signal: attempt.signal,
        onServerWait: (waiting) => {
          if (mounted.current && current.current === attempt) watchSlow(waiting);
        },
      });
    } catch (err) {
      if (mounted.current && current.current === attempt) setError(loginErrorMessage(err));
    } finally {
      if (mounted.current && current.current === attempt) {
        current.current = null;
        watchSlow(false);
        setBusy(null);
      }
    }
  }

  function run(method: Method) {
    if (current.current) return; // กันกดซ้อนระหว่างรอ
    void start(method);
  }

  const message = error ?? notice;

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
        {slow && busy ? (
          <View testID="login-slow" accessibilityLiveRegion="polite" style={styles.slow}>
            <Text style={styles.slowTitle}>{SLOW_TITLE}</Text>
            <Text style={styles.hint}>{SLOW_DETAIL}</Text>
            <Button testID="login-retry" label={RETRY_LABEL} variant="secondary" compact shape="straight" onPress={() => void start(busy)} />
          </View>
        ) : null}
        {message ? (
          <View style={styles.errorRow}>
            <Text accessible={false} style={styles.errorMark}>
              ✕
            </Text>
            <Text testID="login-error" accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.error}>
              {message}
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
          onPress={() => run('guest')}
        />
        <Text style={[styles.hint, styles.hintAfter]}>{GUEST_HINT}</Text>

        <GoogleButton
          testID="login-google"
          label="เข้าสู่ระบบด้วย Google"
          busy={busy === 'google'}
          disabled={!googleConfigured || (busy !== null && busy !== 'google')}
          onPress={() => run('google')}
        />
        {/* เว็บ: ปุ่มที่ใช้ไม่ได้ถูกซ่อนทั้งปุ่ม (GoogleButton.web) จึงไม่ต้องอธิบาย */}
        {googleConfigured || Platform.OS === 'web' ? null : (
          <Text testID="login-google-unconfigured" style={styles.hint}>
            ยังไม่ได้ตั้งค่า Google Sign-In ในแอปรุ่นนี้
          </Text>
        )}

        {appleAvailable ? (
          <View style={styles.appleGroup} testID="login-apple-group">
            <AppleButton disabled={busy !== null} onPress={() => run('apple')} />
            <Text testID="login-apple-note" style={styles.hint}>
              สมาชิกที่สมัครด้วย Apple เข้าจาก Android ไม่ได้ — ถ้าจะเล่นข้ามเครื่องหรือข้ามแพลตฟอร์ม ให้ใช้ Google
            </Text>
          </View>
        ) : null}
        <PolicyLink apiBaseUrl={apiBaseUrl} />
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
    slow: { gap: 6, marginBottom: 10 },
    slowTitle: { color: c.ink, fontFamily: f.displayBold, fontSize: 18, lineHeight: 26, textAlign: 'center' },
    errorRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'center', gap: 6, marginBottom: 6 },
    errorMark: { color: c.danger, fontFamily: f.displayBold, fontSize: 15, lineHeight: 22 },
    error: { flexShrink: 1, color: c.danger, fontFamily: f.bodySemiBold, fontSize: 15, lineHeight: 22, textAlign: 'center' },
    hint: { color: c.muted, fontFamily: f.body, fontSize: 13, lineHeight: 19, textAlign: 'center' },
    hintAfter: { marginBottom: 8 },
    appleGroup: { gap: 8, marginTop: 8 },
  });

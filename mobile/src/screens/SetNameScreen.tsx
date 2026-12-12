import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { ApiError } from '../api/client';
import { setPublicName } from '../api/profile';
import { publicNameLength, publicNameProblem, PUBLIC_NAME_MAX, PUBLIC_NAME_MIN } from '../auth/publicName';
import AlertLine from '../components/AlertLine';
import Button from '../components/Button';
import Logo from '../components/LogoC';
import { PlateFill } from '../components/Plate';
import ScreenFrame from '../components/ScreenFrame';
import { useFeatures } from '../features/useFeatures';
import type { Services } from '../services';
import type { Theme } from '../theme';
import { useTheme, useThemedStyles } from '../useTheme';

// จอบังคับตั้งชื่อสาธารณะ (T-2002 · PN-7 · PN-11) — สมาชิกที่ยังไม่เคยตั้งชื่อ (`needsName`) ข้ามไม่ได้: layout ไม่ให้เข้าจอเกมจนกว่า server ตอบว่าตั้งแล้ว
// guest ไม่มาจอนี้ (ตั้งชื่อเองไม่ได้ — GA-4 · PN-10) · ตั้งครั้งแรกฟรี (PN-9) · แสดงเฉพาะ publicName (MA-14) — ไม่มี displayName
// หน้าตาตามฉบับอนุมัติ 2026-12-08 (T-2804 · `uxui/redesign-v2.html` จอ "ตั้งชื่อ" · UX-57): โลโก้เล็ก + ชื่อจอ · ช่องกรอกเป็นแผ่นเอียง (กรอบ edge → กรอบฟ้าเมื่อมีข้อความ) · ปุ่มยืนยัน/ออกจากระบบติดล่าง
// สถานะ: ว่าง (ปุ่มปิด) · กำลังยืนยัน · ตัวอักษรไม่ผ่าน/ชื่อซ้ำ/ส่งไม่สำเร็จ (บรรทัด ✕ แดง ข้อความของ server) · ชื่อยาว (นับ code point เหมือน server)
// ฝั่งนี้เช็กแค่รูปแบบ/ความยาว (นับ code point เหมือน server) · ชื่อซ้ำ/คำหยาบ server ตัดสิน → แสดงข้อความของ server
export default function SetNameScreen({ services }: { services: Pick<Services, 'api' | 'user' | 'features' | 'signOut'> }) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const { features } = useFeatures(services.features);
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const trimmed = value.trim();
  const length = publicNameLength(trimmed);

  async function submit() {
    if (busy) return;
    const problem = publicNameProblem(trimmed);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { user } = await setPublicName(services.api, trimmed);
      services.user.set(user); // needsName เป็น false แล้ว → layout พาเข้าแอป
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'ตั้งชื่อไม่สำเร็จ กรุณาลองใหม่');
      setBusy(false);
    }
  }

  return (
    <ScreenFrame
      gap={16}
      foot={
        <>
          <Button testID="set-name-submit" label="ยืนยันชื่อ" busy={busy} busyLabel="กำลังยืนยัน…" disabled={length === 0} onPress={() => void submit()} />
          <Button testID="set-name-signout" label="ออกจากระบบ" variant="text" disabled={busy} onPress={() => void services.signOut()} />
        </>
      }
    >
      <View style={styles.logo}>
        <Logo />
      </View>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.title}>
          ตั้งชื่อที่คนอื่นเห็น
        </Text>
        <Text style={styles.subtitle}>ชื่อนี้จะแสดงให้ผู้เล่นคนอื่นเห็นในห้องเกม</Text>
      </View>

      <View style={styles.group}>
        <View style={styles.field}>
          <PlateFill tone={trimmed ? 'line' : 'edge'} />
          <TextInput
            testID="set-name-input"
            accessibilityLabel="ชื่อที่คนอื่นเห็น"
            value={value}
            onChangeText={(t) => {
              setValue(t);
              setError(null);
            }}
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={PUBLIC_NAME_MAX * 2} // กันวางข้อความยาวมาก · ตัดสินความยาวด้วย code point ตอนกดตกลง
            placeholder="ตั้งชื่อของคุณ"
            placeholderTextColor={colors.muted}
            onSubmitEditing={() => void submit()}
            returnKeyType="done"
            editable={!busy}
            style={styles.input}
          />
        </View>
        <Text testID="set-name-counter" style={styles.hint}>
          {length}/{PUBLIC_NAME_MAX} · ไทย อังกฤษ ตัวเลข และ _ เท่านั้น · {PUBLIC_NAME_MIN}–{PUBLIC_NAME_MAX} ตัว · ห้ามซ้ำกับคนอื่น
        </Text>
        {/* RM-10 · UQ-29 (ก): ซื้อการ์ดเปลี่ยนชื่อไม่ได้ (shop ปิด) → ตั้งได้ครั้งเดียว — บอกก่อนยืนยัน · อ่านจาก features ไม่ฝังโหมด */}
        {features.shop ? null : (
          <Text testID="set-name-once-notice" style={styles.notice}>
            ตั้งได้ครั้งเดียวในช่วงทดสอบ — ตรวจชื่อให้ดีก่อนยืนยัน
          </Text>
        )}
      </View>

      {error ? <AlertLine testID="set-name-error">{error}</AlertLine> : null}
    </ScreenFrame>
  );
}

const makeStyles = ({ colors: c, fonts: f }: Theme) =>
  StyleSheet.create({
    logo: { paddingTop: 12, alignItems: 'flex-start' },
    header: { gap: 4 },
    title: { color: c.ink, fontFamily: f.displayBold, fontSize: 28, lineHeight: 38 },
    subtitle: { color: c.muted, fontFamily: f.body, fontSize: 15, lineHeight: 22 },
    group: { gap: 10 },
    // ช่องกรอกเป็นแผ่นเอียง 10° เท่าปุ่ม (UX-30) — ตัวหนังสือตั้งตรง · สูง ≥ 60 ตามร่าง
    field: { minHeight: 60, justifyContent: 'center' },
    input: { minHeight: 60, color: c.ink, fontFamily: f.bodySemiBold, fontSize: 20, paddingHorizontal: 22, paddingVertical: 8 },
    hint: { color: c.muted, fontFamily: f.body, fontSize: 13, lineHeight: 19 },
    notice: { color: c.warn, fontFamily: f.bodySemiBold, fontSize: 14, lineHeight: 21 },
  });

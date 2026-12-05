import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { ApiError } from '../api/client';
import { setPublicName } from '../api/profile';
import { publicNameLength, publicNameProblem, PUBLIC_NAME_MAX, PUBLIC_NAME_MIN } from '../auth/publicName';
import Button from '../components/Button';
import Screen from '../components/Screen';
import { useFeatures } from '../features/useFeatures';
import type { Services } from '../services';
import { BORDER, DANGER, INK, INK_MUTED, INK_SUBTLE, SURFACE } from '../theme';

// จอบังคับตั้งชื่อสาธารณะ (T-2002 · PN-7 · PN-11) — สมาชิกที่ยังไม่เคยตั้งชื่อ (`needsName`) ข้ามไม่ได้: layout ไม่ให้เข้าจอเกมจนกว่า server ตอบว่าตั้งแล้ว
// guest ไม่มาจอนี้ (ตั้งชื่อเองไม่ได้ — GA-4 · PN-10) · ตั้งครั้งแรกฟรี (PN-9) · แสดงเฉพาะ publicName (MA-14) — ไม่มี displayName
// ฝั่งนี้เช็กแค่รูปแบบ/ความยาว (นับ code point เหมือน server) · ชื่อซ้ำ/คำหยาบ server ตัดสิน → แสดงข้อความของ server
export default function SetNameScreen({ services }: { services: Pick<Services, 'api' | 'user' | 'features' | 'signOut'> }) {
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
    <Screen>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.title}>
          ตั้งชื่อที่คนอื่นเห็น
        </Text>
        <Text style={styles.subtitle}>ชื่อนี้จะแสดงให้ผู้เล่นคนอื่นเห็นในห้องเกม</Text>
      </View>

      <View style={styles.group}>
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
          placeholderTextColor={INK_SUBTLE}
          onSubmitEditing={() => void submit()}
          returnKeyType="done"
          style={styles.input}
        />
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

      {error ? (
        <Text testID="set-name-error" accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.error}>
          {error}
        </Text>
      ) : null}

      <Button testID="set-name-submit" label="ยืนยันชื่อ" busy={busy} disabled={length === 0} onPress={() => void submit()} />
      <Button testID="set-name-signout" label="ออกจากระบบ" variant="text" disabled={busy} onPress={() => void services.signOut()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: 6 },
  title: { color: INK, fontSize: 24, fontWeight: '700' },
  subtitle: { color: INK_MUTED, fontSize: 15 },
  group: { gap: 8 },
  input: {
    backgroundColor: SURFACE,
    borderColor: BORDER,
    borderWidth: 1,
    borderRadius: 14,
    color: INK,
    fontSize: 18,
    minHeight: 52,
    paddingHorizontal: 16,
  },
  hint: { color: INK_SUBTLE, fontSize: 13, lineHeight: 18 },
  notice: { color: INK, fontSize: 14, fontWeight: '600' },
  error: { color: DANGER, fontSize: 14 },
});

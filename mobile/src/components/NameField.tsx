import { StyleSheet, Text, TextInput, View } from 'react-native';

import { publicNameLength, PUBLIC_NAME_MAX, PUBLIC_NAME_MIN } from '../auth/publicName';
import type { Theme } from '../theme';
import { useTheme, useThemedStyles } from '../useTheme';
import { INPUT_ON_PLATE, PlateFill } from './Plate';

// ช่องกรอกชื่อที่คนอื่นเห็น + ตัวนับและกติกา (PN-1…PN-3 · PN-11) — ใช้ร่วมกันที่จอตั้งชื่อและโปรไฟล์
export default function NameField({
  value,
  onChange,
  onSubmit,
  busy,
  autoFocus = false,
  testID,
}: {
  value: string;
  onChange: (next: string) => void;
  onSubmit: () => void;
  busy: boolean;
  autoFocus?: boolean;
  /** คำนำหน้า: `<testID>-input` · `<testID>-counter` */
  testID: string;
}) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const trimmed = value.trim();
  return (
    <View style={styles.group}>
      <View style={styles.field}>
        <PlateFill tone={trimmed ? 'line' : 'edge'} />
        <TextInput
          testID={`${testID}-input`}
          accessibilityLabel="ชื่อที่คนอื่นเห็น"
          value={value}
          onChangeText={onChange}
          autoCapitalize="none"
          autoCorrect={false}
          autoFocus={autoFocus}
          maxLength={PUBLIC_NAME_MAX * 2} // กันวางข้อความยาวมาก · ตัดสินความยาวด้วย code point ตอนกดตกลง
          placeholder="ตั้งชื่อของคุณ"
          placeholderTextColor={colors.muted}
          onSubmitEditing={onSubmit}
          returnKeyType="done"
          editable={!busy}
          style={styles.input}
        />
      </View>
      <Text testID={`${testID}-counter`} style={styles.hint}>
        {publicNameLength(trimmed)}/{PUBLIC_NAME_MAX} · ไทย อังกฤษ ตัวเลข และ _ เท่านั้น · {PUBLIC_NAME_MIN}–{PUBLIC_NAME_MAX} ตัว · ห้ามซ้ำกับคนอื่น
      </Text>
    </View>
  );
}

const makeStyles = ({ colors: c, fonts: f }: Theme) =>
  StyleSheet.create({
    group: { gap: 10 },
    // ช่องกรอกเป็นแผ่นเอียง 10° เท่าปุ่ม (UX-30) — ตัวหนังสือตั้งตรง · สูง ≥ 60 ตามร่าง
    field: { minHeight: 60, justifyContent: 'center' },
    input: { ...INPUT_ON_PLATE, minHeight: 60, color: c.ink, fontFamily: f.bodySemiBold, fontSize: 20, paddingHorizontal: 22, paddingVertical: 8 },
    hint: { color: c.muted, fontFamily: f.body, fontSize: 13, lineHeight: 19 },
  });

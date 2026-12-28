import { ActivityIndicator, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { SHAPE, type Theme } from '../theme';
import { useThemedStyles, useTheme } from '../useTheme';

// ปุ่มมาตรฐานของแอป (T-2802 · UX-22 · UX-30): พื้นหลังเป็นชั้นเอียง 10° แยกจากตัวหนังสือที่ตั้งตรง · พื้นที่กดเป็นสี่เหลี่ยมสูง ≥ 44
// primary = พื้นทึบฟ้า · secondary = กรอบ edge · text = ไม่มีพื้น · ปิดการกด/กำลังทำ = พื้น surface + ตัวหนังสือ muted (ไม่ใช้ opacity ลดความคมของตัวหนังสือ)
// `shape="straight"` = ทรงตรงมุม 4 — ใช้เฉพาะหน้า Login เพราะปุ่ม Google/Apple มีข้อกำหนดแบรนด์ (UX-30) · สถานะ disabled/busy ส่งให้ screen reader
export type ButtonProps = {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'text';
  /** danger = การกระทำที่ย้อนไม่ได้ — primary พื้นแดง (ปุ่มยืนยันของกล่อง) · secondary กรอบและตัวหนังสือแดง (ปุ่มเปิดกล่อง เช่น ลบบัญชี) */
  tone?: 'default' | 'danger';
  shape?: 'slanted' | 'straight';
  /** ปุ่มรองในแถบล่าง/กล่องยืนยัน: สูง 48 ตัวอักษร 16 (ร่าง `.btnN.h48`) — ไม่ใส่ = ปุ่มหลักสูง 56 */
  compact?: boolean;
  /** สีขอบ/พื้นแทนค่ามาตรฐาน (สีสถานะจาก useTheme เช่นปุ่มตอบใช่/ไม่ใช่) */
  accent?: string;
  disabled?: boolean;
  busy?: boolean;
  /** ข้อความข้างวงหมุนตอน busy (เช่น "กำลังเข้า…") — ไม่ใส่ = มีแต่วงหมุน · screen reader ยังอ่านชื่อปุ่มเดิม (label) */
  busyLabel?: string;
  testID?: string;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
};

export default function Button({
  label,
  onPress,
  variant = 'primary',
  tone = 'default',
  shape = 'slanted',
  compact = false,
  accent,
  disabled = false,
  busy = false,
  busyLabel,
  testID,
  accessibilityHint,
  style,
}: ButtonProps) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const inactive = disabled || busy;
  const fill = accent ?? (tone === 'danger' ? colors.danger : colors.primary);
  const solid = variant === 'primary' && !inactive;

  const plate: ViewStyle[] = [shape === 'slanted' ? styles.plateSlanted : styles.plateStraight];
  if (inactive) plate.push(styles.plateInactive);
  else if (variant === 'primary') plate.push({ backgroundColor: fill, borderColor: fill });
  else if (variant === 'secondary') plate.push(accent ? { borderColor: accent } : tone === 'danger' ? { borderColor: colors.danger } : styles.plateSecondary);

  const labelStyle = [
    styles.label,
    (variant === 'secondary' || compact) && styles.labelSecondary,
    variant === 'text' && styles.labelText,
    solid ? { color: colors.onPrimary } : variant === 'primary' || inactive ? { color: colors.muted } : variant === 'secondary' ? { color: tone === 'danger' ? colors.danger : colors.ink } : null,
  ];

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: inactive, busy }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [styles.base, variant === 'primary' && !compact ? styles.basePrimary : variant === 'text' ? styles.baseText : styles.baseSecondary, pressed && styles.pressed, style]}
    >
      {variant === 'text' ? null : <View pointerEvents="none" style={plate} />}
      {busy ? (
        <View style={styles.busyRow}>
          <ActivityIndicator color={variant === 'primary' && !disabled ? colors.muted : colors.ink} />
          {busyLabel ? <Text style={labelStyle}>{busyLabel}</Text> : null}
        </View>
      ) : (
        <Text style={labelStyle}>{label}</Text>
      )}
    </Pressable>
  );
}

const makeStyles = ({ colors: c, fonts: f }: Theme) =>
  StyleSheet.create({
    base: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
    basePrimary: { minHeight: 56 },
    baseSecondary: { minHeight: 48 },
    baseText: { minHeight: SHAPE.minTouch },
    pressed: { opacity: 0.8 },
    // ชั้นพื้นหลัง: เอียงด้วย skewX แยกจากตัวหนังสือ (ไม่เอียงตาม) · เว้นซ้ายขวา 5 กันมุมเอียงล้นพื้นที่กด
    plateSlanted: { position: 'absolute', top: 0, bottom: 0, left: 5, right: 5, borderWidth: 2, borderColor: c.primary, borderRadius: SHAPE.radius, transform: [{ skewX: SHAPE.skew }] },
    plateStraight: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, borderWidth: 2, borderColor: c.primary, borderRadius: SHAPE.radius },
    plateSecondary: { borderColor: c.edge },
    plateInactive: { backgroundColor: c.surface, borderColor: c.line },
    label: { fontFamily: f.displayBold, fontSize: 18, textAlign: 'center' },
    labelSecondary: { fontSize: 16 },
    labelText: { fontSize: 15, color: c.muted },
    busyRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  });

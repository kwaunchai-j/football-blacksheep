import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { GOOGLE_BUTTON, SHAPE } from '../theme';
import { useTheme } from '../useTheme';

// ปุ่ม Sign in with Google (UX-25 · UX-30 · TP-2803 ข้อ 2) — ตามคู่มือแบรนด์ Google ที่ตรวจ 2026-12-08 (ค่าสีอยู่ใน theme.ts `GOOGLE_BUTTON`)
// - ธีมมืดใช้ปุ่มชุด Dark (พื้น #131314 เส้น #8E918F) · ธีมสว่างใช้ชุด Light (พื้น #FFFFFF เส้น #747775) · เส้น 1px ด้านใน · ทรงตรงมุม 4 (UX-30: Login คงทรงตรง)
// - โลโก้ G สี 4 สีมาตรฐาน ไม่แก้สี/สัดส่วน และอยู่บนพื้นขาว (ธีมมืดวางบนแผ่นขาว) · ระยะขอบตามคู่มือ: Android ซ้าย 12 · หลังโลโก้ 10 · ขวา 12 / iOS 16 · 12 · 16
// - ข้อความแปลเป็นไทยได้ (คู่มืออนุญาตและสนับสนุน) · ความสูง 56 เท่าปุ่ม guest (น้ำหนักเท่ากัน — UX-25)
// - ฟอนต์: คู่มือกำหนด Google Sans Medium แต่ฟอนต์นั้นฝังในแอปไม่ได้ (ไม่ใช่ SIL OFL — MA-17) ใช้ Bai Jamjuree Medium ซึ่งมีอักษรไทย → เป็นข้อต่างจากคู่มือที่ต้องแจ้งผู้ใช้
// - ปิดการกด = ลดความเข้มของทั้งปุ่ม (ไม่มีสถานะปิดใน SIWG) · กำลังทำ = วงหมุนแทนโลโก้ + "กำลังเข้า…"
const LOGO_PATHS = [
  { fill: GOOGLE_BUTTON.logo.red, d: 'M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z' },
  { fill: GOOGLE_BUTTON.logo.blue, d: 'M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z' },
  { fill: GOOGLE_BUTTON.logo.yellow, d: 'M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z' },
  { fill: GOOGLE_BUTTON.logo.green, d: 'M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z' },
];

export function GoogleG({ size = 22 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48" accessible={false}>
      {LOGO_PATHS.map((p) => (
        <Path key={p.d} d={p.d} fill={p.fill} />
      ))}
    </Svg>
  );
}

export type GoogleButtonProps = {
  label: string;
  busyLabel?: string;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
  testID?: string;
};

export default function GoogleButton({ label, busyLabel = 'กำลังเข้า…', onPress, disabled = false, busy = false, testID }: GoogleButtonProps) {
  const { name, fonts } = useTheme();
  const brand = name === 'dark' ? GOOGLE_BUTTON.dark : GOOGLE_BUTTON.light;
  const inactive = disabled || busy;
  const ios = Platform.OS === 'ios';
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: inactive, busy }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        {
          backgroundColor: brand.fill,
          borderColor: brand.stroke,
          paddingLeft: ios ? 16 : 12,
          paddingRight: ios ? 16 : 12,
          opacity: disabled && !busy ? 0.5 : pressed ? 0.85 : 1,
        },
      ]}
    >
      <View style={[styles.logoPlate, { backgroundColor: GOOGLE_BUTTON.logoBackground, marginRight: ios ? 12 : 10 }]}>
        {busy ? <ActivityIndicator color={GOOGLE_BUTTON.light.text} size="small" /> : <GoogleG />}
      </View>
      <Text numberOfLines={1} style={[styles.label, { color: brand.text, fontFamily: fonts.bodyMedium }]}>
        {busy ? busyLabel : label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { minHeight: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderRadius: SHAPE.radius },
  logoPlate: { width: 32, height: 32, borderRadius: 2, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 16, lineHeight: 22, flexShrink: 1 },
});

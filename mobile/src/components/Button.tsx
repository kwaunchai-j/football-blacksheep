import { ActivityIndicator, Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';

import { ACCENT, BORDER, INK, ON_SOLID, SURFACE_ALT } from '../theme';

// ปุ่มมาตรฐานของแอป — กดง่ายก่อนความหวือหวา (theme.ts): สูง ≥ 48 · สถานะ disabled/busy ส่งให้ screen reader
export type ButtonProps = {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'text';
  disabled?: boolean;
  busy?: boolean;
  testID?: string;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
};

export default function Button({ label, onPress, variant = 'primary', disabled = false, busy = false, testID, accessibilityHint, style }: ButtonProps) {
  const inactive = disabled || busy;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: inactive, busy }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [styles.base, styles[variant], inactive && styles.inactive, pressed && styles.pressed, style]}
    >
      {busy ? (
        <ActivityIndicator color={variant === 'primary' ? ON_SOLID : INK} />
      ) : (
        <Text style={[styles.label, variant === 'primary' ? styles.labelPrimary : styles.labelOther]}>{label}</Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { minHeight: 48, borderRadius: 14, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' },
  primary: { backgroundColor: ACCENT },
  secondary: { backgroundColor: SURFACE_ALT, borderWidth: 1, borderColor: BORDER },
  text: { backgroundColor: 'transparent' },
  inactive: { opacity: 0.5 },
  pressed: { opacity: 0.8 },
  label: { fontSize: 16, fontWeight: '600' },
  labelPrimary: { color: ON_SOLID },
  labelOther: { color: INK },
});

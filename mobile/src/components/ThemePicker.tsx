import { Pressable, StyleSheet, Text, View } from 'react-native';

import { SHAPE, THEME_PREFERENCES, type Theme, type ThemePreference } from '../theme';
import { useTheme, useThemedStyles } from '../useTheme';
import SectionTitle from './SectionTitle';

// ตัวเลือกธีมของแอป (UX-21 · UX-30 · UX-32): ตามเครื่อง / สว่าง / มืด — อยู่ในหน้าโปรไฟล์ · มีผลทันที · เก็บบนเครื่องเท่านั้น (ไม่ส่ง server)
// ช่องเอียง 10° เท่าปุ่ม — ชั้นพื้นหลังเอียง ตัวหนังสือตั้งตรง · พื้นที่กดสูง ≥ 44 · ตัวที่เลือกอยู่สื่อด้วยพื้นทึบ + เครื่องหมาย ✓ + accessibilityState ไม่ใช่สีอย่างเดียว
export const THEME_LABEL: Record<ThemePreference, string> = { system: 'ตามเครื่อง', light: 'สว่าง', dark: 'มืด' };

export default function ThemePicker() {
  const { preference, setPreference } = useTheme();
  const styles = useThemedStyles(makeStyles);
  return (
    <View testID="theme-picker" style={styles.wrap}>
      <SectionTitle>ธีมของแอป</SectionTitle>
      <View accessibilityRole="radiogroup" style={styles.row}>
        {THEME_PREFERENCES.map((value) => {
          const selected = preference === value;
          return (
            <Pressable
              key={value}
              testID={`theme-${value}`}
              accessibilityRole="radio"
              accessibilityLabel={THEME_LABEL[value]}
              accessibilityState={{ selected, checked: selected }}
              onPress={() => setPreference(value)}
              style={styles.cell}
            >
              <View pointerEvents="none" style={[styles.plate, selected && styles.plateOn]} />
              <Text style={[styles.label, selected && styles.labelOn]}>{selected ? `✓ ${THEME_LABEL[value]}` : THEME_LABEL[value]}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const makeStyles = ({ colors: c, fonts: f }: Theme) =>
  StyleSheet.create({
    wrap: { gap: 8 },
    row: { flexDirection: 'row', gap: 4 },
    cell: { flex: 1, minHeight: SHAPE.minTouch, alignItems: 'center', justifyContent: 'center' },
    plate: { position: 'absolute', top: 0, bottom: 0, left: 5, right: 5, borderWidth: 1.5, borderColor: c.edge, borderRadius: SHAPE.radius, transform: [{ skewX: SHAPE.skew }] },
    plateOn: { backgroundColor: c.primary, borderColor: c.primary },
    label: { fontFamily: f.displaySemiBold, fontSize: 14, color: c.ink },
    labelOn: { color: c.onPrimary },
  });

import { StyleSheet, Text, View } from 'react-native';

import type { Theme } from '../theme';
import { useThemedStyles } from '../useTheme';

// บรรทัดแจ้งผิดพลาดในจอ (`alertLine` ใน `uxui/redesign-v2.html`): ✕ + ข้อความสีแดง — เครื่องหมายคู่กับสีเสมอ (ไม่สื่อด้วยสีอย่างเดียว) · screen reader อ่านเป็น alert
// เครื่องหมายอยู่ใน Text แยก (ซ่อนจาก screen reader) เพื่อให้ข้อความของ testID เป็นข้อความจริงล้วน ๆ
export default function AlertLine({ children, testID }: { children: string; testID?: string }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.row}>
      <Text accessibilityElementsHidden importantForAccessibility="no" style={styles.mark}>
        ✕
      </Text>
      <Text testID={testID} style={styles.text}>
        {children}
      </Text>
    </View>
  );
}

const makeStyles = ({ colors: c, fonts: f }: Theme) =>
  StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
    mark: { color: c.danger, fontFamily: f.displayBold, fontSize: 15, lineHeight: 22 },
    text: { flex: 1, color: c.danger, fontFamily: f.bodySemiBold, fontSize: 14.5, lineHeight: 22 },
  });

// แถบ "ไม่มีอินเทอร์เน็ต" ใต้แถบบน (`.offline` ในร่าง F-18)
import { StyleSheet, Text, View } from 'react-native';

import type { Theme } from '../theme';
import { useThemedStyles } from '../useTheme';

export default function OfflineBar({ children }: { children: string }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View testID="offline-bar" accessibilityLiveRegion="polite" style={styles.bar}>
      <Text style={styles.text}>{children}</Text>
    </View>
  );
}

const makeStyles = ({ colors: c, fonts: f }: Theme) =>
  StyleSheet.create({
    bar: { backgroundColor: c.surface, paddingVertical: 8, paddingHorizontal: 16 },
    text: { color: c.warn, fontFamily: f.bodySemiBold, fontSize: 13.5, lineHeight: 20 },
  });

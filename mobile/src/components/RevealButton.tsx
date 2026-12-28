// ปุ่ม "ดู / ซ่อน" ของคนที่บล็อก — ช่องกดของตัวเอง อย่างน้อย 56×44 (ต้องไม่ซ้อนกับการแตะแถวเพื่อโหวต · UX-67)
import { Pressable, StyleSheet, Text } from 'react-native';

import type { Theme } from '../theme';
import { useThemedStyles } from '../useTheme';
import { PlateFill } from './Plate';

export default function RevealButton({ revealed, onPress, testID }: { revealed: boolean; onPress: () => void; testID?: string }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={revealed ? 'ซ่อนอีกครั้ง' : 'ดูชื่อและรูป'} onPress={onPress} style={styles.btn}>
      <PlateFill tone="edge" />
      <Text style={styles.label}>{revealed ? 'ซ่อน' : 'ดู'}</Text>
    </Pressable>
  );
}

const makeStyles = ({ colors: c, fonts: f }: Theme) =>
  StyleSheet.create({
    btn: { minWidth: 56, minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
    label: { color: c.ink, fontFamily: f.displayBold, fontSize: 14, lineHeight: 20 },
  });

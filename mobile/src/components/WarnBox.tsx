// กล่องเตือนแผ่นเอียง (`.warnbox` ในร่าง F-18): หัวข้อสีเตือน + คำอธิบาย
import { StyleSheet, Text } from 'react-native';

import type { Theme } from '../theme';
import { useThemedStyles } from '../useTheme';
import Plate from './Plate';

export default function WarnBox({ title, children, testID }: { title: string; children: string; testID?: string }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <Plate tone="line" testID={testID} style={styles.box}>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.text}>{children}</Text>
    </Plate>
  );
}

const makeStyles = ({ colors: c, fonts: f }: Theme) =>
  StyleSheet.create({
    box: { paddingVertical: 12, paddingHorizontal: 18, gap: 2 },
    title: { color: c.warn, fontFamily: f.displayBold, fontSize: 15, lineHeight: 21 },
    text: { color: c.muted, fontFamily: f.body, fontSize: 13, lineHeight: 19 },
  });

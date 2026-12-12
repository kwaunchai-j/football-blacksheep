import { StyleSheet, Text, View } from 'react-native';

import type { Theme } from '../theme';
import { useThemedStyles } from '../useTheme';

// หัวข้อส่วน (`.sec` ใน `uxui/redesign-v2.html`): ชื่อส่วนซ้าย + ข้อความกำกับขวา (เช่น "5 / 12 คน" · "แต้ม") · เส้นใต้ 2 หนา ตัดกับรายการที่ตามมา
export default function SectionTitle({ children, aside, asideTestID }: { children: string; aside?: string; asideTestID?: string }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.row}>
      <Text accessibilityRole="header" style={styles.title}>
        {children}
      </Text>
      {aside ? (
        <Text testID={asideTestID} style={styles.aside}>
          {aside}
        </Text>
      ) : null}
    </View>
  );
}

const makeStyles = ({ colors: c, fonts: f }: Theme) =>
  StyleSheet.create({
    row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', gap: 8, borderBottomWidth: 2, borderBottomColor: c.ink, paddingBottom: 4 },
    title: { color: c.muted, fontFamily: f.displaySemiBold, fontSize: 12.5, lineHeight: 18 },
    aside: { color: c.muted, fontFamily: f.displaySemiBold, fontSize: 12.5, lineHeight: 18 },
  });

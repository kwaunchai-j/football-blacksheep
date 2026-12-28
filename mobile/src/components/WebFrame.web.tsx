import { usePathname } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { useTheme } from '../useTheme';

// จอของแอปออกแบบมาสำหรับมือถือ — บนจอกว้างวางเป็นคอลัมน์กลางหน้า · จอ Heads Up เล่นแนวนอนจึงกว้างกว่า
export const COLUMN_WIDTH = 480;
export const WIDE_COLUMN_WIDTH = 960;

export default function WebFrame({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  const wide = usePathname() === '/headsup';
  return (
    <View style={[styles.page, { backgroundColor: colors.bg }]}>
      <View
        testID="web-frame"
        style={[styles.column, { maxWidth: wide ? WIDE_COLUMN_WIDTH : COLUMN_WIDTH, borderColor: colors.line }]}
      >
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, alignItems: 'center' },
  column: { flex: 1, width: '100%', overflow: 'hidden', borderLeftWidth: 1, borderRightWidth: 1 },
});

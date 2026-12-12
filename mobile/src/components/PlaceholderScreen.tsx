import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Theme } from '../theme';
import { useThemedStyles } from '../useTheme';

type Props = { title: string; note?: string; children?: ReactNode };

// จอ placeholder ของโครงนำทาง (T-1203) — จอจริงทำในเฟส 20–21 (จอกลุ่ม A/B) · ลบไฟล์นี้เมื่อไม่มีจอไหนใช้แล้ว
export function PlaceholderScreen({ title, note, children }: Props) {
  const insets = useSafeAreaInsets();
  const styles = useThemedStyles(makeStyles);
  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }]}
    >
      <Text accessibilityRole="header" style={styles.title}>
        {title}
      </Text>
      <Text style={styles.note}>{note ?? 'placeholder — จอจริงยังไม่ได้ทำ'}</Text>
      {children}
    </ScrollView>
  );
}

const makeStyles = ({ colors: c }: Theme) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: c.bg },
    content: { paddingHorizontal: 20, gap: 12 },
    title: { color: c.ink, fontSize: 24, fontWeight: '600' },
    note: { color: c.muted, fontSize: 14 },
  });

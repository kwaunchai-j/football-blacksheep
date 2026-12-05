import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BG_BASE, INK, INK_MUTED } from '../theme';

type Props = { title: string; note?: string; children?: ReactNode };

// จอ placeholder ของโครงนำทาง (T-1203) — จอจริงทำในเฟส 20–21 (จอกลุ่ม A/B) · ลบไฟล์นี้เมื่อไม่มีจอไหนใช้แล้ว
export function PlaceholderScreen({ title, note, children }: Props) {
  const insets = useSafeAreaInsets();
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

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: BG_BASE },
  content: { paddingHorizontal: 20, gap: 12 },
  title: { color: INK, fontSize: 24, fontWeight: '600' },
  note: { color: INK_MUTED, fontSize: 14 },
});

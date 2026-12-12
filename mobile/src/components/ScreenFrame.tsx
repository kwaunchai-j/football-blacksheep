import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Theme } from '../theme';
import { useThemedStyles } from '../useTheme';

// กรอบจอของชุดจอ POC (T-2804 · `uxui/redesign-v2.html`): แถบบนติดบน · เนื้อหากลางเลื่อนได้ (จอยาว/ฟอนต์ใหญ่/ชื่อยาว) · แถบล่างติดล่างพร้อมเส้นคั่น (ปุ่มหลักไม่หลุดจอ)
// แป้นพิมพ์ไม่บังช่องกรอก (iOS padding · Android ใช้ resize ของระบบ) · เว้น safe area บน/ล่าง
export default function ScreenFrame({ top, foot, children, gap = 14 }: { top?: ReactNode; foot?: ReactNode; children?: ReactNode; gap?: number }) {
  const insets = useSafeAreaInsets();
  const styles = useThemedStyles(makeStyles);
  return (
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={{ paddingTop: insets.top + 4 }}>{top ?? null}</View>
      <ScrollView style={styles.scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.body, { gap }]}>
        {children}
      </ScrollView>
      {foot ? <View style={[styles.foot, { paddingBottom: insets.bottom + 18 }]}>{foot}</View> : <View style={{ height: insets.bottom }} />}
    </KeyboardAvoidingView>
  );
}

const makeStyles = ({ colors: c }: Theme) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: c.bg },
    scroll: { flex: 1 },
    body: { paddingHorizontal: 16, paddingBottom: 14, flexGrow: 1 },
    foot: { paddingHorizontal: 16, paddingTop: 10, gap: 8, borderTopWidth: 1, borderTopColor: c.line },
  });

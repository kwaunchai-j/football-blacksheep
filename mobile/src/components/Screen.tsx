import type { ReactNode } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Theme } from '../theme';
import { useThemedStyles } from '../useTheme';

// กรอบจอทั่วไป: พื้นตามธีม · เว้นขอบ safe area · เลื่อนได้ (จอเล็ก/ฟอนต์ใหญ่) · แป้นพิมพ์ไม่บังช่องกรอก (padding ทั้งสองแพลตฟอร์ม — Android แบบ edge-to-edge ระบบไม่ย่อจอให้เองแล้ว)
// `bare` (T-2803): ไม่เว้นข้างและไม่ใส่ช่องว่างระหว่างลูก — จอที่วางส่วนต่าง ๆ เต็มความกว้างเอง (หน้าแรก · Login) · ยังเว้น safe area บน/ล่าง และดันเนื้อหาให้เต็มความสูง (flexGrow)
export default function Screen({ children, bare = false }: { children: ReactNode; bare?: boolean }) {
  const insets = useSafeAreaInsets();
  const styles = useThemedStyles(makeStyles);
  return (
    <KeyboardAvoidingView style={styles.root} behavior="padding">
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[bare ? styles.contentBare : styles.content, bare ? { paddingTop: insets.top + 8, paddingBottom: insets.bottom } : { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }]}
      >
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const makeStyles = ({ colors: c }: Theme) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: c.bg },
    content: { paddingHorizontal: 20, gap: 16, flexGrow: 1 },
    contentBare: { flexGrow: 1 },
  });

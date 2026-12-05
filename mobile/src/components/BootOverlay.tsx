import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { BG_BASE, INK, INK_MUTED } from '../theme';
import Button from './Button';

// ทับทั้งจอระหว่างรอ session/ข้อมูลผู้ใช้ตอนเปิดแอป — กันเห็นหน้า login กะพริบทั้งที่มี token · โหลดข้อมูลผู้ใช้ไม่ได้ = ปุ่มลองใหม่/ออกจากระบบ
export default function BootOverlay({ error, onRetry, onSignOut }: { error: string | null; onRetry: () => void; onSignOut: () => void }) {
  return (
    <View testID="boot-overlay" style={styles.root} accessibilityViewIsModal importantForAccessibility="yes">
      {error ? (
        <>
          <Text testID="boot-error" accessibilityRole="alert" style={styles.text}>
            {error}
          </Text>
          <Button testID="boot-retry" label="ลองใหม่" onPress={onRetry} style={styles.button} />
          <Button testID="boot-signout" label="ออกจากระบบ" variant="text" onPress={onSignOut} style={styles.button} />
        </>
      ) : (
        <>
          <ActivityIndicator color={INK} />
          <Text style={styles.muted}>กำลังโหลด…</Text>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: BG_BASE, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24 },
  text: { color: INK, fontSize: 16, textAlign: 'center' },
  muted: { color: INK_MUTED, fontSize: 14 },
  button: { alignSelf: 'stretch' },
});

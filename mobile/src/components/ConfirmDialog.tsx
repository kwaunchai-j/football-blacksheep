import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { BORDER, DANGER, INK, INK_MUTED, SURFACE } from '../theme';
import Button from './Button';

// กล่องยืนยัน (ออกจากห้อง · ส่งรายงาน) — Modal ของ RN ในธีมมืดของแอป · ปุ่มยืนยันสีแดงเมื่อเป็นการกระทำที่ย้อนไม่ได้
export type ConfirmDialogProps = {
  visible: boolean;
  title: string;
  message?: string;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  testID?: string;
};

export default function ConfirmDialog({ visible, title, message, confirmLabel, cancelLabel = 'ยกเลิก', destructive = false, onConfirm, onCancel, testID }: ConfirmDialogProps) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel} statusBarTranslucent>
      <Pressable style={styles.backdrop} onPress={onCancel} accessibilityLabel={cancelLabel} testID={testID ? `${testID}-backdrop` : undefined}>
        {/* กดในกล่องไม่ปิด */}
        <Pressable style={styles.card} accessible={false} onPress={() => undefined} testID={testID}>
          <View accessibilityRole="alert" style={styles.body}>
            <Text accessibilityRole="header" style={styles.title}>
              {title}
            </Text>
            {message ? <Text style={styles.message}>{message}</Text> : null}
          </View>
          <View style={styles.actions}>
            <Button label={cancelLabel} variant="secondary" onPress={onCancel} testID={testID ? `${testID}-cancel` : undefined} />
            <Button
              label={confirmLabel}
              onPress={onConfirm}
              style={destructive ? styles.destructive : undefined}
              testID={testID ? `${testID}-confirm` : undefined}
            />
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  card: { width: '100%', maxWidth: 420, backgroundColor: SURFACE, borderRadius: 18, borderWidth: 1, borderColor: BORDER, padding: 20, gap: 18 },
  body: { gap: 8 },
  title: { color: INK, fontSize: 18, fontWeight: '600' },
  message: { color: INK_MUTED, fontSize: 14, lineHeight: 20 },
  actions: { gap: 10 },
  destructive: { backgroundColor: DANGER },
});

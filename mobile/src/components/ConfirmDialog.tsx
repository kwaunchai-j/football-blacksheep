import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { SHAPE, type Theme } from '../theme';
import { useThemedStyles } from '../useTheme';
import Button from './Button';

// กล่องยืนยัน (ออกจากห้อง · ส่งรายงาน · จบเกม) ตามฉบับอนุมัติ (`.dlg` ใน `uxui/redesign-v2.html`): แผงเต็มความกว้างมีแถบหัวหนา 6 (ฟ้า · แดงเมื่อเป็นการกระทำที่ย้อนไม่ได้) ปุ่มซ้อนกัน ยกเลิกก่อนยืนยัน
// Modal ของ RN · ฉากมัวใช้ token scrim · ปุ่มยืนยันสีแดงเมื่อ destructive (ไม่สื่อด้วยสีอย่างเดียว — ชื่อปุ่มบอกการกระทำ)
export type ConfirmDialogProps = {
  visible: boolean;
  title: string;
  message?: string;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
  /** กำลังทำตามที่ยืนยัน: ปุ่มยืนยันหมุน ปุ่มยกเลิกปิด */
  busy?: boolean;
  busyLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
  testID?: string;
};

export default function ConfirmDialog({ visible, title, message, confirmLabel, cancelLabel = 'ยกเลิก', destructive = false, busy = false, busyLabel, onConfirm, onCancel, testID }: ConfirmDialogProps) {
  const styles = useThemedStyles(makeStyles);
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel} statusBarTranslucent>
      <Pressable style={styles.backdrop} onPress={onCancel} accessibilityLabel={cancelLabel} testID={testID ? `${testID}-backdrop` : undefined}>
        {/* กดในกล่องไม่ปิด */}
        <Pressable style={[styles.card, destructive && styles.cardDanger]} accessible={false} onPress={() => undefined} testID={testID}>
          <View accessibilityRole="alert" style={styles.body}>
            <Text accessibilityRole="header" style={styles.title}>
              {title}
            </Text>
            {message ? <Text style={styles.message}>{message}</Text> : null}
          </View>
          <View style={styles.actions}>
            <Button compact label={cancelLabel} variant="secondary" disabled={busy} onPress={onCancel} testID={testID ? `${testID}-cancel` : undefined} />
            <Button
              compact
              label={confirmLabel}
              onPress={onConfirm}
              busy={busy}
              busyLabel={busyLabel}
              tone={destructive ? 'danger' : 'default'}
              testID={testID ? `${testID}-confirm` : undefined}
            />
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const makeStyles = ({ colors: c, fonts: f }: Theme) =>
  StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: c.scrim, alignItems: 'center', justifyContent: 'center', padding: 24 },
    card: { width: '100%', maxWidth: 420, backgroundColor: c.surface, borderTopWidth: 6, borderTopColor: c.primary, borderRadius: SHAPE.radius, paddingVertical: 18, paddingHorizontal: 16, gap: 14 },
    cardDanger: { borderTopColor: c.danger },
    body: { gap: 8 },
    title: { color: c.ink, fontFamily: f.displayBold, fontSize: 21, lineHeight: 28 },
    message: { color: c.muted, fontFamily: f.body, fontSize: 13.5, lineHeight: 20 },
    actions: { gap: 8 },
  });

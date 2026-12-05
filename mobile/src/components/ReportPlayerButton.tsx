import { useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';

import { useGameActions } from '../game/gameContexts';
import { DANGER, INK_MUTED } from '../theme';
import ConfirmDialog from './ConfirmDialog';

// ปุ่มรายงานผู้เล่น (T-2104 · MD-5 · MD-11 · R-13) — guest กดได้ · ส่ง `reportPlayer { reportedId }` ด้วย pid ของผู้ถูกรายงานเท่านั้น (ไม่ส่ง id บัญชี/ชื่อ/ข้อความ)
// ผลที่ผู้เล่นเห็นมาจาก server ทั้งหมด: `playerReported.message` (สำเร็จ) หรือ `gameError.message` (เช่น เกินเพดานต่อห้อง · UQ-27) — แอปไม่ใส่ตัวเลข/หน่วยของเพดานเอง
// ข้อความต้องไม่สัญญาว่าจะมีการลงโทษ: รายงานเป็น log ให้ทีมงานดู ไม่มีผลอัตโนมัติ (R-13)
export default function ReportPlayerButton({ playerId, nickname }: { playerId: string; nickname: string }) {
  const { reportPlayer } = useGameActions();
  const [confirming, setConfirming] = useState(false);
  return (
    <>
      <Pressable
        testID={`report-${playerId}`}
        accessibilityRole="button"
        accessibilityLabel={`รายงาน ${nickname}`}
        hitSlop={8}
        onPress={() => setConfirming(true)}
        style={styles.btn}
      >
        <Text style={styles.label}>รายงาน</Text>
      </Pressable>
      <ConfirmDialog
        testID="report-dialog"
        visible={confirming}
        destructive
        title={`รายงาน ${nickname}?`}
        message="คำใบ้ล่าสุดของผู้เล่นคนนี้ในห้องนี้จะถูกส่งให้ทีมงานดู · การรายงานไม่มีผลอัตโนมัติ ทีมงานเป็นคนตรวจเอง"
        confirmLabel="ส่งรายงาน"
        onCancel={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false);
          reportPlayer(playerId);
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  btn: { minHeight: 44, minWidth: 48, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  label: { color: INK_MUTED, fontSize: 12, textDecorationLine: 'underline', textDecorationColor: DANGER },
});

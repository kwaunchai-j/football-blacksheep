// ลิงก์ "บล็อก" คู่กับ "รายงาน" (F-18 ST-6 · ST-15 · BL-1 · UX-66) — ส่ง `blockPlayer { targetId }` ด้วย pid เท่านั้น
// กล่องยืนยันปุ่มสีฟ้า (ไม่ใช่แดง — ย้อนกลับได้ที่โปรไฟล์) · ระหว่างรอ server ปุ่มหมุน · สำเร็จ/ไม่สำเร็จบอกที่แถบแจ้งเตือน (store)
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';

import { useGameActions, useGameState } from '../game/gameContexts';
import type { Theme } from '../theme';
import { useThemedStyles } from '../useTheme';
import ConfirmDialog from './ConfirmDialog';

export const BLOCK_DIALOG_MESSAGE =
  'ชื่อ รูป กรอบ และคำใบ้ของเขาจะถูกซ่อน (แตะเพื่อดูได้) · ไม่จับคู่กันในการสุ่มหาผู้เล่นอีก · เขาไม่รู้ว่าถูกบล็อก · ยกเลิกได้ที่โปรไฟล์';

export default function BlockPlayerButton({ playerId, nickname }: { playerId: string; nickname: string }) {
  const { blockPlayer } = useGameActions();
  const { blocking, connected } = useGameState();
  const styles = useThemedStyles(makeStyles);
  const [confirming, setConfirming] = useState(false);
  const busy = blocking === playerId;
  // server ตอบแล้ว (หรือหมดเวลารอ) = ปิดกล่อง
  const wasBusy = useRef(false);
  useEffect(() => {
    if (wasBusy.current && !busy) setConfirming(false);
    wasBusy.current = busy;
  }, [busy]);

  return (
    <>
      <Pressable
        testID={`block-${playerId}`}
        accessibilityRole="button"
        accessibilityLabel={`บล็อก ${nickname}`}
        onPress={() => setConfirming(true)}
        style={styles.btn}
      >
        <Text style={styles.label}>บล็อก</Text>
      </Pressable>
      <ConfirmDialog
        testID="block-dialog"
        visible={confirming}
        title={`บล็อก ${nickname}?`}
        message={BLOCK_DIALOG_MESSAGE}
        confirmLabel="บล็อก"
        busy={busy}
        busyLabel="กำลังบล็อก…"
        onCancel={() => {
          if (!busy) setConfirming(false);
        }}
        onConfirm={() => {
          blockPlayer(playerId);
          if (!connected) setConfirming(false); // ไม่ได้ส่ง — ข้อความอยู่ที่แถบแจ้งเตือน
        }}
      />
    </>
  );
}

const makeStyles = ({ colors: c, fonts: f }: Theme) =>
  StyleSheet.create({
    btn: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
    label: { color: c.muted, fontFamily: f.body, fontSize: 12, lineHeight: 18, textDecorationLine: 'underline', textDecorationColor: c.primary },
  });

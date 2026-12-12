import { useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';

import { useGameActions } from '../game/gameContexts';
import type { Theme } from '../theme';
import { useThemedStyles } from '../useTheme';
import ConfirmDialog from './ConfirmDialog';

// ปุ่มรายงานผู้เล่น (T-2104 · MD-5 · MD-11 · R-13) — guest กดได้ · ส่ง `reportPlayer { reportedId }` ด้วย pid ของผู้ถูกรายงานเท่านั้น (ไม่ส่ง id บัญชี/ชื่อ/ข้อความ)
// ผลที่ผู้เล่นเห็นมาจาก server ทั้งหมด: `playerReported.message` (สำเร็จ) หรือ `gameError.message` (เช่น เกินเพดานต่อห้อง · UQ-27) — แอปไม่ใส่ตัวเลข/หน่วยของเพดานเอง
// ข้อความต้องไม่สัญญาว่าจะมีการลงโทษ: รายงานเป็น log ให้ทีมงานดู ไม่มีผลอัตโนมัติ (R-13)
// ถ้อยคำเดียวกันทุกจอ (ห้องรอและจอใบ้คำ): ผู้ใช้ตัดสิน 2026-12-12 "ใช้ข้อความใหม่ทุกจอ" (#92 · UX-12) — ข้อความตรงกับข้อมูลที่ server เก็บจริง (ชื่อ + รหัสห้อง + คำใบ้ที่เขาพิมพ์)
export default function ReportPlayerButton({ playerId, nickname }: { playerId: string; nickname: string }) {
  const { reportPlayer } = useGameActions();
  const styles = useThemedStyles(makeStyles);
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
        message="ชื่อของผู้เล่นคนนี้และรหัสห้องจะถูกส่งให้ทีมงานดู รวมคำใบ้ที่เขาพิมพ์ไว้ในห้องนี้ (ถ้ามี) · การรายงานไม่มีผลอัตโนมัติ ทีมงานเป็นคนตรวจเอง"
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

const makeStyles = ({ colors: c, fonts: f }: Theme) =>
  StyleSheet.create({
    btn: { minHeight: 44, minWidth: 48, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
    label: { color: c.muted, fontFamily: f.body, fontSize: 12, lineHeight: 18, textDecorationLine: 'underline', textDecorationColor: c.danger },
  });

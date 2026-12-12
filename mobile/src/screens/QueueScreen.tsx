import { useEffect } from 'react';
import { BackHandler, StyleSheet, Text, View } from 'react-native';

import Button from '../components/Button';
import FieldOrb from '../components/FieldOrb';
import Screen from '../components/Screen';
import { useFeatures } from '../features/useFeatures';
import { useGameActions, useGameState } from '../game/gameContexts';
import type { Services } from '../services';
import type { Theme } from '../theme';
import { useThemedStyles } from '../useTheme';
import { useReduceMotion } from '../useReduceMotion';

// หน้ารอคิวสุ่มมาตรฐานแบบฟรี (T-2107 · F-11 · MM-2 · MM-3 · MM-16 · RM-5)
// - รอและยกเลิกได้ตลอด · guest และสมาชิกเข้าได้ · เจอคู่แล้ว server พาเข้าห้องและเริ่มเกมเอง (matchFound → route ตามสถานะ) หน้านี้ไม่ต้องทำอะไรต่อ
// - หน้าตาตามฉบับอนุมัติ 2026-12-08 (T-2804 · `uxui/redesign-v2.html` จอ "รอสุ่มผู้เล่น" · UX-33): วงกลมกลางสนามแบบหน้าโหลด มีตัวเลข "รอ/ต้องการ" ตัวใหญ่กลางวง · ส่วนโค้งหมุน (ลดการเคลื่อนไหว = นิ่ง) · ปุ่มยกเลิกติดล่าง
// - ตัวเลข "รอ/ต้องการ" มาจาก server ล้วน (queueUpdate) — ยังไม่ได้รับก็ไม่เดา
// - beta: ไม่แสดงราคา ยอดเหรียญ หรือข้อความเหรียญไม่พอที่ใดเลย · ไม่มีคิว Hard
// - ถ้าโหมด full เปิด queueFee (server ส่ง entryCoins > 0) แสดงเพียงบรรทัดบอกค่าเข้า/หักตอนเกมเริ่มจริง (MM-3) — จอเต็มของคิวที่มีราคา = T-2103 หลัง MVP
export default function QueueScreen({ services }: { services: Pick<Services, 'features'> }) {
  const styles = useThemedStyles(makeStyles);
  const reduceMotion = useReduceMotion();
  const { queue } = useGameState();
  const { leaveQueue } = useGameActions();
  const { features } = useFeatures(services.features);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      leaveQueue(); // รอคิวฟรี ยกเลิกได้เลย ไม่ต้องถามยืนยัน
      return true;
    });
    return () => sub.remove();
  }, [leaveQueue]);

  const showFee = features.queueFee && (queue?.entryCoins ?? 0) > 0;

  return (
    <Screen bare>
      <View style={styles.center}>
        <FieldOrb spin={!reduceMotion} patchPadding={{ vertical: 6, horizontal: 16 }}>
          {queue ? (
            <Text testID="queue-progress" accessibilityLiveRegion="polite" accessibilityLabel={`รอแล้ว ${queue.waiting} จาก ${queue.needed} คน`} style={styles.count}>
              {queue.waiting}/{queue.needed}
            </Text>
          ) : (
            <Text accessibilityElementsHidden importantForAccessibility="no" style={styles.count}>
              …
            </Text>
          )}
        </FieldOrb>
        <View accessibilityRole="progressbar" accessibilityLabel="กำลังหาผู้เล่น" accessibilityLiveRegion="polite" style={styles.status}>
          <Text accessibilityRole="header" style={styles.title}>
            กำลังหาผู้เล่น…
          </Text>
          {queue ? (
            <Text style={styles.body}>ครบ {queue.needed} คนเมื่อไรเกมเริ่มทันที (แกะดำ ระดับมาตรฐาน)</Text>
          ) : (
            <Text testID="queue-connecting" style={styles.body}>
              กำลังเข้าคิว...
            </Text>
          )}
          {showFee ? (
            <Text testID="queue-fee" style={styles.subtle}>
              ค่าเข้า {queue?.entryCoins} เหรียญ/คน จะถูกหักตอนเกมเริ่มจริงเท่านั้น — รอหรือยกเลิกไม่เสียอะไร
            </Text>
          ) : null}
        </View>
      </View>
      <View style={styles.actions}>
        <Button testID="leave-queue" label="ยกเลิกการรอ" variant="secondary" onPress={leaveQueue} />
      </View>
    </Screen>
  );
}

const makeStyles = ({ colors: c, fonts: f }: Theme) =>
  StyleSheet.create({
    center: { flex: 1, alignItems: 'center', paddingTop: 56, paddingHorizontal: 24 },
    count: { color: c.ink, fontFamily: f.displayBold, fontSize: 56, lineHeight: 72 },
    status: { marginTop: 36, alignItems: 'center', gap: 6 },
    title: { color: c.ink, fontFamily: f.displayBold, fontSize: 22, lineHeight: 30, textAlign: 'center' },
    body: { color: c.muted, fontFamily: f.body, fontSize: 14.5, lineHeight: 21, textAlign: 'center', maxWidth: 300 },
    subtle: { color: c.muted, fontFamily: f.body, fontSize: 12, lineHeight: 18, textAlign: 'center', maxWidth: 300 },
    actions: { paddingHorizontal: 20, paddingTop: 24, paddingBottom: 24 },
  });

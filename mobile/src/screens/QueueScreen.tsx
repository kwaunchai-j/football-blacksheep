import { useEffect } from 'react';
import { ActivityIndicator, BackHandler, StyleSheet, Text, View } from 'react-native';

import Button from '../components/Button';
import Screen from '../components/Screen';
import { useFeatures } from '../features/useFeatures';
import { useGameActions, useGameState } from '../game/gameContexts';
import type { Services } from '../services';
import { HIGHLIGHT, INK, INK_MUTED, INK_SUBTLE } from '../theme';

// หน้ารอคิวสุ่มมาตรฐานแบบฟรี (T-2107 · F-11 · MM-2 · MM-3 · MM-16 · RM-5)
// - รอและยกเลิกได้ตลอด · guest และสมาชิกเข้าได้ · เจอคู่แล้ว server พาเข้าห้องและเริ่มเกมเอง (matchFound → route ตามสถานะ) หน้านี้ไม่ต้องทำอะไรต่อ
// - ตัวเลข "รอ/ต้องการ" มาจาก server ล้วน (queueUpdate) — ยังไม่ได้รับก็ไม่เดา
// - beta: ไม่แสดงราคา ยอดเหรียญ หรือข้อความเหรียญไม่พอที่ใดเลย · ไม่มีคิว Hard
// - ถ้าโหมด full เปิด queueFee (server ส่ง entryCoins > 0) แสดงเพียงบรรทัดบอกค่าเข้า/หักตอนเกมเริ่มจริง (MM-3) — จอเต็มของคิวที่มีราคา = T-2103 หลัง MVP
export default function QueueScreen({ services }: { services: Pick<Services, 'features'> }) {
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
    <Screen>
      <View style={styles.center}>
        <ActivityIndicator size="large" color={HIGHLIGHT} accessibilityLabel="กำลังหาผู้เล่น" />
        <Text accessibilityRole="header" style={styles.title}>
          กำลังหาผู้เล่น…
        </Text>
        {queue ? (
          <>
            <Text testID="queue-progress" accessibilityLiveRegion="polite" style={styles.count}>
              {queue.waiting}/{queue.needed}
            </Text>
            <Text style={styles.body}>ครบ {queue.needed} คนเมื่อไรเกมเริ่มทันที (แกะดำ ระดับมาตรฐาน)</Text>
          </>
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
      <Button testID="leave-queue" label="ยกเลิกการรอ" variant="secondary" onPress={leaveQueue} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14 },
  title: { color: INK, fontSize: 26, fontWeight: '700' },
  count: { color: HIGHLIGHT, fontSize: 40, fontWeight: '700' },
  body: { color: INK_MUTED, fontSize: 15, textAlign: 'center' },
  subtle: { color: INK_SUBTLE, fontSize: 12, textAlign: 'center', lineHeight: 18 },
});

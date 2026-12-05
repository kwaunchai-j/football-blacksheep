import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { BORDER, DANGER, HIGHLIGHT, INK_MUTED, SUCCESS } from '../theme';

// นาฬิกานับถอยหลังแบบวงแหวน (ย้ายพฤติกรรมจาก client/src/components/CountdownRing.jsx) — สีไล่ เขียว → เหลือง → แดง ตามเวลาที่เหลือ
// วาดด้วย View ล้วน (ขีดเรียงเป็นวง) ไม่ใช้ react-native-svg เพื่อไม่เพิ่ม native package · ขีดที่สว่างลดลงตามเวลาที่เหลือ
// deadline = เวลา (ms epoch) ที่หมด ซึ่ง store คำนวณจากเวลารับ event + timeout ที่ server บอก — เป็นแค่ UI ไม่ใช่ตัวตัดสิน (MA-13)
export const RING_TICKS = 24;
export const RING_TICK_MS = 200;

export type CountdownRingProps = { deadline: number; totalMs: number; size?: number; label?: string | null; testID?: string };

export default function CountdownRing({ deadline, totalMs, size = 72, label = null, testID = 'countdown-ring' }: CountdownRingProps) {
  // เก็บ "เวลาปัจจุบัน" เป็น state แล้วคำนวณเวลาที่เหลือตอน render — พอ deadline เปลี่ยนค่าใหม่ถูกต้องทันที
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), RING_TICK_MS);
    return () => clearInterval(t);
  }, []);

  const remainingMs = Math.max(0, deadline - now);
  const percent = totalMs > 0 ? Math.max(0, Math.min(100, (remainingMs / totalMs) * 100)) : 0;
  const seconds = Math.ceil(remainingMs / 1000);
  const color = percent > 50 ? SUCCESS : percent > 20 ? HIGHLIGHT : DANGER;
  const lit = remainingMs > 0 && percent > 0 ? Math.max(1, Math.ceil((percent / 100) * RING_TICKS)) : 0;
  const tickW = Math.max(2, Math.round(size / 24));
  const tickH = Math.max(5, Math.round(size / 9));

  return (
    <View style={styles.wrap}>
      <View
        testID={testID}
        accessible
        accessibilityRole="timer"
        accessibilityLabel={`เหลือ ${seconds} วินาที`}
        accessibilityValue={{ min: 0, max: 100, now: Math.round(percent) }}
        style={{ width: size, height: size }}
      >
        {Array.from({ length: RING_TICKS }, (_, i) => (
          <View
            key={i}
            pointerEvents="none"
            style={[styles.tickBox, { width: size, height: size, transform: [{ rotate: `${(i * 360) / RING_TICKS}deg` }] }]}
          >
            <View testID={i < lit ? 'ring-tick-lit' : 'ring-tick-off'} style={{ width: tickW, height: tickH, borderRadius: tickW / 2, backgroundColor: i < lit ? color : BORDER }} />
          </View>
        ))}
        <View pointerEvents="none" style={styles.center}>
          <Text testID={`${testID}-seconds`} allowFontScaling={false} style={{ color, fontWeight: '700', fontSize: Math.round(size * 0.32) }}>
            {seconds}
          </Text>
        </View>
      </View>
      {label ? <Text style={styles.label}>{label}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', gap: 4 },
  tickBox: { position: 'absolute', top: 0, left: 0, alignItems: 'center' },
  center: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  label: { color: INK_MUTED, fontSize: 12 },
});


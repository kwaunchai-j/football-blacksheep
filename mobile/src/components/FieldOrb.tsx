import { useEffect, useState, type ReactNode } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';

import type { Theme } from '../theme';
import { useThemedStyles } from '../useTheme';

// วงกลมกลางสนามของจอโหลด/รอสุ่มผู้เล่น (UX-24 · UX-33): วงกลม + เส้นกลางสนามยาวเลยวงออกไปสองข้าง + ส่วนโค้งฟ้าหมุน 1.1 วินาทีต่อรอบ + แผ่นพื้นหลังหลังเนื้อหากลาง (ปิดเส้นไม่ให้ตัดตัวอักษร)
// spin=false (ลดการเคลื่อนไหว — MA-17) = ส่วนโค้งหยุดนิ่งที่ด้านบน · failed = วงแดง ไม่มีส่วนโค้ง
export const ORB_SIZE = 250;

export default function FieldOrb({ children, spin = true, failed = false, patchPadding = { vertical: 8, horizontal: 10 } }: { children: ReactNode; spin?: boolean; failed?: boolean; patchPadding?: { vertical: number; horizontal: number } }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.orb}>
      <View style={[styles.ring, failed && styles.ringFail]} />
      <View style={styles.half} />
      {failed ? null : <Arc spin={spin} />}
      <View style={[styles.patch, { paddingVertical: patchPadding.vertical, paddingHorizontal: patchPadding.horizontal }]}>{children}</View>
    </View>
  );
}

function Arc({ spin }: { spin: boolean }) {
  const styles = useThemedStyles(makeStyles);
  const [turn] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!spin) {
      turn.setValue(0);
      return undefined;
    }
    const loop = Animated.loop(Animated.timing(turn, { toValue: 1, duration: 1100, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [spin, turn]);
  const rotate = turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  return <Animated.View pointerEvents="none" style={[styles.arc, { transform: [{ rotate }] }]} />;
}

const makeStyles = ({ colors: c }: Theme) =>
  StyleSheet.create({
    orb: { width: ORB_SIZE, height: ORB_SIZE, alignItems: 'center', justifyContent: 'center' },
    ring: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: ORB_SIZE / 2, borderWidth: 3, borderColor: c.pitch },
    ringFail: { borderColor: c.danger },
    half: { position: 'absolute', left: -60, right: -60, top: ORB_SIZE / 2 - 1, height: 2, backgroundColor: c.pitch },
    arc: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: ORB_SIZE / 2, borderWidth: 5, borderColor: 'transparent', borderTopColor: c.primary },
    patch: { backgroundColor: c.bg },
  });

import { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, useWindowDimensions, View } from 'react-native';

import { useReduceMotion } from '../useReduceMotion';
import { useTheme } from '../useTheme';

// เอฟเฟกต์ฉลอง (B-807: ชาวบ้านชนะ — ยิงครั้งเดียวต่อผล) · ใช้ Animated ของ RN ล้วน ไม่เพิ่ม native package
// ไม่รับการแตะ (pointerEvents none) และไม่บังเนื้อหา · เป็นแค่ UI — ไม่มีผลต่อสถานะเกม
// เครื่องเปิด "ลดการเคลื่อนไหว" = ไม่โปรยเลย (MA-17 · #94) — ผลชนะสื่อด้วยข้อความบนจออยู่แล้ว ไม่พึ่งเอฟเฟกต์
const PIECES = 28;
const DURATION_MS = 1800;

type Piece = { x: number; delay: number; drift: number; color: string; size: number; spin: number };

function makePieces(colors: readonly string[]): Piece[] {
  return Array.from({ length: PIECES }, (_, i) => ({
    x: ((i * 37) % 100) / 100,
    delay: (i % 7) * 90,
    drift: ((i * 53) % 61) - 30,
    color: colors[i % colors.length],
    size: 6 + (i % 4) * 2,
    spin: 180 + ((i * 29) % 360),
  }));
}

export default function Confetti() {
  const { width, height } = useWindowDimensions();
  const { colors } = useTheme();
  const reduceMotion = useReduceMotion();
  const [progress] = useState(() => new Animated.Value(0));
  // กระดาษโปรยใช้ฟ้า/เหลือง/ขาว ตามธีม — ไม่ใช้เขียว (เขียวไว้บอกถูก/สำเร็จเท่านั้น · UX ผลรอบ)
  const [pieces] = useState(() => makePieces([colors.primary, colors.warn, colors.ink]));

  useEffect(() => {
    if (reduceMotion) return undefined;
    const anim = Animated.timing(progress, { toValue: 1, duration: DURATION_MS, easing: Easing.out(Easing.quad), useNativeDriver: true });
    anim.start();
    return () => anim.stop();
  }, [progress, reduceMotion]);

  if (reduceMotion) return null;
  return (
    <View testID="confetti" pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
      {pieces.map((p, i) => {
        const start = p.delay / (DURATION_MS + 700);
        return (
          <Animated.View
            key={i}
            style={{
              position: 'absolute',
              left: p.x * width,
              top: -20,
              width: p.size,
              height: p.size * 1.6,
              borderRadius: 2,
              backgroundColor: p.color,
              opacity: progress.interpolate({ inputRange: [0, start, 0.85, 1], outputRange: [0, 1, 1, 0], extrapolate: 'clamp' }),
              transform: [
                { translateY: progress.interpolate({ inputRange: [0, start, 1], outputRange: [0, 0, height * 0.8], extrapolate: 'clamp' }) },
                { translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [0, p.drift * 2] }) },
                { rotate: progress.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${p.spin}deg`] }) },
              ],
            }}
          />
        );
      })}
    </View>
  );
}

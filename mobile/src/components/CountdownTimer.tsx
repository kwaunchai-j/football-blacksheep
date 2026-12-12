import { useEffect, useState } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { SHAPE, type Theme } from '../theme';
import { useTheme, useThemedStyles } from '../useTheme';
import { plateFill } from './Plate';

// ตัวจับเวลาแบบ "กล่องตัวเลข + แถบ" ตามฉบับอนุมัติ (UX-31 · `.ck` + `.tbar` ใน `uxui/redesign-v2.html`) แทนวงแหวนเดิม
// สีไล่ ฟ้า → เหลือง → แดง ตามเวลาที่เหลือ (เกณฑ์เดิม: > 50% ฟ้า · > 20% เหลือง · ที่เหลือแดง — เขียวไว้บอกถูก/สำเร็จเท่านั้น — MA-17)
// ไม่มีอนิเมชันเลย (ตัวเลข/แถบเปลี่ยนค่าทุก 200 ms แบบไม่เคลื่อนไหวต่อเนื่อง) จึงเคารพ "ลดการเคลื่อนไหว" โดยไม่ต้องสลับโหมด · ไม่สื่อด้วยสีอย่างเดียว: มีตัวเลขวินาทีกับ accessibilityLabel เสมอ
// แยกเป็นสองชิ้นตามร่าง: กล่องตัวเลข (TimerBox · อยู่ในแถบบน) กับแถบ (TimerBar · เต็มความกว้างใต้แถบบน หรือใต้ข้อความของท้ายจอผลรอบ) · CountdownTimer = สองชิ้นซ้อนกัน (ใช้กับจอที่ร่างไม่ได้วาด เช่น "ฉันคือใคร")
// deadline = เวลา (ms epoch) ที่หมด ซึ่ง store คำนวณจากเวลารับ event + timeout ที่ server บอก — เป็นแค่ UI ไม่ใช่ตัวตัดสิน (MA-13)
export const TIMER_TICK_MS = 200;

/** วินาที → m:ss (42 → 0:42 · 90 → 1:30) */
export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// scheme: ไม่ใส่ = ฟ้า → เหลือง → แดง ตามสัดส่วน (เกมห้อง) · `{ dangerWithinSeconds }` = ฟ้าแล้วแดงเมื่อเหลือไม่เกินกี่วินาที ไม่มีช่วงเหลือง (ทายนักเตะบนหัว · UX-53 ตามที่อนุมัติ)
export type TimerScheme = { dangerWithinSeconds: number };

export type CountdownTimerProps = { deadline: number; totalMs: number; size?: number; label?: string | null; testID?: string };

/** เวลาที่เหลือ/เปอร์เซ็นต์/โทนสี จาก deadline (ms epoch) — เก็บ "เวลาปัจจุบัน" เป็น state แล้วคำนวณตอน render ให้ deadline ใหม่ถูกต้องทันที */
export function useCountdown(deadline: number, totalMs: number, scheme?: TimerScheme) {
  const { colors } = useTheme();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), TIMER_TICK_MS);
    return () => clearInterval(t);
  }, []);
  const remainingMs = Math.max(0, deadline - now);
  const percent = totalMs > 0 ? Math.max(0, Math.min(100, (remainingMs / totalMs) * 100)) : 0;
  const seconds = Math.ceil(remainingMs / 1000);
  const tone = scheme
    ? seconds <= scheme.dangerWithinSeconds
      ? ('bad' as const)
      : ('on' as const)
    : percent > 50
      ? ('on' as const)
      : percent > 20
        ? ('warn' as const)
        : ('bad' as const);
  const color = tone === 'on' ? colors.primary : tone === 'warn' ? colors.warn : colors.danger;
  return { seconds, percent, tone, color };
}

/** กล่องตัวเลขเอียง (`.ck`) — พื้นสีตามเวลาที่เหลือ ตัวเลขวินาที + accessibilityLabel บอก screen reader */
export function TimerBox({
  deadline,
  totalMs,
  size = 48,
  testID = 'countdown-timer',
  scheme,
  clock = false,
}: {
  deadline: number;
  totalMs: number;
  size?: number;
  testID?: string;
  scheme?: TimerScheme;
  /** แสดงเป็น m:ss (เช่น 0:42) แทนจำนวนวินาทีล้วน */
  clock?: boolean;
}) {
  const { colors, fonts } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { seconds, percent, tone } = useCountdown(deadline, totalMs, scheme);
  const boxW = Math.round(size * 1.45);
  const boxH = Math.max(36, size);
  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="timer"
      accessibilityLabel={`เหลือ ${seconds} วินาที`}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(percent) }}
      style={[styles.box, { width: boxW, height: boxH }]}
    >
      <View testID={`${testID}-box`} pointerEvents="none" style={[styles.boxFill, plateFill(colors, tone)]} />
      <Text testID={`${testID}-seconds`} allowFontScaling={false} style={{ color: colors.onPrimary, fontFamily: fonts.displayBold, fontSize: Math.round(boxH * 0.52), fontVariant: ['tabular-nums'] }}>
        {clock ? formatClock(seconds) : seconds}
      </Text>
    </View>
  );
}

/** แถบเอียง (`.tbar`) ยาวตามความกว้างที่ได้รับ — ลดลงตามเวลา · เป็นภาพประกอบ (ตัวเลข/ข้อความบอกเวลาอยู่ที่ TimerBox หรือข้อความข้างเคียง) */
export function TimerBar({
  deadline,
  totalMs,
  testID = 'countdown-timer-bar',
  style,
  scheme,
}: {
  deadline: number;
  totalMs: number;
  testID?: string;
  style?: StyleProp<ViewStyle>;
  scheme?: TimerScheme;
}) {
  const styles = useThemedStyles(makeStyles);
  const { percent, color } = useCountdown(deadline, totalMs, scheme);
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.track, style]}>
      <View testID={testID} style={{ width: `${percent}%`, height: '100%', backgroundColor: color }} />
    </View>
  );
}

export default function CountdownTimer({ deadline, totalMs, size = 48, label = null, testID = 'countdown-timer' }: CountdownTimerProps) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.wrap}>
      <View>
        <TimerBox deadline={deadline} totalMs={totalMs} size={size} testID={testID} />
        <TimerBar deadline={deadline} totalMs={totalMs} testID={`${testID}-bar`} style={styles.stackedBar} />
      </View>
      {label ? <Text style={styles.label}>{label}</Text> : null}
    </View>
  );
}

const makeStyles = ({ colors: c, fonts: f }: Theme) =>
  StyleSheet.create({
    wrap: { alignItems: 'center', gap: 4 },
    box: { alignItems: 'center', justifyContent: 'center' },
    boxFill: { position: 'absolute', top: 0, bottom: 0, left: 4, right: 4, borderRadius: SHAPE.radius, transform: [{ skewX: SHAPE.skew }] },
    track: { height: 6, backgroundColor: c.line, overflow: 'hidden', transform: [{ skewX: SHAPE.skew }] },
    stackedBar: { marginTop: 4, marginHorizontal: 4 },
    label: { color: c.muted, fontFamily: f.body, fontSize: 12 },
  });

import { useEffect, useState } from 'react';
import { Animated, Easing, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SHAPE, type Theme } from '../theme';
import { useThemedStyles } from '../useTheme';
import { useReduceMotion } from '../useReduceMotion';
import Button from './Button';
import FieldOrb from './FieldOrb';
import Logo from './LogoC';

// จอโหลดของแอป (T-2803 · UX-24 ฉบับแก้ 2026-12-06 · MA-17) — ทับทั้งจอระหว่างรอ session/ข้อมูลผู้ใช้ตอนเปิดแอป กันเห็นหน้า login กะพริบทั้งที่มี token
// ต่อจาก splash (src/splash.ts): splash ค้างจน JS อ่านธีม+session ในเครื่องเสร็จ แล้วจอนี้บอกว่ากำลังโหลดข้อมูลผู้เล่นจาก server
// สามสถานะตามฉบับอนุมัติ (ร่างในหน้า "หน้าโหลด"):
//   ปกติ  = "กำลังเรียกตัวลงสนาม" + ส่วนโค้งหมุนรอบโลโก้ + แถบวิ่งต่อเนื่อง "กำลังโหลดข้อมูล…" (ไม่มีเปอร์เซ็นต์ — ไม่มีข้อมูลจริงให้คำนวณ)
//   ช้า   = รอเกิน SLOW_AFTER_MS (8 วินาที — ตัวเลขเป็นข้อเสนอของ UX) → "ช้ากว่าปกตินิดนึง" + ปุ่มลองใหม่/ออกจากระบบ (ยังโหลดอยู่ต่อ)
//   ล้ม   = โหลดข้อมูลผู้ใช้ไม่ได้ (เครือข่าย/5xx — ไม่ล้าง session) → วงแดง แถบแดง "หยุดโหลดแล้ว" + ลองใหม่ (หลัก) / ออกจากระบบ
// ลดการเคลื่อนไหว (MA-17): ไม่หมุน/ไม่วิ่ง — ส่วนโค้งและแถบหยุดนิ่ง แต่ข้อความ "กำลังโหลดข้อมูล…" ยังบอกว่ากำลังโหลด
export const SLOW_AFTER_MS = 8000;
// ถ้อยคำของสถานะ "ช้า" — จอ login ใช้ชุดเดียวกัน (review.md #128)
export const SLOW_TITLE = 'ช้ากว่าปกตินิดนึง';
export const SLOW_DETAIL = 'ยังโหลดอยู่ ลองเช็กสัญญาณเน็ตดู';
export const RETRY_LABEL = 'ลองใหม่';
const GENERIC_ERROR = 'โหลดข้อมูลผู้ใช้ไม่สำเร็จ'; // ข้อความตั้งต้นของ userStore — ไม่ใช่เหตุผลเฉพาะ จึงใช้ข้อความอธิบายของจอแทน

type Props = { error: string | null; onRetry: () => void; onSignOut: () => void; slowAfterMs?: number };

// key เปลี่ยนเมื่อสลับ กำลังโหลด ↔ ล้ม — ตัวนับ "ช้า" เริ่มใหม่ทุกครั้ง (ลองใหม่แล้วต้องรอ 8 วินาทีใหม่ก่อนขึ้น "ช้า" อีก)
export default function BootOverlay(props: Props) {
  return <BootContent key={props.error === null ? 'loading' : 'error'} {...props} />;
}

function BootContent({ error, onRetry, onSignOut, slowAfterMs = SLOW_AFTER_MS }: Props) {
  const styles = useThemedStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    if (error) return undefined; // ล้มแล้วไม่ต้องนับ — แสดงสถานะล้มอยู่
    const t = setTimeout(() => setSlow(true), slowAfterMs);
    return () => clearTimeout(t);
  }, [error, slowAfterMs]);

  const failed = error !== null;
  const title = failed ? 'โหลดข้อมูลผู้เล่นไม่สำเร็จ' : slow ? SLOW_TITLE : 'กำลังเรียกตัวลงสนาม';
  const sub = failed ? (error !== GENERIC_ERROR ? error : 'เช็กอินเทอร์เน็ตแล้วลองใหม่') : slow ? SLOW_DETAIL : '';

  return (
    <ScrollView
      testID="boot-overlay"
      style={styles.root}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 56, paddingBottom: insets.bottom + 24 }]}
      accessibilityViewIsModal
      importantForAccessibility="yes"
      bounces={false}
    >
      <FieldOrb spin={!reduceMotion} failed={failed}>
        <Logo big />
      </FieldOrb>

      <View style={styles.status} accessibilityLiveRegion="polite">
        <Text testID={failed ? 'boot-error' : slow ? 'boot-slow' : 'boot-status'} accessibilityRole={failed ? 'alert' : undefined} style={[styles.title, failed && styles.titleFail]}>
          {title}
        </Text>
        {sub ? <Text style={styles.sub}>{sub}</Text> : null}
      </View>

      <View style={styles.load}>
        {failed ? <View style={[styles.track, styles.trackFail]} /> : <Track animate={!reduceMotion} />}
        <Text style={[styles.barLabel, failed && styles.titleFail]}>{failed ? '✕ หยุดโหลดแล้ว' : 'กำลังโหลดข้อมูล…'}</Text>
      </View>

      {/* ที่ว่างล่างจอสำรองไว้เสมอ (สูง ≥ 132) ปุ่มโผล่ตอนช้า/ล้มแล้วจอไม่ขยับ */}
      <View style={styles.actions}>
        {failed || slow ? (
          <>
            <Button testID="boot-retry" label={RETRY_LABEL} variant={failed ? 'primary' : 'secondary'} onPress={onRetry} />
            <Button testID="boot-signout" label="ออกจากระบบ" variant="text" onPress={onSignOut} />
          </>
        ) : null}
      </View>
    </ScrollView>
  );
}

// แถบวิ่งต่อเนื่องเอียง 10° เท่าปุ่ม (UX-30) — ช่วงสีฟ้ากว้าง 42% วิ่งซ้ายไปขวา 1.2 วินาที (ลดการเคลื่อนไหว = ช่วงสีฟ้านิ่งชิดซ้าย)
function Track({ animate }: { animate: boolean }) {
  const styles = useThemedStyles(makeStyles);
  const [slide] = useState(() => new Animated.Value(0));
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!animate) {
      slide.setValue(0);
      return undefined;
    }
    const loop = Animated.loop(Animated.timing(slide, { toValue: 1, duration: 1200, easing: Easing.inOut(Easing.ease), useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [animate, slide]);
  const translateX = slide.interpolate({ inputRange: [0, 1], outputRange: [-0.42 * width, width] });
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="กำลังโหลดข้อมูล"
      style={styles.track}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
    >
      <Animated.View style={[styles.segment, { width: width * 0.42, transform: [{ translateX: animate ? translateX : 0 }] }]} />
    </View>
  );
}

const makeStyles = ({ colors: c, fonts: f }: Theme) =>
  StyleSheet.create({
    root: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: c.bg },
    content: { flexGrow: 1, alignItems: 'center', paddingHorizontal: 24 },
    status: { marginTop: 36, alignItems: 'center' },
    title: { color: c.ink, fontFamily: f.displayBold, fontSize: 22, lineHeight: 30, textAlign: 'center' },
    titleFail: { color: c.danger },
    sub: { color: c.muted, fontFamily: f.body, fontSize: 14.5, lineHeight: 21, textAlign: 'center', marginTop: 6, maxWidth: 280 },
    load: { width: '100%', marginTop: 24, alignItems: 'center' },
    track: { alignSelf: 'stretch', height: 12, marginHorizontal: 6, backgroundColor: c.line, overflow: 'hidden', transform: [{ skewX: SHAPE.skew }] },
    trackFail: { backgroundColor: c.danger },
    segment: { position: 'absolute', top: 0, bottom: 0, left: 0, backgroundColor: c.primary },
    barLabel: { color: c.ink, fontFamily: f.displaySemiBold, fontSize: 16, lineHeight: 22, marginTop: 10, textAlign: 'center' },
    actions: { marginTop: 'auto', alignSelf: 'stretch', minHeight: 132, paddingTop: 24, gap: 8, justifyContent: 'flex-end' },
  });

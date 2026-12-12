import { StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import type { Theme } from '../theme';
import { useTheme, useThemedStyles } from '../useTheme';

// โลโก้ C "คนที่ไม่เหมือน" (UX-23 · T-2806: ผู้ใช้อนุมัติให้ใช้แบบร่าง C ช่วง POC — ยังไม่ได้ตรวจความซ้ำ/เครื่องหมายการค้า · โลโก้ตัวจริงมาก่อนรุ่นเต็ม)
// 5 แท่งเอียง แท่งที่ 4 สูงกว่าและเป็นสีฟ้า · วาดด้วย react-native-svg (MA-17) รูปทรงเดียวกับไฟล์ไอคอน/splash (assets/brand/export-brand.mjs)
// สี: แท่ง = ink · แท่งเด่น = primary ของธีมปัจจุบัน
const BARS = [0, 1, 2, 3, 4].map((i) => {
  const x = 2 + i * 9.4;
  const top = i === 3 ? 4 : 11;
  const h = i === 3 ? 40 : 26;
  return { d: `M${+(x + 5).toFixed(1)} ${top}h6.4l-5 ${h}h-6.4z`, accent: i === 3 };
});
const VIEW_W = 52;
const VIEW_H = 48;

export function LogoMark({ size = 32 }: { size?: number }) {
  const { colors } = useTheme();
  return (
    <Svg width={size} height={(size * VIEW_H) / VIEW_W} viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} accessible={false}>
      {BARS.map((b, i) => (
        <Path key={i} d={b.d} fill={b.accent ? colors.primary : colors.ink} />
      ))}
    </Svg>
  );
}

/** ป้ายโลโก้ — small: แท่ง 32 + ชื่อ 24 เรียงแนวนอน (หัวหน้าแรก/ตั้งชื่อ) · big: แท่ง 96 + ชื่อ 40 เรียงแนวตั้ง (หน้าโหลด/Login) */
export default function Logo({ big = false }: { big?: boolean }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View accessible accessibilityRole="image" accessibilityLabel="FUTDiva" style={big ? styles.big : styles.small}>
      <LogoMark size={big ? 96 : 32} />
      {/* ชื่อในโลโก้เป็นส่วนของรูป ไม่ขยายตามขนาดตัวอักษรของระบบ */}
      <Text allowFontScaling={false} style={big ? styles.wordBig : styles.wordSmall}>
        FUTDiva
      </Text>
    </View>
  );
}

const makeStyles = ({ colors: c, fonts: f }: Theme) =>
  StyleSheet.create({
    small: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    big: { alignItems: 'center', gap: 16 },
    wordSmall: { color: c.ink, fontFamily: f.displayBold, fontSize: 24, lineHeight: 30 },
    wordBig: { color: c.ink, fontFamily: f.displayBold, fontSize: 40, lineHeight: 48 },
  });

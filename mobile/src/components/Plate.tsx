import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewProps, type ViewStyle } from 'react-native';

import { SHAPE, type ThemeColors } from '../theme';
import { useTheme } from '../useTheme';

// แผ่นเอียง 10° ของแบบที่อนุมัติ (UX-22 · UX-30 · คลาส `.sl` ใน `uxui/redesign-v2.html`) — ชั้นพื้นหลังเอียง ตัวหนังสือที่วางทับตั้งตรง
// tone: surface = พื้นแผง · on = ฟ้าทึบ (ที่เลือกอยู่) · edge = กรอบเส้นขอบ control · line = พื้นแผง + กรอบฟ้า · ok/bad/warn = พื้นสถานะ (เขียวเฉพาะถูก/สำเร็จ)
// สีสถานะ/สีเน้นไม่สื่อด้วยสีอย่างเดียว — ผู้ใช้ต้องใส่เครื่องหมาย/ข้อความ (✓ ✕ "เลือกอยู่") คู่กันเสมอ
export type PlateTone = 'surface' | 'on' | 'edge' | 'line' | 'ok' | 'bad' | 'warn';

/** สีตัวหนังสือที่อ่านได้บนแผ่นโทนนั้น (≥ 4.5:1 ทั้งสองธีม — ตัวหนังสือบนพื้นทึบใช้ onPrimary ตามนิยาม token) */
export function plateInk(colors: ThemeColors, tone: PlateTone): string {
  return tone === 'on' || tone === 'ok' || tone === 'bad' || tone === 'warn' ? colors.onPrimary : colors.ink;
}

export function plateFill(colors: ThemeColors, tone: PlateTone): ViewStyle {
  switch (tone) {
    case 'on':
      return { backgroundColor: colors.primary, borderColor: colors.primary, borderWidth: 2 };
    case 'edge':
      return { backgroundColor: 'transparent', borderColor: colors.edge, borderWidth: 1.5 };
    case 'line':
      return { backgroundColor: colors.surface, borderColor: colors.primary, borderWidth: 2 };
    case 'ok':
      return { backgroundColor: colors.success, borderColor: colors.success, borderWidth: 2 };
    case 'bad':
      return { backgroundColor: colors.danger, borderColor: colors.danger, borderWidth: 2 };
    case 'warn':
      return { backgroundColor: colors.warn, borderColor: colors.warn, borderWidth: 2 };
    default:
      return { backgroundColor: colors.surface, borderColor: colors.surface, borderWidth: 2 };
  }
}

/** ชั้นพื้นหลังเอียงอย่างเดียว (วางเป็นลูกคนแรกของ Pressable/View ที่เป็น `position: relative`) — ไม่รับการกด */
export function PlateFill({ tone = 'surface', inset = 4 }: { tone?: PlateTone; inset?: number }) {
  const { colors } = useTheme();
  return <View pointerEvents="none" style={[styles.fill, { left: inset, right: inset }, plateFill(colors, tone)]} />;
}

type PlateProps = ViewProps & { tone?: PlateTone; inset?: number; style?: StyleProp<ViewStyle>; children?: ReactNode };

/** แผ่นเอียงพร้อมเนื้อหา — กรอบนอกเป็นสี่เหลี่ยม (พื้นที่กด/เลย์เอาต์) ส่วนพื้นหลังเอียงอยู่ด้านหลัง */
export default function Plate({ tone = 'surface', inset = 4, style, children, ...rest }: PlateProps) {
  return (
    <View {...rest} style={[styles.box, style]}>
      <PlateFill tone={tone} inset={inset} />
      {children}
    </View>
  );
}

/** ใส่ให้ TextInput ที่วางบน PlateFill เสมอ — บนเว็บ <input> ไม่ได้เป็น position: relative เอง แผ่นพื้นหลังจึงทับตัวหนังสือที่พิมพ์ · เส้นโฟกัสของเบราว์เซอร์ปิดเพราะกรอบแผ่นกับเคอร์เซอร์บอกแล้ว */
export const INPUT_ON_PLATE = { position: 'relative', outlineStyle: 'solid', outlineWidth: 0 } as const;

const styles = StyleSheet.create({
  box: { position: 'relative' },
  fill: { position: 'absolute', top: 0, bottom: 0, borderRadius: SHAPE.radius, transform: [{ skewX: SHAPE.skew }] },
});

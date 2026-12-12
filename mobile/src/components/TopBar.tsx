import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { SHAPE, type Theme } from '../theme';
import { useThemedStyles } from '../useTheme';
import { PlateFill } from './Plate';

// แถบบนของจอที่ไม่ใช่หน้าแรก (UX-33 · คลาส `.mb` ใน `uxui/redesign-v2.html`): ปุ่มลูกศรกลับ/ออก + ชื่อจอ + บรรทัดรอง + ส่วนขวา (เช่นตัวจับเวลา)
// ปุ่มลูกศรเป็นแผ่นเอียงกรอบ edge พื้นที่กดสูง ≥ 44 · ต้องมี label บอก screen reader (ลูกศรอย่างเดียวไม่บอกว่าไปไหน)

export function BackButton({ label, onPress, testID }: { label: string; onPress: () => void; testID?: string }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} hitSlop={4} onPress={onPress} style={styles.back}>
      <PlateFill tone="edge" />
      <Text allowFontScaling={false} style={styles.arrow}>
        ←
      </Text>
    </Pressable>
  );
}

type TopBarProps = {
  title: string;
  subtitle?: string;
  /** ปุ่มทางซ้าย (BackButton หรือ LeaveRoomButton) */
  back?: ReactNode;
  /** ส่วนขวาของแถบ (ตัวจับเวลา) */
  right?: ReactNode;
  titleTestID?: string;
  subtitleTestID?: string;
};

export default function TopBar({ title, subtitle, back, right, titleTestID, subtitleTestID }: TopBarProps) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.bar}>
      {back ?? null}
      <View style={styles.titleBox}>
        <Text testID={titleTestID} accessibilityRole="header" style={styles.title}>
          {title}
        </Text>
        {subtitle ? (
          <Text testID={subtitleTestID} style={styles.subtitle}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right ?? null}
    </View>
  );
}

const makeStyles = ({ colors: c, fonts: f }: Theme) =>
  StyleSheet.create({
    bar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 2, paddingBottom: 8, paddingHorizontal: 10 },
    back: { width: 48, height: SHAPE.minTouch, alignItems: 'center', justifyContent: 'center' },
    arrow: { color: c.ink, fontFamily: f.displayBold, fontSize: 22, lineHeight: 28 },
    titleBox: { flex: 1, minWidth: 0 },
    title: { color: c.ink, fontFamily: f.displayBold, fontSize: 19, lineHeight: 26 },
    subtitle: { color: c.muted, fontFamily: f.body, fontSize: 12.5, lineHeight: 18 },
  });

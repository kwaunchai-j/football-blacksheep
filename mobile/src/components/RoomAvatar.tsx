// อวาตาร์ในจอห้อง: คนที่บล็อก = วงกลมกลาง (ไม่มีตัวอักษร ไม่มีกรอบ) · ยังรอรายชื่อที่บล็อก = วงกลมโครงรอ (F-18 UX-67)
import { StyleSheet, View } from 'react-native';

import type { Who } from '../game/useRoomNames';
import type { Theme } from '../theme';
import { useThemedStyles } from '../useTheme';
import PlayerAvatar, { type PlayerAvatarProps } from './PlayerAvatar';

export default function RoomAvatar({ who, size = 40, ...avatar }: PlayerAvatarProps & { who: Who }) {
  const styles = useThemedStyles(makeStyles);
  const circle = { width: size, height: size, borderRadius: size / 2 };
  if (who.pending) return <View testID="avatar-pending" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[circle, styles.pending]} />;
  if (who.covered) {
    const ring = Math.round(size * 0.56);
    return (
      <View testID="avatar-hidden" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[circle, styles.hidden]}>
        <View style={[styles.ring, { width: ring, height: ring, borderRadius: ring / 2 }]} />
        <View style={[styles.slash, { width: ring }]} />
      </View>
    );
  }
  return <PlayerAvatar {...avatar} name={who.name} size={size} />;
}

/** แถบโครงรอแทนชื่อ — ใช้ตอนยังไม่รู้ว่าบล็อกคนนี้ไว้ไหม */
export function NameBar({ width = 96 }: { width?: number }) {
  const styles = useThemedStyles(makeStyles);
  return <View testID="name-pending" accessible accessibilityLabel="กำลังตรวจรายชื่อที่คุณบล็อก" style={[styles.bar, { width }]} />;
}

const makeStyles = ({ colors: c }: Theme) =>
  StyleSheet.create({
    pending: { backgroundColor: c.line },
    hidden: { backgroundColor: c.surface, borderWidth: 2, borderColor: c.edge, alignItems: 'center', justifyContent: 'center' },
    ring: { borderWidth: 2, borderColor: c.muted },
    slash: { position: 'absolute', height: 2, backgroundColor: c.muted, transform: [{ rotate: '45deg' }] },
    bar: { height: 14, marginVertical: 4, borderRadius: 3, backgroundColor: c.line },
  });

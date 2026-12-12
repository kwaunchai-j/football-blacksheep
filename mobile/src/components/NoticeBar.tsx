import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useGameActions, useGameState } from '../game/gameContexts';
import type { NoticeKind } from '../game/gameStore';
import type { Theme } from '../theme';
import { useTheme, useThemedStyles } from '../useTheme';
import Plate, { PlateFill, plateInk, type PlateTone } from './Plate';

export const NOTICE_MS = 5000;

// ชนิดแจ้งเตือน → แผ่นเอียงตามฉบับอนุมัติ (`.note-top` ใน `uxui/redesign-v2.html`): error แดง ✕ · success เขียว ✓ (เขียวเฉพาะสำเร็จ) · warning เหลือง · info กรอบฟ้า
// เครื่องหมาย ✕/✓ อยู่ใน Text แยก (ซ่อนจาก screen reader) — ข้อความ (testID notice-text) เป็นของ server/ระบบล้วน ๆ ไม่ปนเครื่องหมาย
const TONE: Record<NoticeKind, PlateTone> = { error: 'bad', warning: 'warn', info: 'line', success: 'ok' };
const MARK: Partial<Record<NoticeKind, string>> = { error: '✕', success: '✓' };

// ข้อความแจ้งจาก server/ระบบ (แทน message ของ antd บนเว็บ) — error ของ server แสดงตามที่ server ส่งมา (เช่น เพดานรายงานของห้อง)
// ลอยเหนือทุกจอ · กดปิดได้ · หายเองหลัง NOTICE_MS · screen reader อ่านทันที (liveRegion) · แถบ "กำลังเชื่อมต่อใหม่" ค้างอยู่ตราบที่ socket หลุดระหว่างอยู่ในห้อง
export default function NoticeBar() {
  const { notice, connected, screen } = useGameState();
  const { dismissNotice } = useGameActions();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(dismissNotice, NOTICE_MS);
    return () => clearTimeout(t);
  }, [notice, dismissNotice]);

  const reconnecting = !connected && screen !== 'home';
  if (!notice && !reconnecting) return null;
  const tone = notice ? TONE[notice.kind] : 'line';
  const mark = notice ? MARK[notice.kind] : undefined;
  return (
    <View pointerEvents="box-none" style={[styles.wrap, { top: insets.top + 8 }]}>
      {reconnecting ? (
        <Plate tone="line" testID="reconnecting-banner" accessibilityLiveRegion="polite" style={styles.bar}>
          <Text style={[styles.text, { color: colors.ink }]}>ขาดการเชื่อมต่อ กำลังต่อใหม่...</Text>
        </Plate>
      ) : null}
      {notice ? (
        <Pressable
          testID="notice-bar"
          accessibilityRole="alert"
          accessibilityLiveRegion="assertive"
          accessibilityHint="แตะเพื่อปิด"
          onPress={dismissNotice}
          style={styles.bar}
        >
          <PlateFill tone={tone} />
          {mark ? (
            <Text accessibilityElementsHidden importantForAccessibility="no" style={[styles.mark, { color: plateInk(colors, tone) }]}>
              {mark}
            </Text>
          ) : null}
          <Text testID="notice-text" style={[styles.text, { color: plateInk(colors, tone) }]}>
            {notice.text}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const makeStyles = ({ fonts: f }: Theme) =>
  StyleSheet.create({
    wrap: { position: 'absolute', left: 10, right: 10, gap: 6, zIndex: 1000 },
    bar: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 20, paddingVertical: 10 },
    mark: { fontFamily: f.displayBold, fontSize: 15, lineHeight: 20 },
    text: { flex: 1, fontFamily: f.bodySemiBold, fontSize: 14, lineHeight: 20 },
  });

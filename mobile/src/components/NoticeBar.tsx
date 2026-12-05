import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useGameActions, useGameState } from '../game/gameContexts';
import { DANGER, HIGHLIGHT, INFO, INK, ON_SOLID, SUCCESS, SURFACE_ALT } from '../theme';
import type { NoticeKind } from '../game/gameStore';

export const NOTICE_MS = 5000;

const COLOR: Record<NoticeKind, string> = { error: DANGER, warning: HIGHLIGHT, info: INFO, success: SUCCESS };

// ข้อความแจ้งจาก server/ระบบ (แทน message ของ antd บนเว็บ) — error ของ server แสดงตามที่ server ส่งมา (เช่น เพดานรายงานของห้อง)
// ลอยเหนือทุกจอ · กดปิดได้ · หายเองหลัง NOTICE_MS · screen reader อ่านทันที (liveRegion) · แถบ "กำลังเชื่อมต่อใหม่" ค้างอยู่ตราบที่ socket หลุดระหว่างอยู่ในห้อง
export default function NoticeBar() {
  const { notice, connected, screen } = useGameState();
  const { dismissNotice } = useGameActions();
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(dismissNotice, NOTICE_MS);
    return () => clearTimeout(t);
  }, [notice, dismissNotice]);

  const reconnecting = !connected && screen !== 'home';
  if (!notice && !reconnecting) return null;
  return (
    <View pointerEvents="box-none" style={[styles.wrap, { top: insets.top + 8 }]}>
      {reconnecting ? (
        <View testID="reconnecting-banner" accessibilityLiveRegion="polite" style={[styles.bar, { backgroundColor: SURFACE_ALT }]}>
          <Text style={[styles.text, { color: INK }]}>ขาดการเชื่อมต่อ กำลังต่อใหม่...</Text>
        </View>
      ) : null}
      {notice ? (
        <Pressable
          testID="notice-bar"
          accessibilityRole="alert"
          accessibilityLiveRegion="assertive"
          accessibilityHint="แตะเพื่อปิด"
          onPress={dismissNotice}
          style={[styles.bar, { backgroundColor: COLOR[notice.kind] }]}
        >
          <Text testID="notice-text" style={styles.text}>
            {notice.text}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 12, right: 12, gap: 8, zIndex: 1000 },
  bar: { minHeight: 44, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, justifyContent: 'center' },
  text: { color: ON_SOLID, fontSize: 14, fontWeight: '600' },
});

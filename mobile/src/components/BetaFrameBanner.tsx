import { StyleSheet, Text, View } from 'react-native';

import type { AvatarInfo } from '../api/auth';
import { BETA_BANNER_SCREENS } from '../game/gameStore';
import { useGameState } from '../game/gameContexts';
import { frameAssetFor } from '../game/avatars';
import type { Theme } from '../theme';
import { useThemedStyles } from '../useTheme';
import PlayerAvatar from './PlayerAvatar';
import Plate from './Plate';

// แถบเล็ก "ได้กรอบ Beta Tester" (UX-59 · T-2723 · `.earn.mini` ใน `uxui/redesign-v2.html` สถานะ "ได้กรอบครั้งแรก"): แผ่นกรอบฟ้า + อวาตาร์ของผู้เล่นเองสวมกรอบที่ได้ + ข้อความเดียว
// ถ้อยคำตามแบบที่อนุมัติเท่านั้น (ไม่มีคำแนะนำให้ไปโปรไฟล์ — แบบของแถบนี้ไม่มี · guest ระบบใส่กรอบให้เองตาม RM-17 จึงไม่ต้องบอกอะไรเพิ่ม)
// คอมโพเนนต์นี้ (`BetaFrameBanner`) เป็นแผ่นล้วน ๆ ที่ T-2106 ใช้ซ้ำกับสรุปผล Heads Up ได้ · `BetaFrameNotice` ผูกกับ store ของห้องไว้ใช้บนจอผลเกมห้อง
export const BETA_BANNER_TEXT = 'ได้กรอบ Beta Tester';

export function BetaFrameBanner({
  name,
  avatar,
  frameCode,
  frameAssetUrl = null,
  testID = 'beta-frame-banner',
  text = BETA_BANNER_TEXT,
  hint,
}: {
  name?: string;
  avatar?: AvatarInfo | null;
  frameCode: string;
  frameAssetUrl?: string | null;
  testID?: string;
  /** ข้อความหัวแถบ — ค่าตั้งต้น "ได้กรอบ Beta Tester" · สรุปผล Heads Up ใช้ "คุณมีกรอบ Beta Tester แล้ว" เมื่อไม่ใช่ครั้งแรก (UX-56) */
  text?: string;
  /** บรรทัดรองใต้หัวแถบ (ของจอสรุป Heads Up: คำแนะนำไปเลือกกรอบ · ไม่ใส่ = แถบเล็กแบบเกมห้อง) */
  hint?: string;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <Plate tone="line" testID={testID} accessible accessibilityLabel={hint ? `${text} ${hint}` : text} accessibilityLiveRegion="polite" style={styles.bar}>
      <PlayerAvatar name={name} avatar={{ kind: avatar?.kind, ref: avatar?.ref ?? null, frameCode }} size={40} frameAssetUrl={frameAssetUrl} />
      <View style={styles.body}>
        <Text style={styles.text}>{text}</Text>
        {hint ? <Text style={styles.hint}>{hint}</Text> : null}
      </View>
    </Plate>
  );
}

/**
 * แถบที่ผูกกับ store: แสดงเมื่อมี `betaGrant` (event `betaFrameGranted` ที่ store ถือไว้) **และ** อยู่จอผลของเกมห้อง
 * — event มาก่อน/หลังจอผลก็ได้ผลเดียวกัน · ไม่มี event = ไม่มีแถบ · store ล้างเองเมื่อเริ่มเกมถัดไป/ออกห้อง/ต่อใหม่ไปจออื่น (ไม่ค้างข้ามเกม)
 */
export default function BetaFrameNotice({ assetUrls }: { assetUrls: ReadonlyMap<string, string | null> }) {
  const { betaGrant, screen, players, pid } = useGameState();
  if (!betaGrant || !BETA_BANNER_SCREENS.includes(screen)) return null;
  const me = players.find((p) => p.id === pid);
  return (
    <BetaFrameBanner
      name={me?.nickname}
      avatar={me?.avatar}
      frameCode={betaGrant.frameCode}
      frameAssetUrl={frameAssetFor(assetUrls, { frameCode: betaGrant.frameCode })}
    />
  );
}

const makeStyles = ({ fonts: f, colors: c }: Theme) =>
  StyleSheet.create({
    bar: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6, paddingHorizontal: 20 },
    body: { flex: 1, gap: 2 },
    hint: { color: c.muted, fontFamily: f.body, fontSize: 12.5, lineHeight: 18 },
    text: { color: c.ink, fontFamily: f.displayBold, fontSize: 15, lineHeight: 21 },
  });

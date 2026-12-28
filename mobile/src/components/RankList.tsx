import { StyleSheet, Text, View } from 'react-native';

import type { AvatarInfo } from '../api/auth';
import { frameAssetFor } from '../game/avatars';
import type { Who } from '../game/useRoomNames';
import { AVATAR_INK, MEDAL_COLORS, SHAPE, type Theme } from '../theme';
import { useTheme, useThemedStyles } from '../useTheme';
import PlayerAvatar from './PlayerAvatar';
import RoomAvatar, { NameBar } from './RoomAvatar';

// ตารางคะแนนในห้อง (ไม่ใช่ตารางคะแนนฤดูกาล — ช่วง beta ไม่มี §3.17) · แถวเรียงตามที่ server ส่งมา
// ฉบับอนุมัติ (`.rows` ใน `uxui/redesign-v2.html`): แถวเป็นเส้นคั่นไม่ใช่การ์ด · เลขอันดับเป็นแผ่นเอียง (1–3 ทอง/เงิน/ทองแดง) · แถวของตัวเองมีพื้นแผง + แถบฟ้าด้านซ้าย + ป้าย "(คุณ)" ใน label
export type RankRow = { nickname: string; points: number; delta?: string; avatar?: AvatarInfo };

export default function RankList({
  rows,
  unit = '',
  highlightName = null,
  assetUrls,
  testID = 'rank-list',
  who,
}: {
  rows: RankRow[];
  unit?: string;
  highlightName?: string | null;
  assetUrls?: ReadonlyMap<string, string | null>;
  testID?: string;
  /** ในห้อง: ชื่อที่ต้องแสดง (คนที่บล็อกถูกซ่อน · F-18) */
  who?: (nickname: string) => Who;
}) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  return (
    <View testID={testID}>
      {rows.map((row, i) => {
        const me = row.nickname === highlightName;
        const medal = MEDAL_COLORS[i];
        const w = who?.(row.nickname);
        const name = w ? (w.pending ? 'กำลังตรวจรายชื่อที่คุณบล็อก' : w.name) : row.nickname;
        const frameAssetUrl = assetUrls ? frameAssetFor(assetUrls, row.avatar) : null;
        return (
          <View
            key={`${row.nickname}-${i}`}
            testID={`rank-row-${i}`}
            accessible
            accessibilityLabel={`อันดับ ${i + 1} ${name} ${row.points}${unit ? ` ${unit}` : ''}${row.delta ? ` ${row.delta}` : ''}${me ? ' (คุณ)' : ''}`}
            style={[styles.row, me && styles.me]}
          >
            <View style={styles.placeBox}>
              <View style={[styles.place, { backgroundColor: medal ?? colors.surface }]} />
              <Text style={[styles.placeText, { color: medal ? AVATAR_INK : colors.ink }]}>{i + 1}</Text>
            </View>
            {w ? (
              <RoomAvatar who={w} avatar={row.avatar ?? undefined} size={30} frameAssetUrl={frameAssetUrl} />
            ) : (
              <PlayerAvatar name={row.nickname} avatar={row.avatar ?? undefined} size={30} frameAssetUrl={frameAssetUrl} />
            )}
            {w?.pending ? (
              <View style={styles.pendingName}>
                <NameBar />
              </View>
            ) : (
              <Text numberOfLines={w?.blocked ? 2 : 1} style={styles.name}>
                {w ? w.name : row.nickname}
              </Text>
            )}
            {row.delta ? <Text style={styles.delta}>{row.delta}</Text> : null}
            <Text style={styles.points}>
              {row.points}
              {unit ? <Text style={styles.unit}> {unit}</Text> : null}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

const makeStyles = ({ colors: c, fonts: f }: Theme) =>
  StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, paddingVertical: 6, paddingHorizontal: 4, borderBottomWidth: 1, borderBottomColor: c.line },
    me: { backgroundColor: c.surface, borderLeftWidth: 4, borderLeftColor: c.primary },
    placeBox: { width: 34, height: 28, alignItems: 'center', justifyContent: 'center' },
    place: { position: 'absolute', top: 0, bottom: 0, left: 2, right: 2, borderRadius: SHAPE.radius, transform: [{ skewX: SHAPE.skew }] },
    placeText: { fontFamily: f.displayBold, fontSize: 14, lineHeight: 20 },
    name: { flex: 1, minWidth: 0, color: c.ink, fontFamily: f.bodySemiBold, fontSize: 15, lineHeight: 22 },
    pendingName: { flex: 1, minWidth: 0 },
    delta: { color: c.success, fontFamily: f.displayBold, fontSize: 13, lineHeight: 18 },
    points: { color: c.ink, fontFamily: f.displayBold, fontSize: 18, lineHeight: 24, minWidth: 40, textAlign: 'right' },
    unit: { color: c.muted, fontFamily: f.body, fontSize: 11.5 },
  });

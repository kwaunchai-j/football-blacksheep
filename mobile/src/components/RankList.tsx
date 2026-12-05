import { StyleSheet, Text, View } from 'react-native';

import type { AvatarInfo } from '../api/auth';
import { frameAssetFor } from '../game/avatars';
import { BORDER, HIGHLIGHT, INK, INK_MUTED, ON_SOLID, SUCCESS, SURFACE, SURFACE_ALT } from '../theme';
import PlayerAvatar from './PlayerAvatar';

// ตารางคะแนนในห้อง (ไม่ใช่ตารางคะแนนฤดูกาล — ช่วง beta ไม่มี §3.17) · แถวเรียงตามที่ server ส่งมา · เน้นแถวของตัวเอง
export type RankRow = { nickname: string; points: number; delta?: string; avatar?: AvatarInfo };

const MEDAL = [HIGHLIGHT, INK_MUTED, '#b07a52'];

export default function RankList({
  rows,
  unit = '',
  highlightName = null,
  assetUrls,
  testID = 'rank-list',
}: {
  rows: RankRow[];
  unit?: string;
  highlightName?: string | null;
  assetUrls?: ReadonlyMap<string, string | null>;
  testID?: string;
}) {
  return (
    <View testID={testID} style={styles.list}>
      {rows.map((row, i) => {
        const me = row.nickname === highlightName;
        return (
          <View
            key={`${row.nickname}-${i}`}
            testID={`rank-row-${i}`}
            accessible
            accessibilityLabel={`อันดับ ${i + 1} ${row.nickname} ${row.points}${unit ? ` ${unit}` : ''}${row.delta ? ` ${row.delta}` : ''}${me ? ' (คุณ)' : ''}`}
            style={[styles.row, me && styles.me]}
          >
            <View style={[styles.place, { backgroundColor: MEDAL[i] ?? SURFACE_ALT }]}>
              <Text style={{ color: i < 3 ? ON_SOLID : INK, fontWeight: '700', fontSize: 13 }}>{i + 1}</Text>
            </View>
            <PlayerAvatar name={row.nickname} avatar={row.avatar ?? undefined} size={30} frameAssetUrl={assetUrls ? frameAssetFor(assetUrls, row.avatar) : null} />
            <Text numberOfLines={1} style={styles.name}>
              {row.nickname}
            </Text>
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

const styles = StyleSheet.create({
  list: { gap: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingHorizontal: 12, borderRadius: 14, backgroundColor: SURFACE, borderWidth: 1, borderColor: 'transparent' },
  me: { backgroundColor: SURFACE_ALT, borderColor: BORDER },
  place: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  name: { flex: 1, color: INK, fontSize: 15, fontWeight: '500' },
  delta: { color: SUCCESS, fontSize: 13, fontWeight: '500' },
  points: { color: INK, fontSize: 16, fontWeight: '600', minWidth: 40, textAlign: 'right' },
  unit: { color: INK_MUTED, fontSize: 12, fontWeight: '400' },
});

import { StyleSheet, Text, View } from 'react-native';

import type { AvatarInfo } from '../api/auth';
import GameScreen from '../components/GameScreen';
import RankList from '../components/RankList';
import ReadyFooter from '../components/ReadyFooter';
import RoomAvatar from '../components/RoomAvatar';
import RoomResync from '../components/RoomResync';
import SectionTitle from '../components/SectionTitle';
import { useFrameCatalogMap } from '../frames/catalog';
import { frameAssetFor } from '../game/avatars';
import { useGameState } from '../game/gameContexts';
import type { ReadyState } from '../game/gameStore';
import { useRoomNames } from '../game/useRoomNames';
import type { Services } from '../services';
import { SHAPE, type Theme } from '../theme';
import { useTheme, useThemedStyles } from '../useTheme';

// จอเฉลยของโหมดใครคือใคร (T-2101 · B-815) — ตัวตนของทุกคน (ทายถูก/ไม่ถูก) · คะแนนสะสมในห้อง · พร้อม/นับถอยหลัง/จบเกมเหมือนจอผลแกะดำ
type Reveal = { pid: string; nickname: string; avatar?: AvatarInfo; entity: { nameTh: string } | null; guessedCorrectly: boolean };

export default function WhoamiRevealScreen({ services }: { services: Pick<Services, 'frames'> }) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const { whoamiReveal, players, pid } = useGameState();
  const assetUrls = useFrameCatalogMap(services.frames);
  const { who } = useRoomNames();
  if (!whoamiReveal) return <RoomResync screen="whoamiReveal" />;

  const me = players.find((p) => p.id === pid)?.nickname ?? null;
  const reveals: Reveal[] = whoamiReveal.reveals ?? [];

  return (
    <GameScreen>
      <View style={styles.hero}>
        <Text accessibilityRole="header" style={styles.title}>
          เฉลยตัวตนทุกคน!
        </Text>
      </View>

      <View style={{ gap: 8 }}>
        <SectionTitle>ตัวตนของทุกคน</SectionTitle>
        {reveals.map((r) => (
          <View key={r.pid ?? r.nickname} testID={`reveal-${r.pid}`} style={[styles.row, r.nickname === me && { backgroundColor: colors.pitch }]}>
            <RoomAvatar who={who(r.pid, r.nickname)} avatar={r.avatar} size={36} frameAssetUrl={frameAssetFor(assetUrls, r.avatar)} />
            <View style={{ flex: 1 }}>
              <Text numberOfLines={1} style={styles.name}>
                {who(r.pid, r.nickname).name}
              </Text>
              <Text style={styles.entity}>{r.entity ? r.entity.nameTh : '?'}</Text>
            </View>
            <Text testID={`guessed-${r.pid}`} accessibilityLabel={r.guessedCorrectly ? 'ทายถูก' : 'ทายไม่ถูก'} style={{ color: r.guessedCorrectly ? colors.success : colors.danger, fontSize: 18 }}>
              {r.guessedCorrectly ? '✓' : '✕'}
            </Text>
          </View>
        ))}
      </View>

      <View style={{ gap: 8 }}>
        <SectionTitle>คะแนนสะสมในห้องนี้</SectionTitle>
        <RankList rows={whoamiReveal.scoreboard ?? []} unit="แต้ม" highlightName={me} assetUrls={assetUrls} who={(name) => who(null, name)} />
      </View>

      <ReadyFooter ready={whoamiReveal as ReadyState} />
    </GameScreen>
  );
}

const makeStyles = ({ colors: c }: Theme) =>
  StyleSheet.create({
    hero: { alignItems: 'center', paddingVertical: 8 },
    title: { color: c.danger, fontSize: 28, fontWeight: '700', textAlign: 'center' },
    row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 10, borderRadius: SHAPE.radius, backgroundColor: c.surface },
    name: { color: c.ink, fontSize: 15, fontWeight: '600' },
    entity: { color: c.muted, fontSize: 13 },
  });

import { StyleSheet, Text, View } from 'react-native';

import Confetti from '../components/Confetti';
import GameScreen from '../components/GameScreen';
import PlayerAvatar from '../components/PlayerAvatar';
import RankList, { type RankRow } from '../components/RankList';
import ReadyFooter from '../components/ReadyFooter';
import SectionTitle from '../components/SectionTitle';
import { useFrameCatalogMap } from '../frames/catalog';
import { frameAssetFor } from '../game/avatars';
import { useGameState } from '../game/gameContexts';
import type { ReadyState } from '../game/gameStore';
import type { Services } from '../services';
import { BORDER, DANGER, INK, INK_MUTED, SUCCESS, SURFACE, SURFACE_ALT } from '../theme';

// จอผลรอบของโหมดแกะดำ (T-2101 · B-807 B-808) — ผลทั้งหมดมาจาก roundResult ของ server (ไม่คำนวณเอง · MA-13)
// ไม่มี "เหรียญที่ได้" (B-817 ตกไป) และไม่มีตารางคะแนนฤดูกาล (§3.17) — มีแค่คะแนนสะสมในห้อง
const OUTCOME_META: Record<string, { title: string; sub: string; color: string }> = {
  villagers_win: { title: 'ชาวบ้านชนะ!', sub: 'จับแกะดำได้สำเร็จ', color: SUCCESS },
  blacksheep_win_survived: { title: 'แกะดำชนะ!', sub: 'ไม่มีใครจับได้', color: DANGER },
};

export default function ResultScreen({ services }: { services: Pick<Services, 'frames'> }) {
  const { result, players, pid } = useGameState();
  const assetUrls = useFrameCatalogMap(services.frames);

  // ยิงเอฟเฟกต์ครั้งเดียวต่อผล (B-807) — Confetti เล่นตอนติดตั้ง และ key คงที่ตลอดผลเดียว (deadline ตั้งตอนรับ roundResult · readyProgress ไม่เปลี่ยน)
  const villagersWon = result?.outcome === 'villagers_win';
  const resultKey = result ? `${result.outcome}|${result.blacksheepNickname}|${result.deadline}` : null;

  if (!result) return null;

  const meta = OUTCOME_META[result.outcome] ?? { title: String(result.outcome ?? ''), sub: '', color: SUCCESS };
  const pointsByName = new Map<string, number>((result.pointsAwarded ?? []).map((p: { nickname: string; points: number }) => [p.nickname, p.points]));
  const me = players.find((p) => p.id === pid)?.nickname ?? null;
  const rows: RankRow[] = (result.scoreboard ?? []).map((r: RankRow) => ({
    nickname: r.nickname,
    points: r.points,
    avatar: r.avatar,
    delta: pointsByName.get(r.nickname) ? `+${pointsByName.get(r.nickname)}` : '',
  }));
  const blacksheep = players.find((p) => p.nickname === result.blacksheepNickname);

  return (
    <>
      <GameScreen>
        <View style={styles.hero}>
          <Text testID="outcome-title" accessibilityRole="header" style={[styles.title, { color: meta.color }]}>
            {meta.title}
          </Text>
          <Text style={styles.sub}>{meta.sub}</Text>
          {result.eliminatedNickname ? (
            <Text testID="eliminated" style={styles.small}>
              ผู้เล่นที่ถูกโหวตออก: {result.eliminatedNickname}
            </Text>
          ) : null}
        </View>

        <View style={styles.card}>
          <View style={styles.sheepRow}>
            <PlayerAvatar name={result.blacksheepNickname} avatar={blacksheep?.avatar} size={48} frameAssetUrl={frameAssetFor(assetUrls, blacksheep?.avatar)} />
            <View style={{ flex: 1 }}>
              <Text style={styles.small}>แกะดำคือ</Text>
              <Text testID="blacksheep-name" style={styles.sheepName}>
                {result.blacksheepNickname}
              </Text>
            </View>
          </View>
          <View style={styles.words}>
            <View style={styles.wordBox}>
              <Text style={styles.small}>คำของชาวบ้าน</Text>
              <Text testID="majority-word" style={styles.word}>
                {result.majorityWord}
              </Text>
            </View>
            <View style={styles.wordBox}>
              <Text style={styles.small}>คำของแกะดำ</Text>
              <Text testID="blacksheep-word" style={styles.word}>
                {result.blacksheepWord}
              </Text>
            </View>
          </View>
        </View>

        <View style={{ gap: 8 }}>
          <SectionTitle>คะแนนสะสมในห้องนี้</SectionTitle>
          <RankList rows={rows} highlightName={me} assetUrls={assetUrls} />
        </View>

        <ReadyFooter ready={result as ReadyState} />
      </GameScreen>
      {villagersWon && resultKey ? <Confetti key={resultKey} /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', gap: 6, paddingVertical: 8 },
  title: { fontSize: 28, fontWeight: '700', textAlign: 'center' },
  sub: { color: INK_MUTED, fontSize: 15 },
  small: { color: INK_MUTED, fontSize: 12 },
  card: { backgroundColor: SURFACE, borderRadius: 18, borderWidth: 1, borderColor: BORDER, padding: 16, gap: 12 },
  sheepRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  sheepName: { color: INK, fontSize: 18, fontWeight: '600' },
  words: { flexDirection: 'row', gap: 8 },
  wordBox: { flex: 1, padding: 12, borderRadius: 12, backgroundColor: SURFACE_ALT, gap: 2 },
  word: { color: INK, fontSize: 15, fontWeight: '600' },
});

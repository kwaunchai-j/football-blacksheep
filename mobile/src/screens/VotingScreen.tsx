import { Pressable, StyleSheet, Text, View } from 'react-native';

import Button from '../components/Button';
import GameScreen from '../components/GameScreen';
import PlayerAvatar from '../components/PlayerAvatar';
import { useFrameCatalogMap } from '../frames/catalog';
import { frameAssetFor } from '../game/avatars';
import { useGameActions, useGameState } from '../game/gameContexts';
import type { Services } from '../services';
import { ACCENT, BORDER, HIGHLIGHT, INK, INK_MUTED, ON_SOLID, SURFACE } from '../theme';

// จอโหวตของโหมดแกะดำ (T-2101 · B-805) — เลือกคนที่ไม่ใช่ตัวเอง หรือ "ข้ามโหวตรอบนี้" · โหวตแล้วปิดปุ่มทั้งหมดและเน้นอันที่เลือก
// สถานะ optimistic: store ตั้ง votedFor ทันทีที่ส่งสำเร็จ (ส่งไม่ได้ตอนหลุดเชื่อมต่อ = ไม่ตั้ง + แจ้งเตือน) · ผลโหวตตัดสินที่ server (MA-13)
export default function VotingScreen({ services }: { services: Pick<Services, 'frames'> }) {
  const { voting, votedFor, pid } = useGameState();
  const { submitVote } = useGameActions();
  const assetUrls = useFrameCatalogMap(services.frames);
  if (!voting) return null;

  const hasVoted = votedFor !== null || voting.hasVoted;
  const choices = voting.players.filter((p) => p.id !== pid);
  // คำใบ้ของผู้เล่นแต่ละคนรวมเป็นบรรทัดเดียวใต้ชื่อ (ไม่รวมที่ข้าม) — ดึงด้วย id ของผู้ใบ้ ไม่ใช่ชื่อ (ชื่อซ้ำไม่ปนกัน)
  const cluesOf = (id: string) =>
    voting.clues
      .filter((c) => c.id === id && !c.skipped)
      .map((c) => c.clue)
      .join(' · ');

  return (
    <GameScreen>
      <View style={{ gap: 6 }}>
        <Text accessibilityRole="header" style={styles.title}>
          ใครคือแกะดำ?
        </Text>
        <Text style={styles.sub}>ดูจากคำใบ้ทั้งหมด แล้วโหวตว่าใครน่าจะเป็นแกะดำ (ข้ามได้ถ้ายังไม่แน่ใจ)</Text>
      </View>

      <View style={{ gap: 10 }}>
        {choices.map((p) => {
          const selected = votedFor === p.id;
          return (
            <Pressable
              key={p.id}
              testID={`vote-${p.id}`}
              accessibilityRole="button"
              accessibilityLabel={`โหวต ${p.nickname}`}
              accessibilityState={{ selected, disabled: hasVoted }}
              disabled={hasVoted}
              onPress={() => submitVote(p.id)}
              style={[styles.choice, selected && { borderColor: ACCENT }, hasVoted && !selected && { opacity: 0.55 }]}
            >
              <PlayerAvatar name={p.nickname} avatar={p.avatar} size={44} frameAssetUrl={frameAssetFor(assetUrls, p.avatar)} />
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={styles.name}>{p.nickname}</Text>
                <Text numberOfLines={1} style={styles.clues}>
                  {cluesOf(p.id) || '—'}
                </Text>
              </View>
              <View style={[styles.radio, selected && { borderColor: ACCENT, backgroundColor: ACCENT }]}>
                {selected ? <Text style={{ color: ON_SOLID, fontSize: 14, fontWeight: '700' }}>✓</Text> : null}
              </View>
            </Pressable>
          );
        })}
        <Text testID="votes-in" style={styles.progress}>
          โหวตแล้ว {voting.votesIn} จาก {voting.totalPlayers} คน
        </Text>
      </View>

      <View style={{ gap: 8 }}>
        <Button
          testID="vote-skip"
          label={votedFor === 'skip' ? 'ข้ามโหวตแล้ว' : 'ข้ามโหวตรอบนี้'}
          variant="secondary"
          disabled={hasVoted}
          onPress={() => submitVote('skip')}
          style={votedFor === 'skip' ? { borderColor: HIGHLIGHT } : undefined}
        />
        {hasVoted ? (
          <Text testID="vote-sent" accessibilityLiveRegion="polite" style={styles.sent}>
            ส่งโหวตแล้ว รอเพื่อนคนอื่น...
          </Text>
        ) : null}
      </View>
    </GameScreen>
  );
}

const styles = StyleSheet.create({
  title: { color: INK, fontSize: 26, fontWeight: '700' },
  sub: { color: INK_MUTED, fontSize: 14, lineHeight: 20 },
  choice: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 68, padding: 12, borderRadius: 18, backgroundColor: SURFACE, borderWidth: 2, borderColor: BORDER },
  name: { color: INK, fontSize: 16, fontWeight: '600' },
  clues: { color: INK_MUTED, fontSize: 13 },
  radio: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: BORDER, alignItems: 'center', justifyContent: 'center' },
  progress: { color: INK_MUTED, fontSize: 13, marginTop: 4 },
  sent: { color: INK_MUTED, fontSize: 12, textAlign: 'center' },
});

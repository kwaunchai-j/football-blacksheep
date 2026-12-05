import { StyleSheet, Text, View } from 'react-native';

import GameScreen from '../components/GameScreen';
import RankList from '../components/RankList';
import SectionTitle from '../components/SectionTitle';
import { useFrameCatalogMap } from '../frames/catalog';
import { useGameState } from '../game/gameContexts';
import type { Services } from '../services';
import { BORDER, DANGER, INK, INK_MUTED, INK_SUBTLE, ON_SOLID, SUCCESS, SURFACE, SURFACE_ALT } from '../theme';

// จอเฉลยของโหมดทายคำถาม (T-2101 · B-810) — เฉลย (A–D + ข้อความ) · ผลของตัวเอง · ผลทุกคนเรียงแต้ม · คะแนนสะสมในห้อง
// ข้อถัดไปเริ่มเอง (server ตั้งเวลา) — จอนี้ไม่มีปุ่ม · แต้ม/ถูกผิดทั้งหมดมาจาก quizQuestionReveal (MA-13)
type Result = { pid: string; nickname: string; correct: boolean; points: number };

export default function QuizRevealScreen({ services }: { services: Pick<Services, 'frames'> }) {
  const { quizReveal, players, pid } = useGameState();
  const assetUrls = useFrameCatalogMap(services.frames);
  if (!quizReveal) return null;

  const results: Result[] = [...((quizReveal.results ?? []) as Result[])].sort((a, b) => b.points - a.points);
  const me = players.find((p) => p.id === pid)?.nickname ?? null;
  const mine = results.find((r) => r.pid === pid);
  const correctKey: string = quizReveal.correctChoice ?? '';

  return (
    <GameScreen>
      <Text testID="reveal-header" style={styles.head}>
        ข้อ <Text style={styles.headStrong}>{(quizReveal.questionIndex ?? 0) + 1}</Text> / {quizReveal.totalQuestions} · เฉลย
      </Text>

      <View style={styles.card}>
        <Text style={styles.question}>{quizReveal.question}</Text>
        <View testID="correct-answer" style={styles.correct}>
          <View style={styles.tick}>
            <Text style={{ color: ON_SOLID, fontWeight: '700' }}>✓</Text>
          </View>
          <Text style={styles.correctText}>
            {correctKey.toUpperCase()} · {quizReveal.choices?.[correctKey]}
          </Text>
        </View>
        {mine ? (
          <View style={styles.mineRow}>
            <Text testID="my-result" style={[styles.mine, { color: mine.correct ? SUCCESS : DANGER }]}>
              {mine.correct ? 'คุณตอบถูก!' : 'คุณตอบผิดหรือไม่ได้ตอบ'}
            </Text>
            <Text testID="my-points" style={styles.mine}>
              {mine.correct ? `+${mine.points}` : '0'}
            </Text>
          </View>
        ) : null}
      </View>

      <View style={{ gap: 8 }}>
        <SectionTitle>ผลข้อนี้</SectionTitle>
        {results.map((r) => (
          <View key={r.pid ?? r.nickname} testID={`result-${r.pid}`} style={styles.row}>
            <Text accessibilityLabel={r.correct ? 'ถูก' : 'ผิด'} style={{ color: r.correct ? SUCCESS : DANGER, fontSize: 16 }}>
              {r.correct ? '✓' : '✕'}
            </Text>
            <Text numberOfLines={1} style={styles.rowName}>
              {r.nickname}
            </Text>
            <Text style={{ color: r.correct ? SUCCESS : INK_SUBTLE, fontSize: 14, fontWeight: '600' }}>{r.correct ? `+${r.points}` : '0'} แต้ม</Text>
          </View>
        ))}
      </View>

      <View style={{ gap: 8 }}>
        <SectionTitle>คะแนนสะสม</SectionTitle>
        <RankList rows={quizReveal.scoreboard ?? []} unit="แต้ม" highlightName={me} assetUrls={assetUrls} />
      </View>
    </GameScreen>
  );
}

const styles = StyleSheet.create({
  head: { color: INK_MUTED, fontSize: 14 },
  headStrong: { color: INK, fontWeight: '600' },
  card: { backgroundColor: SURFACE, borderRadius: 20, borderWidth: 1, borderColor: BORDER, padding: 18, gap: 12 },
  question: { color: INK_MUTED, fontSize: 14, lineHeight: 20 },
  correct: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 14, backgroundColor: SURFACE_ALT, borderWidth: 2, borderColor: SUCCESS },
  tick: { width: 32, height: 32, borderRadius: 10, backgroundColor: SUCCESS, alignItems: 'center', justifyContent: 'center' },
  correctText: { color: INK, fontSize: 18, fontWeight: '600', flex: 1 },
  mineRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  mine: { color: INK, fontSize: 15, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, paddingHorizontal: 12, borderRadius: 14, backgroundColor: SURFACE },
  rowName: { flex: 1, color: INK, fontSize: 15 },
});

import { StyleSheet, Text, View } from 'react-native';

import Plate, { plateInk } from '../components/Plate';
import { NameBar } from '../components/RoomAvatar';
import RankList from '../components/RankList';
import RoomFrame from '../components/RoomFrame';
import RoomResync from '../components/RoomResync';
import SectionTitle from '../components/SectionTitle';
import { useFrameCatalogMap } from '../frames/catalog';
import { useGameState } from '../game/gameContexts';
import { useRoomNames } from '../game/useRoomNames';
import type { Services } from '../services';
import type { Theme } from '../theme';
import { useTheme, useThemedStyles } from '../useTheme';

// จอเฉลยของโหมดทายคำถาม (T-2101 · B-810) — เฉลย (A–D + ข้อความ) · ผลของตัวเอง · ผลทุกคนเรียงแต้ม · คะแนนสะสมในห้อง
// หน้าตาตามฉบับอนุมัติ 2026-12-08 (T-2804 · `uxui/redesign-v2.html` จอ "เฉลย"): แถบบน "ข้อ n / N · เฉลย" · ตัวเลือกที่ถูกเป็นแผ่นเขียว (มี ✓ เฉลย) · ผลของเรา (ถูก ✓ เขียว · ผิด ✕ แดง — มีเครื่องหมายคู่เสมอ) · ผลของทุกคน · คะแนนสะสม
// ข้อถัดไปเริ่มเอง (server ตั้งเวลา) — จอนี้ไม่มีปุ่ม · แต้ม/ถูกผิดทั้งหมดมาจาก quizQuestionReveal (MA-13)
type Result = { pid: string; nickname: string; correct: boolean; points: number };

export default function QuizRevealScreen({ services }: { services: Pick<Services, 'frames'> }) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const { quizReveal, players, pid } = useGameState();
  const assetUrls = useFrameCatalogMap(services.frames);
  const { who } = useRoomNames();
  if (!quizReveal) return <RoomResync screen="quizReveal" />;

  const results: Result[] = [...((quizReveal.results ?? []) as Result[])].sort((a, b) => b.points - a.points);
  const me = players.find((p) => p.id === pid)?.nickname ?? null;
  const mine = results.find((r) => r.pid === pid);
  const correctKey: string = quizReveal.correctChoice ?? '';

  return (
    <RoomFrame title={`ข้อ ${(quizReveal.questionIndex ?? 0) + 1} / ${quizReveal.totalQuestions} · เฉลย`} titleTestID="reveal-header" subtitle="ข้อถัดไปเริ่มเอง" gap={14}>
      <Text style={styles.question}>{quizReveal.question}</Text>
      <Plate tone="ok" testID="correct-answer" style={styles.correct}>
        <Text style={[styles.key, { color: plateInk(colors, 'ok') }]}>{correctKey.toUpperCase()}</Text>
        <Text style={[styles.correctText, { color: plateInk(colors, 'ok') }]}>{quizReveal.choices?.[correctKey]}</Text>
        <Text style={[styles.correctMark, { color: plateInk(colors, 'ok') }]}>✓ เฉลย</Text>
      </Plate>

      {mine ? (
        <View style={styles.mineRow}>
          <View style={styles.mineResult}>
            <Text accessibilityElementsHidden importantForAccessibility="no" style={[styles.mine, { color: mine.correct ? colors.success : colors.danger }]}>
              {mine.correct ? '✓' : '✕'}
            </Text>
            <Text testID="my-result" style={[styles.mine, styles.mineText, { color: mine.correct ? colors.success : colors.danger }]}>
              {mine.correct ? 'คุณตอบถูก!' : 'คุณตอบผิดหรือไม่ได้ตอบ'}
            </Text>
          </View>
          <Text testID="my-points" style={[styles.mine, { color: mine.correct ? colors.success : colors.danger }]}>
            {mine.correct ? `+${mine.points}` : '0'}
          </Text>
        </View>
      ) : null}

      <View>
        <SectionTitle aside="แต้ม">ผลข้อนี้</SectionTitle>
        {results.map((r) => (
          <View key={r.pid ?? r.nickname} testID={`result-${r.pid}`} style={styles.row}>
            <Text accessibilityLabel={r.correct ? 'ถูก' : 'ผิด'} style={[styles.mark, { color: r.correct ? colors.success : colors.danger }]}>
              {r.correct ? '✓' : '✕'}
            </Text>
            {who(r.pid, r.nickname).pending ? (
              <View style={styles.pendingName}>
                <NameBar />
              </View>
            ) : (
              <Text numberOfLines={1} style={styles.rowName}>
                {who(r.pid, r.nickname).name}
              </Text>
            )}
            <Text style={[styles.rowPoints, { color: r.correct ? colors.success : colors.muted }]}>{r.correct ? `+${r.points}` : '0'}</Text>
          </View>
        ))}
      </View>

      <View>
        <SectionTitle>คะแนนสะสม</SectionTitle>
        <RankList rows={quizReveal.scoreboard ?? []} unit="แต้ม" highlightName={me} assetUrls={assetUrls} who={(name) => who(null, name)} />
      </View>
    </RoomFrame>
  );
}

const makeStyles = ({ colors: c, fonts: f }: Theme) =>
  StyleSheet.create({
    question: { color: c.ink, fontFamily: f.bodySemiBold, fontSize: 15, lineHeight: 22 },
    correct: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 62, paddingVertical: 8, paddingHorizontal: 18 },
    key: { width: 22, fontFamily: f.displayBold, fontSize: 22, lineHeight: 30 },
    correctText: { flex: 1, minWidth: 0, fontFamily: f.bodySemiBold, fontSize: 16, lineHeight: 23 },
    correctMark: { fontFamily: f.displayBold, fontSize: 14, lineHeight: 20 },
    mineRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
    mineResult: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
    mineText: { flex: 1 },
    mine: { fontFamily: f.displayBold, fontSize: 22, lineHeight: 30 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 40, paddingVertical: 4, paddingHorizontal: 4, borderBottomWidth: 1, borderBottomColor: c.line },
    mark: { width: 18, fontFamily: f.displayBold, fontSize: 15, lineHeight: 22 },
    rowName: { flex: 1, minWidth: 0, color: c.ink, fontFamily: f.bodySemiBold, fontSize: 15, lineHeight: 22 },
    pendingName: { flex: 1, minWidth: 0 },
    rowPoints: { fontFamily: f.displayBold, fontSize: 15, lineHeight: 22 },
  });

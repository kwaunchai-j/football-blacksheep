import { Pressable, StyleSheet, Text, View } from 'react-native';

import CountdownRing from '../components/CountdownRing';
import GameScreen from '../components/GameScreen';
import { useGameActions, useGameState } from '../game/gameContexts';
import { ACCENT, BORDER, INK, INK_MUTED, ON_SOLID, SUCCESS, SURFACE, SURFACE_ALT } from '../theme';

// จอคำถามของโหมดทายคำถาม (T-2101 · B-809) — ตัวเลือก A–D · เลือกแล้วล็อก (ตอบได้ครั้งเดียว: ปิดปุ่ม เน้นอันที่เลือก ที่เหลือจาง)
// ไม่มี logic ให้คะแนน/เฉลย (MA-13) — แต้มและเฉลยมาจาก server ที่จอเฉลย
const KEYS = ['a', 'b', 'c', 'd'] as const;

export default function QuestionScreen() {
  const { quiz } = useGameState();
  const { submitAnswer } = useGameActions();
  if (!quiz) return null;

  const hasAnswered = quiz.myAnswer !== null;

  return (
    <GameScreen right={<CountdownRing deadline={quiz.deadline} totalMs={quiz.timeoutMs} size={52} />}>
      <Text testID="question-header" style={styles.head}>
        ข้อ <Text style={styles.headStrong}>{quiz.questionIndex + 1}</Text> / {quiz.totalQuestions}
        {quiz.category ? ` · ${quiz.category}` : ''}
      </Text>

      <Text testID="question-text" accessibilityRole="header" style={styles.question}>
        {quiz.question}
      </Text>

      <View style={{ gap: 10 }}>
        {KEYS.map((key) => {
          const selected = quiz.myAnswer === key;
          return (
            <Pressable
              key={key}
              testID={`choice-${key}`}
              accessibilityRole="button"
              accessibilityLabel={`ตัวเลือก ${key.toUpperCase()} ${quiz.choices[key] ?? ''}`}
              accessibilityState={{ selected, disabled: hasAnswered }}
              disabled={hasAnswered}
              onPress={() => submitAnswer(key)}
              style={[styles.choice, selected && { borderColor: ACCENT, backgroundColor: SURFACE_ALT }, hasAnswered && !selected && { opacity: 0.5 }]}
            >
              <View style={[styles.badge, selected && { backgroundColor: ACCENT }]}>
                <Text style={{ color: selected ? ON_SOLID : INK_MUTED, fontSize: 15, fontWeight: '600' }}>{key.toUpperCase()}</Text>
              </View>
              <Text style={styles.choiceText}>{quiz.choices[key]}</Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.footer}>
        <Text testID="answers-in" style={styles.muted}>
          ตอบแล้ว {quiz.answersIn} จาก {quiz.totalPlayers} คน
        </Text>
        <Text testID="answer-hint" accessibilityLiveRegion="polite" style={[styles.hint, hasAnswered && { color: SUCCESS }]}>
          {hasAnswered ? 'ล็อกคำตอบแล้ว' : 'ยิ่งตอบเร็วยิ่งได้แต้มเยอะ'}
        </Text>
      </View>
    </GameScreen>
  );
}

const styles = StyleSheet.create({
  head: { color: INK_MUTED, fontSize: 14 },
  headStrong: { color: INK, fontWeight: '600' },
  question: { color: INK, fontSize: 24, fontWeight: '600', lineHeight: 34, paddingVertical: 8 },
  choice: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 60, padding: 12, borderRadius: 18, backgroundColor: SURFACE, borderWidth: 2, borderColor: BORDER },
  badge: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: SURFACE_ALT },
  choiceText: { flex: 1, color: INK, fontSize: 17, fontWeight: '500' },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  muted: { color: INK_MUTED, fontSize: 14, flex: 1 },
  hint: { color: INK_MUTED, fontSize: 13 },
});

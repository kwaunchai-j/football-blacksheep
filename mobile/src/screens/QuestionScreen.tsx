import { Pressable, StyleSheet, Text } from 'react-native';

import { PlateFill, plateInk } from '../components/Plate';
import RoomFrame from '../components/RoomFrame';
import RoomResync from '../components/RoomResync';
import { useGameActions, useGameState } from '../game/gameContexts';
import type { Theme } from '../theme';
import { useTheme, useThemedStyles } from '../useTheme';

// จอคำถามของโหมดทายคำถาม (T-2101 · B-809) — ตัวเลือก A–D · เลือกแล้วล็อก (ตอบได้ครั้งเดียว: ปิดปุ่ม เน้นอันที่เลือก ที่เหลือจาง)
// ไม่มี logic ให้คะแนน/เฉลย (MA-13) — แต้มและเฉลยมาจาก server ที่จอเฉลย
// หน้าตาตามฉบับอนุมัติ 2026-12-08 (T-2804 · `uxui/redesign-v2.html` จอ "คำถาม"): แถบบน "ข้อ n / N" + หมวด + ตัวจับเวลา (ฟ้า → เหลือง → แดง) · คำถามตัวใหญ่ · ตัวเลือกเป็นแผ่นเอียง (ที่เลือก = ฟ้าทึบ + ✓) · จำนวนที่ตอบแล้วติดล่าง
//   สถานะ: ยังไม่ตอบ · ล็อกคำตอบแล้ว (ที่เหลือจาง) · เวลาใกล้หมด (วงเปลี่ยนสี) · คำถาม/ตัวเลือกยาว (ขึ้นบรรทัดใหม่ ไม่ตัด)
const KEYS = ['a', 'b', 'c', 'd'] as const;

export default function QuestionScreen() {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const { quiz } = useGameState();
  const { submitAnswer } = useGameActions();
  if (!quiz) return <RoomResync screen="question" />;

  const hasAnswered = quiz.myAnswer !== null;
  const long = quiz.question.length > 60;

  return (
    <RoomFrame
      title={`ข้อ ${quiz.questionIndex + 1} / ${quiz.totalQuestions}`}
      titleTestID="question-header"
      subtitle={quiz.category || undefined}
      timer={{ deadline: quiz.deadline, totalMs: quiz.timeoutMs, size: 52 }}
      gap={10}
      foot={
        <>
          <Text testID="answers-in" style={styles.count}>
            ตอบแล้ว {quiz.answersIn} จาก {quiz.totalPlayers} คน
          </Text>
          <Text testID="answer-hint" accessibilityLiveRegion="polite" style={[styles.hint, hasAnswered && { color: colors.primary }]}>
            {hasAnswered ? 'ล็อกคำตอบแล้ว' : 'ยิ่งตอบเร็วยิ่งได้แต้มเยอะ'}
          </Text>
        </>
      }
    >
      <Text testID="question-text" accessibilityRole="header" style={[styles.question, long && styles.questionLong]}>
        {quiz.question}
      </Text>

      {KEYS.map((key) => {
        const selected = quiz.myAnswer === key;
        const tone = selected ? 'on' : 'surface';
        return (
          <Pressable
            key={key}
            testID={`choice-${key}`}
            accessibilityRole="button"
            accessibilityLabel={`ตัวเลือก ${key.toUpperCase()} ${quiz.choices[key] ?? ''}`}
            accessibilityState={{ selected, disabled: hasAnswered }}
            disabled={hasAnswered}
            onPress={() => submitAnswer(key)}
            style={[styles.choice, hasAnswered && !selected && styles.dim]}
          >
            <PlateFill tone={tone} />
            <Text style={[styles.key, { color: plateInk(colors, tone) }]}>{key.toUpperCase()}</Text>
            <Text style={[styles.choiceText, { color: plateInk(colors, tone) }]}>{quiz.choices[key]}</Text>
            {selected ? (
              <Text accessibilityElementsHidden importantForAccessibility="no" style={[styles.check, { color: plateInk(colors, tone) }]}>
                ✓
              </Text>
            ) : null}
          </Pressable>
        );
      })}
    </RoomFrame>
  );
}

const makeStyles = ({ colors: c, fonts: f }: Theme) =>
  StyleSheet.create({
    question: { color: c.ink, fontFamily: f.displayBold, fontSize: 24, lineHeight: 35, paddingTop: 6, paddingBottom: 10 },
    questionLong: { fontSize: 20, lineHeight: 29 },
    choice: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 62, paddingVertical: 8, paddingHorizontal: 18 },
    dim: { opacity: 0.5 },
    key: { width: 22, fontFamily: f.displayBold, fontSize: 22, lineHeight: 30 },
    choiceText: { flex: 1, minWidth: 0, fontFamily: f.bodySemiBold, fontSize: 16, lineHeight: 23 },
    check: { fontFamily: f.displayBold, fontSize: 18, lineHeight: 24 },
    count: { color: c.muted, fontFamily: f.body, fontSize: 13, lineHeight: 19, textAlign: 'center' },
    hint: { color: c.ink, fontFamily: f.displayBold, fontSize: 17, lineHeight: 24, textAlign: 'center' },
  });

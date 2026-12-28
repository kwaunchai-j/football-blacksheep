import { useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import Button from '../components/Button';
import CountdownTimer from '../components/CountdownTimer';
import GameScreen from '../components/GameScreen';
import GuessPicker, { type Entity } from '../components/GuessPicker';
import RoomResync from '../components/RoomResync';
import SectionTitle from '../components/SectionTitle';
import { useGameActions, useGameState } from '../game/gameContexts';
import { useRoomNames } from '../game/useRoomNames';
import { SHAPE, type Theme, type ThemeColors } from '../theme';
import { useTheme, useThemedStyles } from '../useTheme';

// จอตาเล่นของโหมดใครคือใคร (T-2101 · B-812…B-814) — เห็นตัวตนของคนอื่น (ของตัวเองซ่อน "?") · ถามคำถามใช่/ไม่ใช่กับคนถัดไป · ตอบเมื่อถูกถาม · ทายจากรายการ
// ใครถึงตาใคร/ใครถูกถาม/ใครทายถูกแล้ว ตัดสินที่ server (whoamiTurnUpdate) — แอปแค่เลือกสถานะที่จะแสดงจากข้อมูลนั้น (MA-13)
const ASK_MAX_LENGTH = 120;
const ANSWER_OPTIONS = [
  { label: 'ใช่', value: 'yes', color: 'success' },
  { label: 'ไม่ใช่', value: 'no', color: 'danger' },
  { label: 'ไม่แน่ใจ', value: 'unsure', color: 'warn' },
] as const;
const ANSWER_LABEL: Record<string, string> = { yes: 'ใช่', no: 'ไม่ใช่', unsure: 'ไม่แน่ใจ' };
const ANSWER_COLOR: Record<string, keyof ThemeColors> = { yes: 'success', no: 'danger', unsure: 'warn' };

type Other = { pid: string; nickname: string; entity: { nameTh: string } | null };
type LogRow = { askerNickname: string; targetNickname: string; question: string; answer: string };
type Pending = { askerNickname: string; targetId: string; targetNickname: string; question: string };

export default function WhoamiTurnScreen() {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const { whoami, pid } = useGameState();
  const { askQuestion, answerQuestion, submitGuess } = useGameActions();
  // หน้าเลือกตัวตนผูกกับ "ตา" ที่เปิด (turnSeq เพิ่มทุกครั้งที่ server ประกาศตาใหม่) — ตาเปลี่ยนไปจากเรา (หมดเวลา/ตอบแล้ว) = ปิดเอง ไม่ส่งคำทายนอกตา
  const [guessingTurn, setGuessingTurn] = useState<number | null>(null);
  const { who } = useRoomNames();
  // คนที่บล็อก (หรือยังไม่รู้ว่าบล็อกไว้ไหม) ไม่ถูกเอ่ยชื่อ (F-18)
  const shown = (nickname: string) => {
    const w = who(null, nickname ?? '');
    return w.pending ? 'ผู้เล่นคนอื่น' : w.name;
  };

  const myTurn = Boolean(whoami && whoami.currentTurnId === pid && !whoami.pendingQuestion);

  if (!whoami) return <RoomResync screen="whoamiTurn" />;

  const finished: string[] = whoami.finishedPids ?? [];
  const pending = (whoami.pendingQuestion ?? null) as Pending | null;
  const iAmAsked = pending !== null && pending.targetId === pid;
  const hasFinished = pid !== null && finished.includes(pid);
  const others: Other[] = whoami.others ?? [];
  const log: LogRow[] = whoami.questionLog ?? [];

  const status = (text: string) => (
    <Text testID="whoami-status" accessibilityLiveRegion="polite" style={styles.status}>
      {text}
    </Text>
  );

  let action;
  if (iAmAsked && pending) {
    action = (
      <View style={{ gap: 10 }}>
        <Text accessibilityLiveRegion="polite" style={styles.accent}>
          {shown(pending.askerNickname)} ถามคุณ
        </Text>
        <Text testID="pending-question" style={styles.pendingQ}>
          “{pending.question}”
        </Text>
        <Text style={styles.small}>ถามถึงตัวตนของ {shown(pending.askerNickname)} ที่คุณเห็นอยู่ ตอบตามจริงได้เลย</Text>
        <View style={styles.answers}>
          {ANSWER_OPTIONS.map((opt) => (
            <Button
              key={opt.value}
              testID={`answer-${opt.value}`}
              label={opt.label}
              variant="secondary"
              accent={colors[opt.color]}
              style={{ flex: 1 }}
              onPress={() => answerQuestion(opt.value)}
            />
          ))}
        </View>
      </View>
    );
  } else if (hasFinished) {
    action = status('คุณทายตัวตนตัวเองถูกแล้ว รอเพื่อนคนอื่นเล่นต่อ...');
  } else if (myTurn) {
    action = <AskPanel targetName={shown(whoami.nextTargetNickname)} onAsk={(q) => askQuestion(whoami.nextTargetId, q)} onGuess={() => setGuessingTurn(whoami.turnSeq)} />;
  } else if (pending) {
    action = status(`รอ ${shown(pending.targetNickname)} ตอบคำถามของ ${shown(pending.askerNickname)}...`);
  } else {
    action = status(`รอ ${shown(whoami.currentTurnNickname)} ถามหรือทาย...`);
  }

  return (
    <GameScreen right={<CountdownTimer deadline={whoami.deadline} totalMs={whoami.turnTimeoutMs} size={52} />}>
      <View style={styles.headRow}>
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.qBox}>
          <Text style={styles.qMark}>?</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text accessibilityRole="header" style={styles.title}>
            คุณคือใคร?
          </Text>
          <Text testID="turn-counter" style={styles.small}>
            ตาที่ {(whoami.turnsTaken ?? 0) + 1} / {whoami.maxTurns} · ถามคำถามที่ตอบได้ ใช่ / ไม่ใช่
          </Text>
        </View>
      </View>

      <View style={{ gap: 8 }}>
        <SectionTitle>ตัวตนของเพื่อนๆ (ของคุณถูกซ่อนไว้)</SectionTitle>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {others.map((o) => {
            const done = finished.includes(o.pid);
            return (
              <View key={o.pid} testID={`other-${o.pid}`} style={[styles.other, done && { borderColor: colors.success }]}>
                <Text numberOfLines={1} style={styles.small}>
                  {shown(o.nickname)}
                </Text>
                <Text style={styles.otherEntity}>{o.entity ? o.entity.nameTh : '?'}</Text>
                {done ? <Text style={styles.done}>ทายถูกแล้ว</Text> : null}
              </View>
            );
          })}
        </ScrollView>
      </View>

      <View style={{ gap: 8 }}>
        <SectionTitle>ประวัติคำถาม</SectionTitle>
        {log.length === 0 ? (
          <Text testID="log-empty" style={{ color: colors.muted, fontSize: 14 }}>
            ยังไม่มีคำถาม
          </Text>
        ) : (
          log.map((q, i) => (
            <View key={i} testID={`log-${i}`} style={styles.logRow}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.small}>
                  {shown(q.askerNickname)} ถาม {shown(q.targetNickname)}
                </Text>
                <Text style={styles.logQ}>{q.question}</Text>
              </View>
              <Text style={[styles.logAns, { color: ANSWER_COLOR[q.answer] ? colors[ANSWER_COLOR[q.answer]] : colors.muted }]}>{ANSWER_LABEL[q.answer] ?? q.answer}</Text>
            </View>
          ))
        )}
      </View>

      <View style={{ gap: 10 }}>{action}</View>

      <GuessPicker
        visible={myTurn && guessingTurn === whoami.turnSeq}
        entities={(whoami.entityChoices ?? []) as Entity[]}
        onCancel={() => setGuessingTurn(null)}
        onConfirm={(id) => {
          setGuessingTurn(null);
          submitGuess(id);
        }}
      />
    </GameScreen>
  );
}

// แยกเป็น component ของตัวเอง → ติดตั้งใหม่ทุกครั้งที่ถึงตา ช่องจึงว่างเสมอ (ล้างช่องหลังส่ง)
function AskPanel({ targetName, onAsk, onGuess }: { targetName: string; onAsk: (question: string) => void; onGuess: () => void }) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const [text, setText] = useState('');
  const trimmed = text.trim();
  const send = () => {
    if (!trimmed) return;
    onAsk(trimmed);
    setText('');
  };
  return (
    <View style={{ gap: 10 }}>
      <Text accessibilityLiveRegion="polite" style={styles.accent}>
        ถึงตาคุณ · ถาม {targetName}
      </Text>
      <View style={styles.inputRow}>
        <TextInput
          testID="ask-input"
          accessibilityLabel="คำถาม"
          placeholder={`ถาม ${targetName}...`}
          placeholderTextColor={colors.muted}
          maxLength={ASK_MAX_LENGTH}
          value={text}
          onChangeText={setText}
          onSubmitEditing={send}
          returnKeyType="send"
          style={styles.input}
        />
        <Button testID="ask-send" label="ส่ง" disabled={!trimmed} onPress={send} accessibilityHint="ส่งคำถาม" style={{ minWidth: 72 }} />
      </View>
      <Button testID="guess-open" label="ทายเลยว่าฉันคือใคร" variant="secondary" onPress={onGuess} />
    </View>
  );
}

const makeStyles = ({ colors: c }: Theme) =>
  StyleSheet.create({
    headRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
    qBox: { width: 56, height: 56, borderRadius: SHAPE.radius, borderWidth: 2, borderStyle: 'dashed', borderColor: c.primary, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center' },
    qMark: { color: c.primary, fontSize: 28, fontWeight: '700' },
    title: { color: c.ink, fontSize: 22, fontWeight: '700' },
    small: { color: c.muted, fontSize: 13 },
    accent: { color: c.primary, fontSize: 15, fontWeight: '600' },
    status: { color: c.muted, fontSize: 15, textAlign: 'center', paddingVertical: 6 },
    other: { width: 104, padding: 10, borderRadius: SHAPE.radius, backgroundColor: c.surface, borderWidth: 1, borderColor: c.line, gap: 4 },
    otherEntity: { color: c.ink, fontSize: 15, fontWeight: '600' },
    done: { color: c.success, fontSize: 11 },
    logRow: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: SHAPE.radius, backgroundColor: c.surface },
    logQ: { color: c.ink, fontSize: 15 },
    logAns: { backgroundColor: c.pitch, borderRadius: SHAPE.radius, paddingHorizontal: 10, paddingVertical: 4, fontSize: 13, fontWeight: '600', overflow: 'hidden' },
    pendingQ: { color: c.ink, fontSize: 20, fontWeight: '600', lineHeight: 28 },
    answers: { flexDirection: 'row', gap: 8 },
    inputRow: { flexDirection: 'row', gap: 10, alignItems: 'center' },
    input: { flex: 1, minHeight: 48, borderRadius: SHAPE.radius, borderWidth: 1, borderColor: c.edge, backgroundColor: c.surface, color: c.ink, paddingHorizontal: 14, fontSize: 16 },
  });

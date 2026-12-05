import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import Button from '../components/Button';
import CountdownRing from '../components/CountdownRing';
import GameScreen from '../components/GameScreen';
import PlayerAvatar from '../components/PlayerAvatar';
import ReportPlayerButton from '../components/ReportPlayerButton';
import SectionTitle from '../components/SectionTitle';
import { useFrameCatalogMap } from '../frames/catalog';
import { frameAssetFor } from '../game/avatars';
import { useGameActions, useGameState } from '../game/gameContexts';
import type { Services } from '../services';
import { ACCENT, BORDER, INK, INK_MUTED, INK_SUBTLE, SURFACE, SURFACE_ALT } from '../theme';

// จอใบ้คำของโหมดแกะดำ (T-2101 · B-801…B-804 · MD-2 MD-3 MD-11)
// - คำของตัวเอง (ถ้าเป็นแกะดำจะได้คำของแกะดำ — แอปไม่รู้ว่าใครเป็นแกะดำ) · รอบใบ้ n/N · ลำดับตา · วงนับถอยหลัง (deadline จาก store)
// - คำใบ้ที่เห็นถูกเซ็นเซอร์ที่ server แล้ว · ปุ่มรายงานต่อคำใบ้ของคนอื่น (ไม่ใช่ของตัวเอง · ไม่ใช่ตาที่ข้าม) · ผลการรายงานมาจาก server
export const CLUE_MAX_LENGTH = 60;

export default function ClueScreen({ services }: { services: Pick<Services, 'frames'> }) {
  const { clue, turnTimeoutMs, pid, players } = useGameState();
  const assetUrls = useFrameCatalogMap(services.frames);
  if (!clue) return null;

  const avatarOf = (id: string) => players.find((p) => p.id === id)?.avatar ?? null;
  const total = Math.max(clue.roundsRequired || 0, 0);

  return (
    <GameScreen right={<CountdownRing deadline={clue.deadline} totalMs={turnTimeoutMs} size={64} />}>
      <View style={styles.headRow}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.muted}>รอบใบ้ · หมวด {clue.category}</Text>
          <Text testID="clue-round" style={styles.round}>
            {clue.roundNumber} <Text style={styles.roundOf}>/ {clue.roundsRequired}</Text>
          </Text>
        </View>
        <View accessible accessibilityRole="progressbar" accessibilityLabel={`รอบใบ้ที่ ${clue.roundNumber} จาก ${clue.roundsRequired}`} style={styles.bars}>
          {Array.from({ length: total }, (_, i) => (
            <View key={i} style={[styles.bar, { backgroundColor: i < clue.roundNumber ? ACCENT : BORDER }]} />
          ))}
        </View>
      </View>

      <View style={styles.wordCard}>
        <Text style={styles.muted}>คำของคุณ</Text>
        <Text testID="your-word" style={styles.word}>
          {clue.yourWord}
        </Text>
        <Text style={styles.subtle}>อย่าพูดคำนี้ตรงๆ · ถ้าคุณเป็นแกะดำ ให้ฟังคนอื่นแล้วเดาให้เนียน</Text>
      </View>

      {clue.turnOrder && clue.turnOrder.length > 0 ? (
        <View style={{ gap: 8 }}>
          <SectionTitle>ลำดับตา</SectionTitle>
          <View testID="turn-order" style={styles.order}>
            {clue.turnOrder.map((name, i) => {
              const current = name === clue.currentTurnNickname;
              return (
                <Text key={`${name}-${i}`} accessibilityState={{ selected: current }} style={[styles.chip, current && styles.chipCurrent]} numberOfLines={1}>
                  {i + 1}. {name}
                </Text>
              );
            })}
          </View>
        </View>
      ) : null}

      <View style={{ gap: 8 }}>
        <SectionTitle>คำใบ้รอบนี้</SectionTitle>
        {clue.clues.map((c, i) => (
          <View key={`${c.id}-${i}`} testID={`clue-${i}`} style={styles.clueRow}>
            <PlayerAvatar name={c.nickname} avatar={avatarOf(c.id)} size={36} frameAssetUrl={frameAssetFor(assetUrls, avatarOf(c.id))} />
            <Text numberOfLines={1} style={styles.clueName}>
              {c.nickname}
            </Text>
            <Text style={[styles.clueText, c.skipped && { color: INK_SUBTLE }]}>{c.skipped ? '(ข้ามตา)' : c.clue}</Text>
            {c.id !== pid && !c.skipped ? <ReportPlayerButton playerId={c.id} nickname={c.nickname} /> : null}
          </View>
        ))}
        {!clue.isYourTurn ? (
          <View style={[styles.clueRow, { backgroundColor: 'transparent', borderColor: BORDER }]}>
            <Text testID="waiting-clue" style={{ color: INK_SUBTLE, fontSize: 15 }}>
              รอ {clue.currentTurnNickname} พูดคำใบ้…
            </Text>
          </View>
        ) : null}
      </View>

      {clue.isYourTurn ? <ClueInput /> : <Text style={styles.waiting}>รอ {clue.currentTurnNickname} พูดคำใบ้...</Text>}
    </GameScreen>
  );
}

// แยกเป็น component ของตัวเอง → ติดตั้งใหม่ทุกครั้งที่ถึงตา ช่องจึงว่างเสมอ (B-803: ล้างช่องหลังส่ง)
function ClueInput() {
  const { submitClue, skipTurn } = useGameActions();
  const [value, setValue] = useState('');
  const trimmed = value.trim();

  const send = () => {
    if (!trimmed) return;
    submitClue(trimmed);
    setValue('');
  };

  return (
    <View style={{ gap: 10 }}>
      <Text accessibilityLiveRegion="polite" style={styles.yourTurn}>
        ถึงตาคุณแล้ว! พิมพ์คำใบ้ของคุณ
      </Text>
      <View style={styles.inputRow}>
        <TextInput
          testID="clue-input"
          accessibilityLabel="คำใบ้"
          placeholder="พิมพ์คำใบ้..."
          placeholderTextColor={INK_SUBTLE}
          maxLength={CLUE_MAX_LENGTH}
          value={value}
          onChangeText={setValue}
          onSubmitEditing={send}
          returnKeyType="send"
          autoFocus
          style={styles.input}
        />
        <Button testID="clue-send" label="ส่ง" disabled={!trimmed} onPress={send} accessibilityHint="ส่งคำใบ้" style={{ minWidth: 72 }} />
      </View>
      <Button testID="skip-turn" label="ข้ามตานี้" variant="secondary" onPress={skipTurn} />
    </View>
  );
}

const styles = StyleSheet.create({
  muted: { color: INK_MUTED, fontSize: 13 },
  subtle: { color: INK_SUBTLE, fontSize: 12 },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  round: { color: INK, fontSize: 20, fontWeight: '600' },
  roundOf: { color: INK_MUTED, fontWeight: '400' },
  bars: { flexDirection: 'row', gap: 4 },
  bar: { width: 24, height: 6, borderRadius: 3 },
  wordCard: { backgroundColor: SURFACE, borderRadius: 22, padding: 20, gap: 4, borderWidth: 1, borderColor: BORDER },
  word: { color: INK, fontSize: 32, fontWeight: '700' },
  order: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { color: INK_MUTED, fontSize: 13, backgroundColor: SURFACE, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 6, overflow: 'hidden', maxWidth: '100%' },
  chipCurrent: { color: INK, backgroundColor: SURFACE_ALT, borderWidth: 1, borderColor: ACCENT },
  clueRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 14, backgroundColor: SURFACE, borderWidth: 1, borderColor: SURFACE },
  clueName: { color: INK_MUTED, fontSize: 14, width: 72 },
  clueText: { color: INK, fontSize: 16, fontWeight: '500', flex: 1 },
  waiting: { color: INK_MUTED, fontSize: 15, textAlign: 'center' },
  yourTurn: { color: ACCENT, fontSize: 15, fontWeight: '600' },
  inputRow: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  input: { flex: 1, minHeight: 48, borderRadius: 14, borderWidth: 1, borderColor: BORDER, backgroundColor: SURFACE, color: INK, paddingHorizontal: 14, fontSize: 16 },
});

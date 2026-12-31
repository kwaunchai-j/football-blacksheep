import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import Button from '../components/Button';
import Plate, { INPUT_ON_PLATE, PlateFill, plateInk } from '../components/Plate';
import RoomAvatar, { NameBar } from '../components/RoomAvatar';
import RoomFrame from '../components/RoomFrame';
import RoomResync from '../components/RoomResync';
import RowActions from '../components/RowActions';
import SectionTitle from '../components/SectionTitle';
import { useFrameCatalogMap } from '../frames/catalog';
import { frameAssetFor } from '../game/avatars';
import { useGameActions, useGameState } from '../game/gameContexts';
import { useRoomNames } from '../game/useRoomNames';
import type { Services } from '../services';
import { SHAPE, type Theme } from '../theme';
import { useTheme, useThemedStyles } from '../useTheme';

// จอใบ้คำของโหมดแกะดำ (T-2101 · B-801…B-804 · MD-2 MD-3 MD-11)
// - คำของตัวเอง (ถ้าเป็นแกะดำจะได้คำของแกะดำ — แอปไม่รู้ว่าใครเป็นแกะดำ) · รอบใบ้ n/N · ลำดับตา · ตัวจับเวลา (deadline จาก store)
// - หน้าตาตามฉบับอนุมัติ 2026-12-08 (T-2804 · `uxui/redesign-v2.html` จอ "ใบ้คำ" · UX-34): แถบบน "ใบ้คำ · รอบ n/N" + หมวด + ตัวจับเวลาด้านขวา · แถบรอบ 3 ช่องเอียง · การ์ดคำของคุณ · ลำดับตาเป็นชิปเอียง · คำใบ้หนึ่งคนหนึ่งแถว · ช่องพิมพ์ + ปุ่มส่ง/ข้ามตาติดล่าง
//   สถานะ: ตาของเรา/ตาคนอื่น · ยังไม่มีคำใบ้ · ข้ามตา · คำใบ้ถูกเซ็นเซอร์ (***) · ชื่อและข้อความยาว (ขึ้นบรรทัดใหม่ ไม่ตัด)
// - คำใบ้ที่เห็นถูกเซ็นเซอร์ที่ server แล้ว · ปุ่มรายงานต่อคำใบ้ของคนอื่น (ไม่ใช่ของตัวเอง · ไม่ใช่ตาที่ข้าม) · ผลการรายงานมาจาก server
export const CLUE_MAX_LENGTH = 60;

export default function ClueScreen({ services }: { services: Pick<Services, 'frames'> }) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const { clue, turnTimeoutMs, pid, players } = useGameState();
  const assetUrls = useFrameCatalogMap(services.frames);
  const { who, toggle, isRevealed } = useRoomNames();
  if (!clue) return <RoomResync screen="clue" />;

  const avatarOf = (id: string) => players.find((p) => p.id === id)?.avatar ?? null;
  const total = Math.max(clue.roundsRequired || 0, 0);

  // หนึ่งคนหนึ่งแถว (UX-34): รวมคำใบ้ของผู้เล่นคนเดียวกันตามลำดับที่ server ส่ง — จัดกลุ่มด้วย id ของผู้ใบ้ ไม่ใช่ชื่อ (ชื่อซ้ำไม่ปนกัน)
  const groups: { id: string; nickname: string; entries: { clue: string; skipped: boolean }[] }[] = [];
  for (const c of clue.clues) {
    let group = groups.find((g) => g.id === c.id);
    if (!group) {
      group = { id: c.id, nickname: c.nickname, entries: [] };
      groups.push(group);
    }
    group.entries.push({ clue: c.clue, skipped: Boolean(c.skipped) });
  }

  const turn = who(null, clue.currentTurnNickname ?? '');

  return (
    <RoomFrame
      title={`ใบ้คำ · รอบ ${clue.roundNumber}/${clue.roundsRequired}`}
      titleTestID="clue-round"
      subtitle={`หมวด ${clue.category}`}
      timer={{ deadline: clue.deadline, totalMs: turnTimeoutMs, size: 48 }}
      foot={clue.isYourTurn ? <ClueInput /> : <WaitLine testID="waiting-clue">รอ {turn.pending ? 'ผู้เล่นคนอื่น' : turn.name} พูดคำใบ้…</WaitLine>}
    >
      <View accessible accessibilityRole="progressbar" accessibilityLabel={`รอบใบ้ที่ ${clue.roundNumber} จาก ${clue.roundsRequired}`} style={styles.bars}>
        {Array.from({ length: total }, (_, i) => (
          <View key={i} style={[styles.bar, { backgroundColor: i < clue.roundNumber ? colors.primary : colors.line }]} />
        ))}
      </View>

      <Plate tone="line" style={styles.wordCard}>
        <Text style={styles.sm}>คำของคุณ</Text>
        <Text testID="your-word" style={styles.word}>
          {clue.yourWord}
        </Text>
        <Text style={styles.sm}>อย่าพูดคำนี้ตรงๆ · ถ้าคุณเป็นแกะดำ ให้ฟังคนอื่นแล้วเดาให้เนียน</Text>
      </Plate>

      {clue.turnOrder && clue.turnOrder.length > 0 ? (
        <View style={styles.section}>
          <SectionTitle>ลำดับตา</SectionTitle>
          <View testID="turn-order" style={styles.order}>
            {clue.turnOrder.map((name, i) => {
              const current = name === clue.currentTurnNickname;
              return (
                <Plate key={`${name}-${i}`} tone={current ? 'on' : 'surface'} style={styles.chip}>
                  <Text accessibilityState={{ selected: current }} style={[styles.chipText, { color: plateInk(colors, current ? 'on' : 'surface') }]}>
                    {i + 1}. {who(null, name).pending ? '…' : who(null, name).name}
                  </Text>
                </Plate>
              );
            })}
          </View>
        </View>
      ) : null}

      <View>
        <SectionTitle>คำใบ้ทั้งหมด</SectionTitle>
        {groups.length === 0 ? (
          <Text testID="clue-empty" style={styles.empty}>
            ยังไม่มีคำใบ้
          </Text>
        ) : null}
        {groups.map((g, i) => {
          const mine = g.id === pid;
          const reportable = !mine && g.entries.some((e) => !e.skipped);
          const w = who(g.id, g.nickname);
          return (
            <View key={g.id} testID={`clue-${i}`} style={[styles.clueRow, mine && styles.clueRowMine]}>
              <RoomAvatar who={w} avatar={avatarOf(g.id)} size={36} frameAssetUrl={frameAssetFor(assetUrls, avatarOf(g.id))} />
              <View style={styles.clueBody}>
                {w.pending ? <NameBar /> : <Text style={styles.clueName}>{w.blocked && !w.covered ? `${w.name} · คุณบล็อกไว้` : w.name}</Text>}
                <View style={styles.clues}>
                  {g.entries.map((e, k) => {
                    // คำใบ้ของคนที่บล็อกซ่อนทีละคำ แตะดูเฉพาะคำนั้น (ไม่ผูกกับการแตะดูชื่อ)
                    const clueKey = `clue:${g.id}:${k}`;
                    if (w.pending && !e.skipped) return <NameBar key={k} width={72} />;
                    if (w.blocked && !e.skipped && !isRevealed(clueKey)) {
                      return (
                        <Pressable key={k} testID={clueKey} accessibilityRole="button" onPress={() => toggle(clueKey)} style={styles.hiddenClue}>
                          <Text style={styles.hiddenClueText}>ซ่อนไว้ · แตะเพื่อดู</Text>
                        </Pressable>
                      );
                    }
                    return (
                      <Text key={k} style={[styles.clueText, e.skipped && styles.clueSkipped]}>
                        {e.skipped ? '(ข้ามตา)' : e.clue}
                      </Text>
                    );
                  })}
                </View>
              </View>
              {!mine && !w.pending ? <RowActions playerId={g.id} who={w} onToggle={() => toggle(w.key)} reportable={reportable} /> : null}
            </View>
          );
        })}
      </View>
    </RoomFrame>
  );
}

function WaitLine({ children, testID }: { children: ReactNode; testID?: string }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <Text testID={testID} accessibilityLiveRegion="polite" style={styles.waiting}>
      {children}
    </Text>
  );
}

// แยกเป็น component ของตัวเอง → ติดตั้งใหม่ทุกครั้งที่ถึงตา ช่องจึงว่างเสมอ (B-803: ล้างช่องหลังส่ง)
function ClueInput() {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const { submitClue, skipTurn } = useGameActions();
  const [value, setValue] = useState('');
  const trimmed = value.trim();

  const send = () => {
    if (!trimmed) return;
    submitClue(trimmed);
    setValue('');
  };

  return (
    <>
      <Text accessibilityLiveRegion="polite" style={styles.yourTurn}>
        ถึงตาคุณแล้ว! พิมพ์คำใบ้ของคุณ
      </Text>
      <View style={styles.inputRow}>
        <View style={styles.field}>
          <PlateFill tone={trimmed ? 'line' : 'edge'} />
          <TextInput
            testID="clue-input"
            accessibilityLabel="คำใบ้"
            placeholder="พิมพ์คำใบ้..."
            placeholderTextColor={colors.muted}
            maxLength={CLUE_MAX_LENGTH}
            value={value}
            onChangeText={setValue}
            onSubmitEditing={send}
            returnKeyType="send"
            autoFocus
            style={styles.input}
          />
        </View>
        <Button testID="clue-send" compact label="ส่ง" disabled={!trimmed} onPress={send} accessibilityHint="ส่งคำใบ้" style={styles.send} />
      </View>
      <Button testID="skip-turn" compact label="ข้ามตานี้" variant="secondary" onPress={skipTurn} />
    </>
  );
}

const makeStyles = ({ colors: c, fonts: f }: Theme) =>
  StyleSheet.create({
    sm: { color: c.muted, fontFamily: f.body, fontSize: 13, lineHeight: 19 },
    bars: { flexDirection: 'row', gap: 2 },
    bar: { width: 28, height: 10, borderRadius: 1, transform: [{ skewX: SHAPE.skew }] },
    wordCard: { paddingVertical: 14, paddingHorizontal: 20, gap: 2 },
    word: { color: c.ink, fontFamily: f.displayBold, fontSize: 34, lineHeight: 46 },
    section: { gap: 8 },
    order: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
    chip: { paddingHorizontal: 14, paddingVertical: 6, maxWidth: '100%' },
    chipText: { fontFamily: f.displaySemiBold, fontSize: 13, lineHeight: 20 },
    empty: { color: c.muted, fontFamily: f.body, fontSize: 13, lineHeight: 19, minHeight: 44, paddingTop: 12 },
    clueRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, paddingVertical: 6, paddingHorizontal: 4, borderBottomWidth: 1, borderBottomColor: c.line },
    clueRowMine: { backgroundColor: c.surface, borderLeftWidth: 4, borderLeftColor: c.primary },
    clueBody: { flex: 1, minWidth: 0 },
    clueName: { color: c.muted, fontFamily: f.body, fontSize: 13, lineHeight: 19 },
    clues: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 10, rowGap: 2 },
    clueText: { color: c.ink, fontFamily: f.bodySemiBold, fontSize: 14.5, lineHeight: 21 },
    clueSkipped: { color: c.muted, fontFamily: f.body },
    hiddenClue: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 10, borderWidth: 1.5, borderStyle: 'dashed', borderColor: c.edge },
    hiddenClueText: { color: c.muted, fontFamily: f.body, fontSize: 13, lineHeight: 19 },
    waiting: { color: c.muted, fontFamily: f.body, fontSize: 15, lineHeight: 22, textAlign: 'center', minHeight: 56, paddingTop: 12 },
    yourTurn: { color: c.primary, fontFamily: f.displayBold, fontSize: 16, lineHeight: 24 },
    inputRow: { flexDirection: 'row', gap: 6, alignItems: 'stretch' },
    field: { flex: 1, minHeight: 52, justifyContent: 'center' },
    input: { ...INPUT_ON_PLATE, minHeight: 52, color: c.ink, fontFamily: f.bodySemiBold, fontSize: 16, paddingHorizontal: 20 },
    send: { width: 88 },
  });

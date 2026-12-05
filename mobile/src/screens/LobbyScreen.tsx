import { useEffect, useState } from 'react';
import { BackHandler, Share, StyleSheet, Text, View } from 'react-native';

import Button from '../components/Button';
import ConfirmDialog from '../components/ConfirmDialog';
import PlayerAvatar from '../components/PlayerAvatar';
import ReportPlayerButton from '../components/ReportPlayerButton';
import Screen from '../components/Screen';
import { useFeatures } from '../features/useFeatures';
import { useFrameCatalogMap } from '../frames/catalog';
import { useGameActions, useGameState } from '../game/gameContexts';
import { MAX_PLAYERS, MIN_PLAYERS } from '../game/gameStore';
import type { Services } from '../services';
import { BORDER, HIGHLIGHT, INK, INK_MUTED, INK_SUBTLE, ON_SOLID, SURFACE } from '../theme';

// ห้องรอ (T-2101 · B-701…B-706 · PN-12 · MA-14 · GA-4 · RM-8 · RM-17)
//
// - ชื่อที่เห็นคือชื่อที่ server กำหนด (สมาชิก = publicName · guest = guest<เลข>) · อวาตาร์/กรอบมาจาก playerList (guest เห็นกรอบ beta ด้วย)
// - เริ่มเกมเฉพาะหัวห้อง และต้องมี 3–12 คน (ด่านจริงอยู่ที่ server — ปุ่มปิดเป็นแค่ UX) · คนอื่นเห็น "รอหัวห้องเริ่มเกม..."
// - ออกจากห้อง = ถามยืนยันก่อนเสมอ (รวมปุ่มย้อนกลับของ Android) · ไม่ใช่การกดโดยไม่ตั้งใจ
// - ข้อความเรื่องเหรียญไม่คืนแสดงเมื่อ economy เปิดและเป็นห้องยากเท่านั้น (อ่านจาก features · RM-8) — beta ไม่มีเหรียญ
const MODE_LABEL: Record<string, string> = { blacksheep: 'แกะดำ', quiz: 'ทายคำถามฟุตบอล', whoami: 'ใครคือใคร' };

export default function LobbyScreen({ services }: { services: Pick<Services, 'features' | 'frames'> }) {
  const { code, players, isHost, mode, difficulty, clueRoundsSetting, pid } = useGameState();
  const { startRound, leaveRoom } = useGameActions();
  const { features } = useFeatures(services.features);
  const assetUrls = useFrameCatalogMap(services.frames);
  const [confirmingLeave, setConfirmingLeave] = useState(false);

  // ปุ่มย้อนกลับของ Android = ขอออกจากห้อง (ถามยืนยัน) ไม่ใช่ออกจากแอปเงียบ ๆ
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setConfirmingLeave(true);
      return true;
    });
    return () => sub.remove();
  }, []);

  const canStart = players.length >= MIN_PLAYERS && players.length <= MAX_PLAYERS;
  const modeText = (mode && MODE_LABEL[mode]) || MODE_LABEL.blacksheep;
  const subtitle = [mode === 'blacksheep' ? `${clueRoundsSetting} รอบใบ้` : null, difficulty === 'hard' ? 'ระดับยาก' : 'ระดับมาตรฐาน'].filter(Boolean).join(' · ');

  return (
    <Screen>
      <View style={styles.header}>
        <Button testID="leave-room" label="ออกจากห้อง" variant="text" onPress={() => setConfirmingLeave(true)} />
      </View>
      <View>
        <Text accessibilityRole="header" style={styles.title}>
          ห้องรอ · {modeText}
        </Text>
        <Text testID="lobby-subtitle" style={styles.muted}>
          {subtitle}
        </Text>
      </View>

      <View style={styles.codeCard}>
        <Text style={styles.muted}>รหัสห้อง</Text>
        <Text testID="room-code" accessibilityLabel={`รหัสห้อง ${code ? code.split('').join(' ') : ''}`} selectable style={styles.code}>
          {code}
        </Text>
        <Text style={styles.subtle}>ชวนเพื่อนใส่รหัสนี้เพื่อเข้าร่วม</Text>
        <Button
          testID="share-code"
          label="แชร์รหัสห้อง"
          variant="secondary"
          onPress={() => void Share.share({ message: `มาเล่น FUTDiva ด้วยกัน! ใส่รหัสห้อง ${code}` }).catch(() => undefined)}
        />
      </View>

      <View style={styles.rowBetween}>
        <Text style={styles.sectionTitle}>ผู้เล่น</Text>
        <Text testID="player-count" style={styles.muted}>
          {players.length} / {MAX_PLAYERS} คน
        </Text>
      </View>
      <View style={styles.grid}>
        {players.map((p) => {
          const frameCode = p.avatar?.frameCode ?? null;
          const away = p.connected === false;
          return (
            <View key={p.id} testID={`player-${p.id}`} style={styles.player}>
              <PlayerAvatar name={p.nickname} avatar={p.avatar} size={56} dimmed={away} frameAssetUrl={frameCode ? (assetUrls.get(frameCode) ?? null) : null} />
              {p.isHost ? (
                <Text testID={`host-badge-${p.id}`} style={styles.hostBadge}>
                  หัวห้อง
                </Text>
              ) : null}
              <Text style={[styles.nick, away && { color: INK_SUBTLE }]} numberOfLines={1}>
                {p.nickname}
              </Text>
              {away ? <Text style={styles.subtle}>หลุดการเชื่อมต่อ</Text> : null}
              {p.id !== pid ? <ReportPlayerButton playerId={p.id} nickname={p.nickname} /> : null}
            </View>
          );
        })}
      </View>

      {features.economy && difficulty === 'hard' ? (
        <Text testID="lobby-coin-note" style={styles.note}>
          ถ้าเกมถูกยกเลิกกลางคัน (คนออกจนเหลือไม่ถึง {MIN_PLAYERS} คน) เหรียญไม่คืน
        </Text>
      ) : null}

      {isHost ? (
        <View style={styles.footer}>
          <Button testID="start-round" label="เริ่มเกม" disabled={!canStart} onPress={startRound} />
          <Text testID="start-hint" style={styles.hint}>
            {canStart ? `ผู้เล่นครบ ${MIN_PLAYERS} คนขึ้นไปแล้ว` : `ต้องมีผู้เล่นอย่างน้อย ${MIN_PLAYERS} คนถึงจะเริ่มได้`}
          </Text>
        </View>
      ) : (
        <Text testID="waiting-host" accessibilityLiveRegion="polite" style={styles.waiting}>
          รอหัวห้องเริ่มเกม...
        </Text>
      )}

      <ConfirmDialog
        testID="leave-dialog"
        visible={confirmingLeave}
        destructive
        title="ออกจากห้อง?"
        message="ออกแล้วต้องใส่รหัสห้องใหม่เพื่อกลับเข้ามา"
        confirmLabel="ออกจากห้อง"
        onCancel={() => setConfirmingLeave(false)}
        onConfirm={() => {
          setConfirmingLeave(false);
          leaveRoom();
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'flex-start' },
  title: { color: INK, fontSize: 22, fontWeight: '600' },
  muted: { color: INK_MUTED, fontSize: 13 },
  subtle: { color: INK_SUBTLE, fontSize: 12 },
  codeCard: { backgroundColor: SURFACE, borderRadius: 18, borderWidth: 1, borderColor: BORDER, padding: 18, alignItems: 'center', gap: 6 },
  code: { color: HIGHLIGHT, fontSize: 40, fontWeight: '700', letterSpacing: 7 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  sectionTitle: { color: INK, fontSize: 16, fontWeight: '600' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 14 },
  player: { width: '25%', alignItems: 'center', gap: 4 },
  hostBadge: { backgroundColor: HIGHLIGHT, color: ON_SOLID, fontSize: 10, fontWeight: '600', paddingHorizontal: 6, borderRadius: 6, overflow: 'hidden' },
  nick: { color: INK, fontSize: 13, maxWidth: '100%' },
  note: { color: INK_MUTED, fontSize: 13, lineHeight: 19 },
  footer: { gap: 8 },
  hint: { color: INK_MUTED, fontSize: 12, textAlign: 'center' },
  waiting: { color: INK_MUTED, fontSize: 15, textAlign: 'center', paddingVertical: 14 },
});

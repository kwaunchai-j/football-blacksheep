import { useEffect, useState } from 'react';
import { BackHandler, StyleSheet, Text, View } from 'react-native';

import Button from '../components/Button';
import ConfirmDialog from '../components/ConfirmDialog';
import Plate, { plateInk } from '../components/Plate';
import RoomAvatar, { NameBar } from '../components/RoomAvatar';
import RowActions from '../components/RowActions';
import ScreenFrame from '../components/ScreenFrame';
import SectionTitle from '../components/SectionTitle';
import TopBar, { BackButton } from '../components/TopBar';
import { useFeatures } from '../features/useFeatures';
import { useFrameCatalogMap } from '../frames/catalog';
import { useGameActions, useGameState } from '../game/gameContexts';
import { MAX_PLAYERS, MIN_PLAYERS } from '../game/gameStore';
import { useRoomNames } from '../game/useRoomNames';
import type { Services } from '../services';
import { shareText } from '../share';
import type { Theme } from '../theme';
import { useTheme, useThemedStyles } from '../useTheme';

// ห้องรอ (T-2101 · B-701…B-706 · PN-12 · MA-14 · GA-4 · RM-8 · RM-17)
//
// - ชื่อที่เห็นคือชื่อที่ server กำหนด (สมาชิก = publicName · guest = guest<เลข>) · อวาตาร์/กรอบมาจาก playerList (guest เห็นกรอบ beta ด้วย)
// - เริ่มเกมเฉพาะหัวห้อง และต้องมีอย่างน้อย 3 คน ไม่เกินเพดานของห้อง (ด่านจริงอยู่ที่ server — ปุ่มปิดเป็นแค่ UX) · คนอื่นเห็น "รอหัวห้องเริ่มเกม..."
// - ออกจากห้อง = ถามยืนยันก่อนเสมอ (รวมปุ่มย้อนกลับของ Android) · ไม่ใช่การกดโดยไม่ตั้งใจ
// - หน้าตาตามฉบับอนุมัติ 2026-12-08 (T-2804 · `uxui/redesign-v2.html` จอ "ห้องรอ" · UX-33): ปุ่มลูกศรออกจากห้อง (label "ออกจากห้อง" · ยังถามยืนยัน) · รหัสห้อง 5 ช่องเอียง · ผู้เล่นเป็นรายการมีเลข (ชื่อยาวตัดบรรทัดเดียว) · ปุ่มเริ่มเกมติดล่าง
//   สถานะ: หัวห้อง/ไม่ใช่หัวห้อง · คนไม่ครบ (ปุ่มปิด + เหตุผล) · เต็ม 12 · หลุดการเชื่อมต่อ · ชื่อยาว/guest · ห้องทายคำถาม
// - ข้อความเรื่องเหรียญไม่คืนแสดงเมื่อ economy เปิดและเป็นห้องยากเท่านั้น (อ่านจาก features · RM-8) — beta ไม่มีเหรียญ
const COPIED_MS = 3000;
const MODE_LABEL: Record<string, string> = { blacksheep: 'แกะดำ', quiz: 'ทายคำถามฟุตบอล', whoami: 'ใครคือใคร' };

export default function LobbyScreen({ services }: { services: Pick<Services, 'features' | 'frames'> }) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const { code, players, maxPlayers, isHost, mode, difficulty, clueRoundsSetting, pid } = useGameState();
  const { startRound, leaveRoom } = useGameActions();
  const { features } = useFeatures(services.features);
  const assetUrls = useFrameCatalogMap(services.frames);
  const { who, toggle } = useRoomNames();
  const [confirmingLeave, setConfirmingLeave] = useState(false);
  const [copied, setCopied] = useState(false); // เว็บที่ไม่มีแผ่นแชร์: บอกว่าคัดลอกให้แล้ว
  useEffect(() => {
    if (!copied) return undefined;
    const t = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(t);
  }, [copied]);

  // ปุ่มย้อนกลับของ Android = ขอออกจากห้อง (ถามยืนยัน) ไม่ใช่ออกจากแอปเงียบ ๆ
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setConfirmingLeave(true);
      return true;
    });
    return () => sub.remove();
  }, []);

  const canStart = players.length >= MIN_PLAYERS && players.length <= maxPlayers;
  const modeText = (mode && MODE_LABEL[mode]) || MODE_LABEL.blacksheep;
  const subtitle = [mode === 'blacksheep' && clueRoundsSetting ? `${clueRoundsSetting} รอบใบ้` : null, difficulty === 'hard' ? 'ระดับยาก' : 'ระดับมาตรฐาน', maxPlayers > MAX_PLAYERS ? 'ห้องจากเว็บ' : null].filter(Boolean).join(' · ');

  return (
    <ScreenFrame
      top={<TopBar title={`ห้องรอ · ${modeText}`} subtitle={subtitle} subtitleTestID="lobby-subtitle" back={<BackButton testID="leave-room" label="ออกจากห้อง" onPress={() => setConfirmingLeave(true)} />} />}
      foot={
        isHost ? (
          <>
            <Button testID="start-round" label="เริ่มเกม" disabled={!canStart} onPress={startRound} />
            <Text testID="start-hint" style={styles.hint}>
              {canStart ? `ผู้เล่นครบ ${MIN_PLAYERS} คนขึ้นไปแล้ว` : `ต้องมีผู้เล่นอย่างน้อย ${MIN_PLAYERS} คนถึงจะเริ่มได้`}
            </Text>
          </>
        ) : (
          <Text testID="waiting-host" accessibilityLiveRegion="polite" style={styles.waiting}>
            รอหัวห้องเริ่มเกม...
          </Text>
        )
      }
    >
      <View>
        <Text style={styles.codeCaption}>รหัสห้อง · ชวนเพื่อนใส่รหัสนี้เพื่อเข้าร่วม</Text>
        <View testID="room-code" accessible accessibilityLabel={`รหัสห้อง ${code ? code.split('').join(' ') : ''}`} style={styles.codeRow}>
          {(code ?? '').split('').map((ch, i) => (
            <Plate key={i} tone="line" style={styles.codeCell}>
              <Text style={styles.codeChar}>{ch}</Text>
            </Plate>
          ))}
        </View>
      </View>
      <Button
        testID="share-code"
        compact
        label={copied ? 'คัดลอกรหัสแล้ว ✓' : 'แชร์รหัสห้อง'}
        variant="secondary"
        onPress={() => void shareText(`มาเล่น FUTDiva ด้วยกัน! ใส่รหัสห้อง ${code}`).then((r) => setCopied(r === 'copied'))}
      />

      <View>
        <SectionTitle aside={`${players.length} / ${maxPlayers} คน`} asideTestID="player-count">
          ผู้เล่น
        </SectionTitle>
        {players.some((p) => p.id !== pid && who(p.id, p.nickname).pending) ? (
          <Text testID="block-checking" accessibilityLiveRegion="polite" style={styles.checking}>
            กำลังตรวจรายชื่อที่คุณบล็อก…
          </Text>
        ) : null}
        {players.map((p, i) => {
          const w = who(p.id, p.nickname);
          const frameCode = p.avatar?.frameCode ?? null;
          const away = p.connected === false;
          const mine = p.id === pid;
          return (
            <View key={p.id} testID={`player-${p.id}`} style={[styles.row, mine && styles.rowMine]}>
              <Text style={styles.no}>{i + 1}</Text>
              <RoomAvatar who={w} avatar={p.avatar} size={40} dimmed={away} frameAssetUrl={frameCode ? (assetUrls.get(frameCode) ?? null) : null} />
              <View style={styles.nameBox}>
                {w.pending ? (
                  <NameBar />
                ) : (
                  <Text style={[styles.nick, away && { color: colors.muted }]} numberOfLines={w.blocked ? 2 : 1}>
                    {w.name}
                  </Text>
                )}
                {away ? <Text style={styles.sub}>หลุดการเชื่อมต่อ</Text> : mine ? <Text style={styles.sub}>คุณ</Text> : w.blocked && !w.covered ? <Text style={styles.sub}>คุณบล็อกไว้</Text> : null}
              </View>
              {p.isHost ? (
                <Plate tone="on" style={styles.tag}>
                  <Text testID={`host-badge-${p.id}`} style={[styles.tagText, { color: plateInk(colors, 'on') }]}>
                    หัวห้อง
                  </Text>
                </Plate>
              ) : null}
              {!mine && !w.pending ? <RowActions playerId={p.id} who={w} onToggle={() => toggle(w.key)} /> : null}
            </View>
          );
        })}
      </View>

      {features.economy && difficulty === 'hard' ? (
        <Text testID="lobby-coin-note" style={styles.note}>
          ถ้าเกมถูกยกเลิกกลางคัน (คนออกจนเหลือไม่ถึง {MIN_PLAYERS} คน) เหรียญไม่คืน
        </Text>
      ) : null}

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
    </ScreenFrame>
  );
}

const makeStyles = ({ colors: c, fonts: f }: Theme) =>
  StyleSheet.create({
    codeCaption: { color: c.muted, fontFamily: f.body, fontSize: 13, lineHeight: 19, marginBottom: 4 },
    codeRow: { flexDirection: 'row', gap: 2 },
    codeCell: { flex: 1, height: 60, alignItems: 'center', justifyContent: 'center' },
    codeChar: { color: c.ink, fontFamily: f.displayBold, fontSize: 32, lineHeight: 42 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 56, paddingVertical: 6, paddingHorizontal: 4, borderBottomWidth: 1, borderBottomColor: c.line },
    rowMine: { backgroundColor: c.surface, borderLeftWidth: 4, borderLeftColor: c.primary },
    no: { width: 20, color: c.muted, fontFamily: f.displayBold, fontSize: 14, lineHeight: 20, textAlign: 'right' },
    nameBox: { flex: 1, minWidth: 0 },
    nick: { color: c.ink, fontFamily: f.bodySemiBold, fontSize: 15, lineHeight: 22 },
    sub: { color: c.muted, fontFamily: f.body, fontSize: 12, lineHeight: 17 },
    tag: { paddingHorizontal: 10, paddingVertical: 3 },
    tagText: { fontFamily: f.displayBold, fontSize: 11.5, lineHeight: 17 },
    checking: { color: c.muted, fontFamily: f.body, fontSize: 13, lineHeight: 19, textAlign: 'center', paddingVertical: 4 },
    note: { color: c.muted, fontFamily: f.body, fontSize: 13, lineHeight: 19 },
    hint: { color: c.muted, fontFamily: f.body, fontSize: 13, lineHeight: 19, textAlign: 'center' },
    waiting: { color: c.muted, fontFamily: f.body, fontSize: 15, lineHeight: 22, textAlign: 'center', minHeight: 56, textAlignVertical: 'center', paddingTop: 12 },
  });

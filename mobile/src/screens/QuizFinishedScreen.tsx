import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import BetaFrameNotice from '../components/BetaFrameBanner';
import Button from '../components/Button';
import ConfirmDialog from '../components/ConfirmDialog';
import Plate, { plateInk } from '../components/Plate';
import RankList from '../components/RankList';
import RoomAvatar, { NameBar } from '../components/RoomAvatar';
import RoomFrame from '../components/RoomFrame';
import RoomResync from '../components/RoomResync';
import SectionTitle from '../components/SectionTitle';
import { useFrameCatalogMap } from '../frames/catalog';
import { useGameActions, useGameState } from '../game/gameContexts';
import { useRoomNames } from '../game/useRoomNames';
import type { Services } from '../services';
import { frameAssetFor } from '../game/avatars';
import type { Theme } from '../theme';
import { useTheme, useThemedStyles } from '../useTheme';

// จอจบเกมของโหมดทายคำถาม (T-2101 · B-811) — ผู้ชนะของเกมนี้ · ตารางคะแนนของเกมนี้ (ไม่ใช่ตารางคะแนนฤดูกาล §3.17)
// ผู้ชนะมาจาก `winners` ของ server (review.md #126): คนเดียว = การ์ดเดิม · เสมอ = ชนะร่วมทุกคนในการ์ดเดียว · [] = ไม่มีใครได้แต้ม ไม่ประกาศผู้ชนะ
// server ที่ยังไม่ส่ง `winners` = ใช้อันดับ 1 ของตารางเหมือนเดิม
// หน้าตาตามฉบับอนุมัติ 2026-12-08 (T-2804 · `uxui/redesign-v2.html` จอ "จบเกม"): การ์ดผู้ชนะแผ่นฟ้า (รูป + ชื่อ + แต้ม) · ตารางคะแนนสุดท้าย · ปุ่มกลับห้องรอติดล่าง (คนอื่นเห็น "รอหัวห้อง…")
//   แถบ "ได้กรอบ Beta Tester" (UX-59 · T-2723 · อนุมัติ 2026-12-12): แถบเล็กบนสุดของเนื้อหา แสดงเฉพาะครั้งแรกที่ server ส่ง betaFrameGranted · หัวจอไม่มีบรรทัดรอง "8 ข้อ" เพราะ store ไม่เก็บจำนวนข้อหลังจบ (ไม่เดาตัวเลข)
// หัวห้อง: "กลับห้องรอ" ถามยืนยัน → playAgain · คนอื่นรอ · ไม่มีข้อความเหรียญ (B-817)
export default function QuizFinishedScreen({ services }: { services: Pick<Services, 'frames'> }) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const { quizFinal, isHost, players, pid } = useGameState();
  const { playAgain } = useGameActions();
  const assetUrls = useFrameCatalogMap(services.frames);
  const { who, toggle } = useRoomNames();
  const [confirming, setConfirming] = useState(false);
  if (!quizFinal) return <RoomResync screen="quizFinished" />;

  const scoreboard = quizFinal.scoreboard ?? [];
  const winners = quizFinal.winners ?? scoreboard.slice(0, 1);
  const winner = winners[0];
  const shared = winners.length > 1;
  const named = winners.map((w) => who(null, w.nickname));
  const spoken = named.map((w) => (w.pending ? 'ผู้เล่น' : w.name));
  const anyHidden = named.some((w) => w.blocked);
  const noWinner = quizFinal.winners?.length === 0;
  const me = players.find((p) => p.id === pid)?.nickname ?? null;

  return (
    <RoomFrame
      title="จบเกมทายคำถาม!"
      foot={
        isHost ? (
          <Button testID="back-to-lobby" label="กลับห้องรอ เล่นรอบใหม่" onPress={() => setConfirming(true)} />
        ) : (
          <Text testID="waiting-host" accessibilityLiveRegion="polite" style={styles.waiting}>
            รอหัวห้องกดกลับห้องรอ...
          </Text>
        )
      }
    >
      <BetaFrameNotice assetUrls={assetUrls} />
      {winner ? (
        <Plate
          tone="on"
          testID="winner"
          // มีคนที่บล็อกอยู่ในการ์ด = แต่ละคนเป็นปุ่มของตัวเอง (แตะเพื่อดู/ซ่อน) การ์ดจึงไม่รวมเป็นชิ้นเดียว
          accessible={!anyHidden}
          accessibilityLabel={shared ? `ผู้ชนะร่วมคือ ${spoken.join(', ')} คนละ ${winner.points} แต้ม` : `ผู้ชนะคือ ${spoken[0]} ด้วย ${winner.points} แต้ม`}
          style={styles.winnerCard}
        >
          <Text style={[styles.winnerCaption, { color: plateInk(colors, 'on') }]}>{shared ? 'ผู้ชนะร่วมคือ' : 'ผู้ชนะคือ'}</Text>
          <View style={shared ? styles.sharedRow : styles.soloRow}>
            {winners.map((entry, i) => {
              const w = named[i];
              return (
                <Pressable
                  key={`${entry.nickname}-${i}`}
                  testID={shared ? `co-winner-${i}` : 'winner-solo'}
                  accessible={w.blocked}
                  accessibilityRole={w.blocked ? 'button' : undefined}
                  accessibilityLabel={w.blocked ? `${w.name} ${w.covered ? 'แตะเพื่อดูชื่อ' : 'แตะเพื่อซ่อนอีกครั้ง'}` : undefined}
                  disabled={!w.blocked}
                  onPress={() => toggle(w.key)}
                  style={shared ? styles.sharedCell : styles.soloCell}
                >
                  <View style={styles.winnerAvatar}>
                    <RoomAvatar who={w} avatar={entry.avatar} size={shared ? 56 : 72} frameAssetUrl={frameAssetFor(assetUrls, entry.avatar)} />
                  </View>
                  {w.pending ? (
                    <NameBar />
                  ) : (
                    <Text style={[shared ? styles.sharedName : styles.winnerName, w.covered && styles.hiddenName, { color: plateInk(colors, 'on') }]}>{w.name}</Text>
                  )}
                  {w.blocked ? <Text style={[styles.winnerCaption, { color: plateInk(colors, 'on') }]}>{w.covered ? 'แตะเพื่อดูชื่อ' : 'แตะเพื่อซ่อนอีกครั้ง'}</Text> : null}
                </Pressable>
              );
            })}
          </View>
          <Text style={[styles.winnerPoints, { color: plateInk(colors, 'on') }]}>
            {shared ? 'คนละ' : 'ด้วย'} {winner.points} แต้ม
          </Text>
        </Plate>
      ) : noWinner ? (
        <Plate tone="surface" testID="no-winner" accessible accessibilityLabel="เกมนี้ไม่มีใครได้แต้ม" style={styles.winnerCard}>
          <Text style={styles.noWinner}>เกมนี้ไม่มีใครได้แต้ม</Text>
        </Plate>
      ) : null}

      <View>
        <SectionTitle>ตารางคะแนนสุดท้าย</SectionTitle>
        <RankList rows={scoreboard} unit="แต้ม" highlightName={me} assetUrls={assetUrls} who={(name) => who(null, name)} />
      </View>

      <ConfirmDialog
        testID="back-dialog"
        visible={confirming}
        title="กลับห้องรอ?"
        message="ทุกคนในห้องจะถูกพากลับไปหน้ารอ เพื่อเริ่มเกมรอบใหม่"
        confirmLabel="กลับห้องรอ"
        onCancel={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false);
          playAgain();
        }}
      />
    </RoomFrame>
  );
}

const makeStyles = ({ colors: c, fonts: f }: Theme) =>
  StyleSheet.create({
    winnerCard: { alignItems: 'center', paddingVertical: 18, paddingHorizontal: 20 },
    winnerCaption: { fontFamily: f.body, fontSize: 14, lineHeight: 20 },
    winnerAvatar: { marginVertical: 8 },
    winnerName: { fontFamily: f.displayBold, fontSize: 30, lineHeight: 40, textAlign: 'center' },
    winnerPoints: { fontFamily: f.bodySemiBold, fontSize: 15, lineHeight: 22 },
    sharedRow: { alignSelf: 'stretch', flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 12, rowGap: 8, marginBottom: 8 },
    soloRow: { alignSelf: 'stretch' },
    soloCell: { alignItems: 'center' },
    hiddenName: { fontSize: 20, lineHeight: 28 },
    sharedCell: { flexGrow: 1, flexBasis: '40%', minWidth: 0, alignItems: 'center' },
    sharedName: { alignSelf: 'stretch', fontFamily: f.displayBold, fontSize: 20, lineHeight: 28, textAlign: 'center' },
    noWinner: { color: c.ink, fontFamily: f.displayBold, fontSize: 20, lineHeight: 28, textAlign: 'center' },
    waiting: { color: c.muted, fontFamily: f.body, fontSize: 15, lineHeight: 22, textAlign: 'center', minHeight: 56, paddingTop: 12 },
  });

import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import BetaFrameNotice from '../components/BetaFrameBanner';
import Button from '../components/Button';
import ConfirmDialog from '../components/ConfirmDialog';
import PlayerAvatar from '../components/PlayerAvatar';
import Plate, { plateInk } from '../components/Plate';
import RankList from '../components/RankList';
import RoomFrame from '../components/RoomFrame';
import SectionTitle from '../components/SectionTitle';
import { useFrameCatalogMap } from '../frames/catalog';
import { useGameActions, useGameState } from '../game/gameContexts';
import type { Services } from '../services';
import { frameAssetFor } from '../game/avatars';
import type { Theme } from '../theme';
import { useTheme, useThemedStyles } from '../useTheme';

// จอจบเกมของโหมดทายคำถาม (T-2101 · B-811) — ผู้ชนะ (อันดับ 1 ที่ server เรียงมา) · ตารางคะแนนสุดท้ายในห้อง (ไม่ใช่ตารางคะแนนฤดูกาล §3.17)
// หน้าตาตามฉบับอนุมัติ 2026-12-08 (T-2804 · `uxui/redesign-v2.html` จอ "จบเกม"): การ์ดผู้ชนะแผ่นฟ้า (รูป + ชื่อ + แต้ม) · ตารางคะแนนสุดท้าย · ปุ่มกลับห้องรอติดล่าง (คนอื่นเห็น "รอหัวห้อง…")
//   แถบ "ได้กรอบ Beta Tester" (UX-59 · T-2723 · อนุมัติ 2026-12-12): แถบเล็กบนสุดของเนื้อหา แสดงเฉพาะครั้งแรกที่ server ส่ง betaFrameGranted · หัวจอไม่มีบรรทัดรอง "8 ข้อ" เพราะ store ไม่เก็บจำนวนข้อหลังจบ (ไม่เดาตัวเลข)
// หัวห้อง: "กลับห้องรอ" ถามยืนยัน → playAgain · คนอื่นรอ · ไม่มีข้อความเหรียญ (B-817)
export default function QuizFinishedScreen({ services }: { services: Pick<Services, 'frames'> }) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const { quizFinal, isHost, players, pid } = useGameState();
  const { playAgain } = useGameActions();
  const assetUrls = useFrameCatalogMap(services.frames);
  const [confirming, setConfirming] = useState(false);
  if (!quizFinal) return null;

  const scoreboard = quizFinal.scoreboard ?? [];
  const winner = scoreboard[0];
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
          accessible
          accessibilityLabel={`ผู้ชนะคือ ${winner.nickname} ด้วย ${winner.points} แต้ม`}
          style={styles.winnerCard}
        >
          <Text style={[styles.winnerCaption, { color: plateInk(colors, 'on') }]}>ผู้ชนะคือ</Text>
          <View style={styles.winnerAvatar}>
            <PlayerAvatar name={winner.nickname} avatar={winner.avatar} size={72} frameAssetUrl={frameAssetFor(assetUrls, winner.avatar)} />
          </View>
          <Text style={[styles.winnerName, { color: plateInk(colors, 'on') }]}>{winner.nickname}</Text>
          <Text style={[styles.winnerPoints, { color: plateInk(colors, 'on') }]}>ด้วย {winner.points} แต้ม</Text>
        </Plate>
      ) : null}

      <View>
        <SectionTitle>ตารางคะแนนสุดท้าย</SectionTitle>
        <RankList rows={scoreboard} unit="แต้ม" highlightName={me} assetUrls={assetUrls} />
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
    waiting: { color: c.muted, fontFamily: f.body, fontSize: 15, lineHeight: 22, textAlign: 'center', minHeight: 56, paddingTop: 12 },
  });

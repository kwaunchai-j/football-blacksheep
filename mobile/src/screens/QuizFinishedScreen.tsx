import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import Button from '../components/Button';
import ConfirmDialog from '../components/ConfirmDialog';
import GameScreen from '../components/GameScreen';
import RankList from '../components/RankList';
import SectionTitle from '../components/SectionTitle';
import { useFrameCatalogMap } from '../frames/catalog';
import { useGameActions, useGameState } from '../game/gameContexts';
import type { Services } from '../services';
import { HIGHLIGHT, INK_MUTED } from '../theme';

// จอจบเกมของโหมดทายคำถาม (T-2101 · B-811) — ผู้ชนะ (อันดับ 1 ที่ server เรียงมา) · ตารางคะแนนสุดท้ายในห้อง (ไม่ใช่ตารางคะแนนฤดูกาล §3.17)
// หัวห้อง: "กลับห้องรอ" ถามยืนยัน → playAgain · คนอื่นรอ · ไม่มีข้อความเหรียญ (B-817)
export default function QuizFinishedScreen({ services }: { services: Pick<Services, 'frames'> }) {
  const { quizFinal, isHost, players, pid } = useGameState();
  const { playAgain } = useGameActions();
  const assetUrls = useFrameCatalogMap(services.frames);
  const [confirming, setConfirming] = useState(false);
  if (!quizFinal) return null;

  const scoreboard = quizFinal.scoreboard ?? [];
  const winner = scoreboard[0];
  const me = players.find((p) => p.id === pid)?.nickname ?? null;

  return (
    <GameScreen>
      <View style={styles.hero}>
        <Text accessibilityRole="header" style={styles.title}>
          จบเกมทายคำถาม!
        </Text>
        {winner ? (
          <Text testID="winner" style={styles.sub}>
            ผู้ชนะคือ <Text style={styles.winner}>{winner.nickname}</Text> ด้วย {winner.points} แต้ม
          </Text>
        ) : null}
      </View>

      <View style={{ gap: 8 }}>
        <SectionTitle>ตารางคะแนนสุดท้าย</SectionTitle>
        <RankList rows={scoreboard} unit="แต้ม" highlightName={me} assetUrls={assetUrls} />
      </View>

      {isHost ? (
        <Button testID="back-to-lobby" label="กลับห้องรอ เล่นรอบใหม่" onPress={() => setConfirming(true)} />
      ) : (
        <Text testID="waiting-host" accessibilityLiveRegion="polite" style={styles.waiting}>
          รอหัวห้องกดกลับห้องรอ...
        </Text>
      )}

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
    </GameScreen>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', gap: 6, paddingVertical: 8 },
  title: { color: HIGHLIGHT, fontSize: 28, fontWeight: '700', textAlign: 'center' },
  sub: { color: INK_MUTED, fontSize: 15, textAlign: 'center' },
  winner: { color: HIGHLIGHT, fontWeight: '700' },
  waiting: { color: INK_MUTED, fontSize: 15, textAlign: 'center', paddingVertical: 14 },
});

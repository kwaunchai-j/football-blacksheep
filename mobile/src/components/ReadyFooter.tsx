import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useGameActions, useGameState } from '../game/gameContexts';
import type { ReadyState } from '../game/gameStore';
import { INK_MUTED } from '../theme';
import Button from './Button';
import ConfirmDialog from './ConfirmDialog';
import CountdownRing from './CountdownRing';

// ท้ายจอผลรอบ (แกะดำ result · ใครคือใคร whoami-reveal — B-808/B-815): วงนับถอยหลังกดพร้อม (ซ่อนเมื่อครบ) · ปุ่มพร้อมเล่นรอบต่อไป · พร้อมแล้ว n/N
// · หัวห้อง "จบเกม กลับห้องรอ" ต้องถามยืนยัน · ตัวเลข/เวลาทั้งหมดมาจาก server (readyProgress / readyTimeoutMs)
export default function ReadyFooter({ ready }: { ready: ReadyState }) {
  const { isHost } = useGameState();
  const { markReady, playAgain } = useGameActions();
  const [confirming, setConfirming] = useState(false);
  const allReady = ready.totalPlayers > 0 && ready.readyCount >= ready.totalPlayers;

  return (
    <View style={styles.footer}>
      {!allReady ? (
        <View style={styles.ring}>
          <CountdownRing testID="ready-ring" deadline={ready.deadline} totalMs={ready.readyTimeoutMs} size={48} label="กดพร้อมภายใน" />
        </View>
      ) : null}
      <Button testID="ready-button" label={ready.alreadyReady ? 'รอผู้เล่นคนอื่น...' : 'พร้อมเล่นรอบต่อไป'} disabled={ready.alreadyReady} onPress={markReady} />
      <Text testID="ready-count" style={styles.count}>
        พร้อมแล้ว {ready.readyCount}/{ready.totalPlayers} คน
      </Text>
      {isHost ? <Button testID="end-game" label="จบเกม กลับห้องรอ (หัวห้อง)" variant="secondary" onPress={() => setConfirming(true)} /> : null}
      <ConfirmDialog
        testID="end-game-dialog"
        visible={confirming}
        destructive
        title="จบเกมกลับห้องรอ?"
        message="ทุกคนในห้องจะถูกพากลับไปหน้ารอ (lobby) แทนที่จะเล่นรอบต่อไปทันที"
        confirmLabel="จบเกม"
        onCancel={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false);
          playAgain();
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  footer: { gap: 10, paddingTop: 8 },
  ring: { alignItems: 'center' },
  count: { color: INK_MUTED, fontSize: 12, textAlign: 'center' },
});

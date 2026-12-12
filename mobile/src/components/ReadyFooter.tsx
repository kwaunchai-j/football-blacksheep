import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useGameActions, useGameState } from '../game/gameContexts';
import type { ReadyState } from '../game/gameStore';
import type { Theme } from '../theme';
import { useThemedStyles } from '../useTheme';
import Button from './Button';
import ConfirmDialog from './ConfirmDialog';
import { TimerBar, useCountdown } from './CountdownTimer';

// ท้ายจอผลรอบ (แกะดำ result · ใครคือใคร whoami-reveal — B-808/B-815): ข้อความ "กดพร้อมภายใน n วินาที · พร้อมแล้ว n/N คน" + แถบเต็มความกว้างใต้ข้อความ (ตาม `readyFoot` ในร่าง UX-31 · ไม่มีกล่องตัวเลข · ซ่อนเวลา/แถบเมื่อครบ) · ปุ่มพร้อมเล่นรอบต่อไป · พร้อมแล้ว n/N
// · หัวห้อง "จบเกม กลับห้องรอ" ต้องถามยืนยัน · ตัวเลข/เวลาทั้งหมดมาจาก server (readyProgress / readyTimeoutMs)
export default function ReadyFooter({ ready }: { ready: ReadyState }) {
  const { isHost } = useGameState();
  const styles = useThemedStyles(makeStyles);
  const { markReady, playAgain } = useGameActions();
  const [confirming, setConfirming] = useState(false);
  const { seconds } = useCountdown(ready.deadline, ready.readyTimeoutMs);
  const allReady = ready.totalPlayers > 0 && ready.readyCount >= ready.totalPlayers;

  return (
    <View style={styles.footer}>
      <Text style={styles.status}>
        {!allReady ? (
          <>
            กดพร้อมภายใน{' '}
            <Text testID="ready-timer-seconds" style={styles.secs}>
              {seconds}
            </Text>{' '}
            วินาที ·{' '}
          </>
        ) : null}
        <Text testID="ready-count">
          พร้อมแล้ว {ready.readyCount}/{ready.totalPlayers} คน
        </Text>
      </Text>
      {!allReady ? <TimerBar testID="ready-timer" deadline={ready.deadline} totalMs={ready.readyTimeoutMs} /> : null}
      <Button testID="ready-button" compact label={ready.alreadyReady ? 'รอผู้เล่นคนอื่น...' : 'พร้อมเล่นรอบต่อไป'} disabled={ready.alreadyReady} onPress={markReady} />
      {isHost ? <Button testID="end-game" compact label="จบเกม กลับห้องรอ (หัวห้อง)" variant="secondary" onPress={() => setConfirming(true)} /> : null}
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

const makeStyles = ({ colors: c, fonts: f }: Theme) =>
  StyleSheet.create({
    footer: { gap: 8, paddingTop: 8 },
    status: { color: c.muted, fontFamily: f.body, fontSize: 12.5, lineHeight: 18, textAlign: 'center' },
    secs: { color: c.ink, fontFamily: f.displaySemiBold },
  });

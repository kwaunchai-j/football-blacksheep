import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import Button from '../../components/Button';
import { TimerBar, TimerBox, formatClock, type TimerScheme } from '../../components/CountdownTimer';
import Plate, { PlateFill } from '../../components/Plate';
import { ANSWER_FLASH_MS, type HeadsEngine } from '../../game/headsupEngine';
import { SHAPE, type Theme } from '../../theme';
import { useTheme, useThemedStyles } from '../../useTheme';
import { useCardNameSize } from './cardNameSize';

// จอแนวนอนของรอบเล่น (UX-52 · UX-53 · UX-55 · UX-58 · `hready` `hplay` `htime` ใน `uxui/redesign-v2.html`)
// ตัวจับเวลา: ฟ้าแล้วแดงเมื่อเหลือ ≤ 10 วินาที ไม่มีช่วงเหลือง (UX-53 ตามที่อนุมัติ · ยังเปิดคำถามว่าจะให้เหมือนเกมห้องไหม) — ผลมีทั้งรูปและคำ ไม่พึ่งสีอย่างเดียว
// ไม่มีอนิเมชัน (แฟลช ถูก/ข้ามเป็นการสลับภาพนิ่ง) จึงไม่ต้องสลับโหมดลดการเคลื่อนไหว
export const COUNTDOWN_FROM = 3;
export const FLASH_MS = ANSWER_FLASH_MS;
export const LOW_TIME_SECONDS = 10;
export const HEADS_TIMER_SCHEME: TimerScheme = { dangerWithinSeconds: LOW_TIME_SECONDS };

export type SensorState = 'checking' | 'ok' | 'none';

function Landscape({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={[styles.root, { paddingTop: insets.top + 6, paddingBottom: insets.bottom + 10, paddingLeft: insets.left + 16, paddingRight: insets.right + 16 }]}>{children}</View>
  );
}

function ExitButton({ label, onPress, testID }: { label: string; onPress: () => void; testID: string }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.exit}>
      <PlateFill tone="edge" />
      <Text style={styles.exitText}>{label}</Text>
    </Pressable>
  );
}

// ---------- เตรียมตัว: นับ 3 วินาที (ยังไม่จับเวลาเล่น) ----------
export function HeadsUpReady({ summary, sensor, onDone, onCancel }: { summary: string; sensor: SensorState; onDone: () => void; onCancel: () => void }) {
  const styles = useThemedStyles(makeStyles);
  const [n, setN] = useState(COUNTDOWN_FROM);
  useEffect(() => {
    const t = setTimeout(() => (n > 1 ? setN(n - 1) : onDone()), 1000);
    return () => clearTimeout(t);
  }, [n, onDone]);
  return (
    <Landscape>
      <View style={styles.topRow}>
        <ExitButton testID="headsup-cancel" label="ยกเลิก" onPress={onCancel} />
        <Text numberOfLines={1} style={styles.topNote}>
          {summary}
        </Text>
      </View>
      <View style={styles.mid}>
        <Text accessibilityRole="header" style={styles.readyTitle}>
          ถือแนวนอน แปะที่หน้าผาก หันจอให้เพื่อน
        </Text>
        <Text testID="headsup-count" accessibilityLiveRegion="polite" style={styles.count}>
          {n}
        </Text>
        {sensor === 'none' ? (
          <Text testID="headsup-nosensor" style={styles.warnText}>
            เครื่องนี้ใช้การเอียงไม่ได้ — ให้เพื่อนแตะปุ่ม ข้าม / ถูก แทน
          </Text>
        ) : (
          <Text style={styles.muted}>ตั้งเครื่องให้ตรง · ก้มลง = ถูก · เงยขึ้น = ข้าม (ไม่หักแต้ม)</Text>
        )}
      </View>
    </Landscape>
  );
}

// ---------- กำลังเล่น / พักเกม ----------
export function HeadsUpPlay({ engine, sensor, onLeave }: { engine: HeadsEngine; sensor: SensorState; onLeave: () => void }) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const s = useSyncExternalStore(engine.subscribe, engine.get, engine.get);
  const [flash, setFlash] = useState<'hit' | 'pass' | null>(null);

  // จบเวลาด้วยนาฬิกา: เรียก tick เป็นระยะ (ถึงเวลา → engine จบเอง แล้วจอแม่พาไปหน้าหมดเวลา)
  useEffect(() => {
    if (s.status !== 'playing') return undefined;
    const t = setInterval(() => engine.tick(), 100);
    return () => clearInterval(t);
  }, [engine, s.status]);

  const length = s.card?.nameTh.length ?? 0;
  const nameSize = useCardNameSize(length <= 14 ? 70 : length <= 22 ? 52 : 38);

  // ตอบแล้วขึ้นแฟลชเต็มจอ "✓ ถูก"/"↷ ข้าม" ชั่วครู่ (การ์ดเลื่อนไปแล้ว — ชื่อใบถัดไปโผล่หลังแฟลช)
  const seenSeq = useRef(engine.get().answerSeq);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = engine.subscribe(() => {
      const next = engine.get();
      if (next.answerSeq === seenSeq.current) return;
      seenSeq.current = next.answerSeq;
      if (!next.lastResult) return;
      setFlash(next.lastResult);
      clearTimeout(timer);
      timer = setTimeout(() => setFlash(null), FLASH_MS);
    });
    return () => {
      stop();
      clearTimeout(timer);
    };
  }, [engine]);

  if (s.status === 'paused') {
    return (
      <Landscape>
        <View testID="headsup-paused" style={styles.mid}>
          <Text accessibilityRole="header" style={styles.pauseTitle}>
            พักเกมอยู่
          </Text>
          <Text style={styles.pauseStat}>
            เหลือ {formatClock(Math.ceil(s.remainingMs / 1000))} · ถูก {s.hits} · ข้าม {s.passes}
          </Text>
          <Text style={styles.muted}>ยกเครื่องกลับไปที่หน้าผาก แล้วให้เพื่อนกดเล่นต่อ</Text>
          <View style={styles.pauseButtons}>
            <Button testID="headsup-resume" label="เล่นต่อ" onPress={() => engine.resume()} />
            <Button testID="headsup-pause-leave" label="ออกจากเกม" variant="secondary" compact onPress={onLeave} />
          </View>
        </View>
      </Landscape>
    );
  }

  const card = s.card;
  const name = card?.nameTh ?? '';
  const locked = flash !== null;
  const hint = sensor === 'none' ? 'ใช้การเอียงไม่ได้ — แตะปุ่มแทน' : !s.armed ? 'ตั้งเครื่องกลับให้ตรง ก่อนเอียงใบต่อไป' : '';

  return (
    <Landscape>
      <View style={styles.topRow}>
        <ExitButton testID="headsup-leave" label="✕ ออก" onPress={onLeave} />
        <TimerBox testID="headsup-timer" clock size={56} deadline={s.deadline} totalMs={s.totalMs} scheme={HEADS_TIMER_SCHEME} />
        <Text testID="headsup-score" style={styles.score}>
          ถูก <Text style={styles.scoreHit}>{s.hits}</Text> · ข้าม <Text style={styles.scoreNum}>{s.passes}</Text>
        </Text>
      </View>
      <TimerBar testID="headsup-timer-bar" deadline={s.deadline} totalMs={s.totalMs} scheme={HEADS_TIMER_SCHEME} style={styles.bar} />

      {flash ? (
        <View style={[styles.flash, flash === 'hit' ? styles.flashHit : styles.flashPass]}>
          <Text testID="headsup-flash" accessibilityLiveRegion="assertive" style={[styles.flashText, flash === 'hit' ? styles.flashTextHit : null]}>
            {flash === 'hit' ? '✓ ถูก' : '↷ ข้าม'}
          </Text>
        </View>
      ) : (
        <View style={styles.mid}>
          {card?.hint ? <Text style={styles.cardHint}>{card.hint}</Text> : null}
          <Text testID="headsup-card" numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.6} allowFontScaling={false} style={[styles.cardName, { fontSize: nameSize, lineHeight: Math.round(nameSize * 1.3) }]}>
            {name}
          </Text>
        </View>
      )}

      <Text testID="headsup-hint" accessibilityLiveRegion="polite" style={styles.hint}>
        {hint}
      </Text>
      {/* ปุ่มแตะอยู่ด้านล่างเยื้องเข้า ไม่อยู่ขอบซ้ายขวาที่นิ้วคนถือจับ (UX-53) · ไม่รับระหว่างแฟลช (ชื่อใบถัดไปยังไม่ขึ้น) และ 300 ms หลังเปลี่ยนใบ (engine) */}
      <View style={styles.buttons}>
        <Button testID="headsup-pass" label="↷ ข้าม" variant="secondary" disabled={locked} onPress={() => engine.answer(s.index, 'pass', 'tap')} style={styles.answerBtn} />
        <Button testID="headsup-hit" label="✓ ถูก" accent={colors.success} disabled={locked} onPress={() => engine.answer(s.index, 'hit', 'tap')} style={styles.answerBtn} />
      </View>
    </Landscape>
  );
}

// ---------- หมดเวลา / การ์ดหมดชุด (UX-55) ----------
export function HeadsUpTimeUp({ reason, onView }: { reason: 'time' | 'cards'; onView: () => void }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <Landscape>
      <View style={styles.mid}>
        <Plate tone="on" style={styles.timeUpPlate}>
          <Text testID="headsup-timeup" accessibilityRole="header" accessibilityLiveRegion="assertive" style={styles.timeUp}>
            {reason === 'cards' ? 'การ์ดหมดชุด!' : 'หมดเวลา!'}
          </Text>
        </Plate>
        <Text style={styles.lowerTitle}>ลดเครื่องลงมาดูผล</Text>
        <View style={styles.viewBtn}>
          <Button testID="headsup-view-result" label="ดูผล" onPress={onView} />
        </View>
      </View>
    </Landscape>
  );
}

const makeStyles = ({ colors: c, fonts: f }: Theme) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: c.bg },
    topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 48 },
    topNote: { flex: 1, textAlign: 'right', color: c.muted, fontFamily: f.body, fontSize: 13.5 },
    exit: { minHeight: SHAPE.minTouch, minWidth: 84, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 },
    exitText: { color: c.ink, fontFamily: f.displayBold, fontSize: 15 },
    mid: { flex: 1, minHeight: 0, alignItems: 'center', justifyContent: 'center', gap: 10 },
    readyTitle: { color: c.ink, fontFamily: f.displayBold, fontSize: 28, lineHeight: 38, textAlign: 'center' },
    count: { color: c.primary, fontFamily: f.displayBold, fontSize: 110, lineHeight: 120 },
    muted: { color: c.muted, fontFamily: f.body, fontSize: 15, lineHeight: 22, textAlign: 'center' },
    warnText: { color: c.warn, fontFamily: f.bodySemiBold, fontSize: 16, lineHeight: 24, textAlign: 'center' },
    score: { minWidth: 150, textAlign: 'right', color: c.ink, fontFamily: f.displaySemiBold, fontSize: 18 },
    scoreHit: { color: c.success, fontFamily: f.displayBold },
    scoreNum: { color: c.ink, fontFamily: f.displayBold },
    bar: { marginTop: 4, marginHorizontal: 24 },
    cardHint: { color: c.muted, fontFamily: f.body, fontSize: 17, lineHeight: 24 },
    cardName: { color: c.ink, fontFamily: f.displayBold, textAlign: 'center', alignSelf: 'stretch' },
    flash: { flex: 1, marginTop: 8, alignItems: 'center', justifyContent: 'center' },
    flashHit: { backgroundColor: c.success },
    flashPass: { backgroundColor: c.surface, borderWidth: 3, borderColor: c.edge },
    flashText: { color: c.ink, fontFamily: f.displayBold, fontSize: 72, lineHeight: 88 },
    flashTextHit: { color: c.onPrimary },
    hint: { minHeight: 20, textAlign: 'center', color: c.warn, fontFamily: f.bodySemiBold, fontSize: 13.5, lineHeight: 20 },
    buttons: { flexDirection: 'row', gap: 24, paddingHorizontal: 40, paddingTop: 4 },
    answerBtn: { flex: 1 },
    pauseTitle: { color: c.ink, fontFamily: f.displayBold, fontSize: 34, lineHeight: 44 },
    pauseStat: { color: c.ink, fontFamily: f.displaySemiBold, fontSize: 20, lineHeight: 28 },
    pauseButtons: { width: 300, marginTop: 6, gap: 8 },
    timeUpPlate: { paddingVertical: 10, paddingHorizontal: 48 },
    timeUp: { color: c.onPrimary, fontFamily: f.displayBold, fontSize: 52, lineHeight: 66 },
    lowerTitle: { color: c.ink, fontFamily: f.displayBold, fontSize: 22, lineHeight: 30 },
    viewBtn: { width: 260 },
  });

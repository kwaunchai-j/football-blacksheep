import { Pressable, StyleSheet, Text, View } from 'react-native';

import Button from '../components/Button';
import { PlateFill } from '../components/Plate';
import RevealButton from '../components/RevealButton';
import RoomAvatar, { NameBar } from '../components/RoomAvatar';
import RoomFrame from '../components/RoomFrame';
import RoomResync from '../components/RoomResync';
import { useFrameCatalogMap } from '../frames/catalog';
import { frameAssetFor } from '../game/avatars';
import { useGameActions, useGameState } from '../game/gameContexts';
import { useRoomNames } from '../game/useRoomNames';
import type { Services } from '../services';
import type { Theme } from '../theme';
import { useThemedStyles } from '../useTheme';

// จอโหวตของโหมดแกะดำ (T-2101 · B-805) — เลือกคนที่ไม่ใช่ตัวเอง หรือ "ข้ามโหวตรอบนี้" · โหวตแล้วปิดปุ่มทั้งหมดและเน้นอันที่เลือก
// หน้าตาตามฉบับอนุมัติ 2026-12-08 (T-2804 · `uxui/redesign-v2.html` จอ "โหวต"): แถบบนบอกจำนวนที่โหวตแล้ว · แถวผู้เล่นเป็นแผ่นเอียง (ที่เลือก = กรอบฟ้า + ✓) · "ข้ามโหวตรอบนี้" ติดล่าง · **ไม่มีขั้นกดยืนยัน** (UX-35 ขั้นยืนยันโหวต ยังไม่ได้สร้าง — แตะชื่อแล้วส่งทันทีเหมือนเดิม)
//   สถานะ: ยังไม่เลือก · โหวตแล้ว (ที่เหลือจาง) · ข้ามโหวต · ชื่อ/คำใบ้ยาว (ขึ้นบรรทัดใหม่ ไม่ตัด) · ผู้เล่นไม่มีคำใบ้ (—)
// เวลาโหวต (review.md #130): ตัวจับเวลาตัวเดียวกับจอใบ้คำ ตำแหน่งเดียวกัน · คนที่โหวตแล้วยังเห็น · ครบเวลา server นับคนที่ไม่โหวตเป็นข้ามโหวต
// สถานะ optimistic: store ตั้ง votedFor ทันทีที่ส่งสำเร็จ (ส่งไม่ได้ตอนหลุดเชื่อมต่อ = ไม่ตั้ง + แจ้งเตือน) · ผลโหวตตัดสินที่ server (MA-13)
export default function VotingScreen({ services }: { services: Pick<Services, 'frames'> }) {
  const styles = useThemedStyles(makeStyles);
  const { voting, votedFor, pid } = useGameState();
  const { submitVote } = useGameActions();
  const assetUrls = useFrameCatalogMap(services.frames);
  const { who, toggle } = useRoomNames();
  if (!voting) return <RoomResync screen="voting" />;

  const hasVoted = votedFor !== null || voting.hasVoted;
  const choices = voting.players.filter((p) => p.id !== pid);
  // คำใบ้ของผู้เล่นแต่ละคนรวมเป็นบรรทัดเดียวใต้ชื่อ (ไม่รวมที่ข้าม) — ดึงด้วย id ของผู้ใบ้ ไม่ใช่ชื่อ (ชื่อซ้ำไม่ปนกัน)
  const cluesOf = (id: string) =>
    voting.clues
      .filter((c) => c.id === id && !c.skipped)
      .map((c) => c.clue)
      .join(' · ');

  return (
    <RoomFrame
      title="ใครคือแกะดำ?"
      subtitle={`โหวตแล้ว ${voting.votesIn} จาก ${voting.totalPlayers} คน`}
      subtitleTestID="votes-in"
      timer={voting.voteTimeoutMs && voting.deadline ? { deadline: voting.deadline, totalMs: voting.voteTimeoutMs, size: 48 } : undefined}
      gap={8}
      foot={
        <>
          <Button testID="vote-skip" compact label={votedFor === 'skip' ? 'ข้ามโหวตแล้ว' : 'ข้ามโหวตรอบนี้'} variant="secondary" disabled={hasVoted} onPress={() => submitVote('skip')} />
          {hasVoted ? (
            <Text testID="vote-sent" accessibilityLiveRegion="polite" style={styles.sent}>
              ส่งโหวตแล้ว รอเพื่อนคนอื่น...
            </Text>
          ) : null}
        </>
      }
    >
      <Text style={styles.sub}>ดูจากคำใบ้ทั้งหมด แล้วโหวตว่าใครน่าจะเป็นแกะดำ (ข้ามได้ถ้ายังไม่แน่ใจ)</Text>

      {choices.map((p) => {
        const selected = votedFor === p.id;
        const w = who(p.id, p.nickname);
        const locked = hasVoted || w.pending;
        return (
          // ปุ่ม "ดู" เป็นพี่น้องของช่องโหวต ไม่ซ้อนข้างใน — แตะดูต้องไม่กลายเป็นการโหวต
          <View key={p.id} style={[styles.choice, hasVoted && !selected && styles.dim]}>
            <PlateFill tone={selected ? 'line' : 'surface'} />
            <Pressable
              testID={`vote-${p.id}`}
              accessibilityRole="button"
              accessibilityLabel={w.pending ? 'กำลังตรวจรายชื่อที่คุณบล็อก' : `โหวต ${w.name}`}
              accessibilityState={{ selected, disabled: locked }}
              disabled={locked}
              onPress={() => submitVote(p.id)}
              style={styles.choiceMain}
            >
              <RoomAvatar who={w} avatar={p.avatar} size={44} frameAssetUrl={frameAssetFor(assetUrls, p.avatar)} />
              <View style={styles.nameBox}>
                {w.pending ? <NameBar /> : <Text style={styles.name}>{w.name}</Text>}
                {w.pending ? null : <Text style={styles.clues}>{w.covered ? 'คำใบ้ซ่อนไว้' : cluesOf(p.id) || '—'}</Text>}
                {w.blocked && !w.covered ? <Text style={styles.clues}>คุณบล็อกไว้</Text> : null}
              </View>
              <Text accessibilityElementsHidden importantForAccessibility="no" style={styles.tick}>
                {selected ? '✓' : ''}
              </Text>
            </Pressable>
            {w.blocked ? <RevealButton testID={`reveal-${p.id}`} revealed={!w.covered} onPress={() => toggle(w.key)} /> : null}
          </View>
        );
      })}
    </RoomFrame>
  );
}

const makeStyles = ({ colors: c, fonts: f }: Theme) =>
  StyleSheet.create({
    sub: { color: c.muted, fontFamily: f.body, fontSize: 13, lineHeight: 19 },
    choice: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 66, paddingHorizontal: 16 },
    choiceMain: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 66, paddingVertical: 8 },
    dim: { opacity: 0.5 },
    nameBox: { flex: 1, minWidth: 0 },
    name: { color: c.ink, fontFamily: f.displayBold, fontSize: 17, lineHeight: 24 },
    clues: { color: c.muted, fontFamily: f.body, fontSize: 13, lineHeight: 18 },
    tick: { width: 20, color: c.ink, fontFamily: f.displayBold, fontSize: 18, lineHeight: 24, textAlign: 'center' },
    sent: { color: c.muted, fontFamily: f.body, fontSize: 13, lineHeight: 19, textAlign: 'center' },
  });

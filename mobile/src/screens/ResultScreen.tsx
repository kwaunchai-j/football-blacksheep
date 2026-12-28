import { Pressable, StyleSheet, Text, View } from 'react-native';

import BetaFrameNotice from '../components/BetaFrameBanner';
import Confetti from '../components/Confetti';
import ModePicture from '../components/ModePicture';
import Plate, { plateInk } from '../components/Plate';
import RankList, { type RankRow } from '../components/RankList';
import ReadyFooter from '../components/ReadyFooter';
import RoomAvatar, { NameBar } from '../components/RoomAvatar';
import RoomFrame from '../components/RoomFrame';
import RoomResync from '../components/RoomResync';
import SectionTitle from '../components/SectionTitle';
import { useFrameCatalogMap } from '../frames/catalog';
import { frameAssetFor } from '../game/avatars';
import { useGameState } from '../game/gameContexts';
import type { ReadyState } from '../game/gameStore';
import { useRoomNames } from '../game/useRoomNames';
import type { Services } from '../services';
import type { Theme, ThemeColors } from '../theme';
import { useTheme, useThemedStyles } from '../useTheme';

// จอผลรอบของโหมดแกะดำ (T-2101 · B-807 B-808) — ผลทั้งหมดมาจาก roundResult ของ server (ไม่คำนวณเอง · MA-13)
// หน้าตาตามฉบับอนุมัติ 2026-12-08 (T-2804 · `uxui/redesign-v2.html` จอ "ผลรอบ"): หัวผล (เขียว = ชาวบ้านชนะ · แดง = แกะดำชนะ — มีข้อความบอกผลเสมอ) · การ์ดแกะดำพร้อมภาพแกะ · คำของสองฝ่ายเป็นแผ่นเอียง · คะแนนสะสมในห้อง · ปุ่มพร้อม/จบเกมติดล่าง
//   แถบ "ได้กรอบ Beta Tester" (UX-59 · T-2723 · อนุมัติ 2026-12-12): แถบเล็กใต้หัวผล แสดงเฉพาะครั้งแรกที่ server ส่ง betaFrameGranted (store ถือไว้ให้) · อยู่ในเนื้อหาเลื่อน ไม่บังปุ่มพร้อม/จบเกมที่ติดล่าง
// ไม่มี "เหรียญที่ได้" (B-817 ตกไป) และไม่มีตารางคะแนนฤดูกาล (§3.17) — มีแค่คะแนนสะสมในห้อง
const OUTCOME_META: Record<string, { title: string; sub: string; color: keyof ThemeColors }> = {
  villagers_win: { title: 'ชาวบ้านชนะ!', sub: 'จับแกะดำได้สำเร็จ', color: 'success' },
  blacksheep_win_survived: { title: 'แกะดำชนะ!', sub: 'ไม่มีใครจับได้', color: 'danger' },
};

export default function ResultScreen({ services }: { services: Pick<Services, 'frames'> }) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const { result, players, pid } = useGameState();
  const assetUrls = useFrameCatalogMap(services.frames);
  const { who, toggle } = useRoomNames();

  // ยิงเอฟเฟกต์ครั้งเดียวต่อผล (B-807) — Confetti เล่นตอนติดตั้ง และ key คงที่ตลอดผลเดียว (deadline ตั้งตอนรับ roundResult · readyProgress ไม่เปลี่ยน)
  const villagersWon = result?.outcome === 'villagers_win';
  const resultKey = result ? `${result.outcome}|${result.blacksheepNickname}|${result.deadline}` : null;

  if (!result) return <RoomResync screen="result" />;

  const base = OUTCOME_META[result.outcome] ?? { title: String(result.outcome ?? ''), sub: '', color: 'success' };
  // GR-6: แกะดำชนะเพราะโหวตไม่ได้ข้อสรุป — ใช้หัวผลเดิม เปลี่ยนแค่บรรทัดเหตุผล
  const meta = result.reason === 'inconclusive_limit' ? { ...base, sub: 'โหวตไม่ได้ข้อสรุปครบ 3 ครั้ง' } : base;
  const pointsByName = new Map<string, number>((result.pointsAwarded ?? []).map((p: { nickname: string; points: number }) => [p.nickname, p.points]));
  const me = players.find((p) => p.id === pid)?.nickname ?? null;
  const rows: RankRow[] = (result.scoreboard ?? []).map((r: RankRow) => ({
    nickname: r.nickname,
    points: r.points,
    avatar: r.avatar,
    delta: pointsByName.get(r.nickname) ? `+${pointsByName.get(r.nickname)}` : '',
  }));
  const blacksheep = players.find((p) => p.nickname === result.blacksheepNickname);
  const sheep = who(blacksheep?.id, result.blacksheepNickname ?? '');
  const out = result.eliminatedNickname ? who(null, result.eliminatedNickname) : null;

  return (
    <>
      <RoomFrame title="ผลรอบนี้" subtitle="โหมดแกะดำ" foot={<ReadyFooter ready={result as ReadyState} />}>
        <View style={styles.hero}>
          <Text testID="outcome-title" accessibilityRole="header" style={[styles.title, { color: colors[meta.color] }]}>
            {meta.title}
          </Text>
          <Text style={styles.sub}>{meta.sub}</Text>
          {out && !out.pending ? (
            <Text testID="eliminated" style={styles.small}>
              ผู้เล่นที่ถูกโหวตออก: {out.name}
            </Text>
          ) : null}
        </View>

        <BetaFrameNotice assetUrls={assetUrls} />

        {/* คนที่บล็อก: แตะการ์ดเพื่อดู/ซ่อนชื่อ (F-18 UX-67) */}
        <Pressable
          testID="sheep-card"
          accessible={sheep.blocked}
          accessibilityRole={sheep.blocked ? 'button' : undefined}
          accessibilityLabel={sheep.blocked ? `แกะดำคือ ${sheep.name} ${sheep.covered ? 'แตะเพื่อดูชื่อ' : 'แตะเพื่อซ่อนอีกครั้ง'}` : undefined}
          disabled={!sheep.blocked}
          onPress={() => toggle(sheep.key)}
        >
          <Plate tone="on" style={styles.sheepCard}>
            <ModePicture kind="sheep" selected width={96} />
            <View style={styles.sheepText}>
              <Text style={[styles.sheepCaption, { color: plateInk(colors, 'on') }]}>แกะดำคือ</Text>
              {sheep.pending ? (
                <NameBar />
              ) : (
                <Text testID="blacksheep-name" style={[styles.sheepName, sheep.covered && styles.sheepNameHidden, { color: plateInk(colors, 'on') }]}>
                  {sheep.name}
                </Text>
              )}
              {sheep.blocked ? <Text style={[styles.sheepCaption, { color: plateInk(colors, 'on') }]}>{sheep.covered ? 'แตะเพื่อดูชื่อ' : 'แตะเพื่อซ่อนอีกครั้ง'}</Text> : null}
            </View>
            <RoomAvatar who={sheep} avatar={blacksheep?.avatar} size={48} frameAssetUrl={frameAssetFor(assetUrls, blacksheep?.avatar)} />
          </Plate>
        </Pressable>

        <View style={styles.words}>
          <Plate tone="surface" style={styles.wordBox}>
            <Text style={styles.small}>คำของชาวบ้าน</Text>
            <Text testID="majority-word" style={styles.word}>
              {result.majorityWord}
            </Text>
          </Plate>
          <Plate tone="line" style={styles.wordBox}>
            <Text style={styles.small}>คำของแกะดำ</Text>
            <Text testID="blacksheep-word" style={styles.word}>
              {result.blacksheepWord}
            </Text>
          </Plate>
        </View>

        <View>
          <SectionTitle>คะแนนสะสมในห้องนี้</SectionTitle>
          <RankList rows={rows} highlightName={me} assetUrls={assetUrls} who={(name) => who(null, name)} />
        </View>
      </RoomFrame>
      {villagersWon && resultKey ? <Confetti key={resultKey} /> : null}
    </>
  );
}

const makeStyles = ({ colors: c, fonts: f }: Theme) =>
  StyleSheet.create({
    hero: { alignItems: 'center', gap: 2, paddingVertical: 4 },
    title: { fontFamily: f.displayBold, fontSize: 32, lineHeight: 42, textAlign: 'center' },
    sub: { color: c.muted, fontFamily: f.body, fontSize: 15, lineHeight: 22, textAlign: 'center' },
    small: { color: c.muted, fontFamily: f.body, fontSize: 13, lineHeight: 19 },
    sheepCard: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 20 },
    sheepText: { flex: 1, minWidth: 0 },
    sheepCaption: { fontFamily: f.body, fontSize: 13, lineHeight: 19 },
    sheepName: { fontFamily: f.displayBold, fontSize: 24, lineHeight: 32 },
    sheepNameHidden: { fontSize: 19, lineHeight: 27 },
    words: { flexDirection: 'row', gap: 4 },
    wordBox: { flex: 1, minWidth: 0, paddingVertical: 10, paddingHorizontal: 18 },
    word: { color: c.ink, fontFamily: f.displayBold, fontSize: 20, lineHeight: 28 },
  });

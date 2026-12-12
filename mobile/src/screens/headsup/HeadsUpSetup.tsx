import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path, Text as SvgText } from 'react-native-svg';

import AlertLine from '../../components/AlertLine';
import Button from '../../components/Button';
import Plate from '../../components/Plate';
import ScreenFrame from '../../components/ScreenFrame';
import SectionTitle from '../../components/SectionTitle';
import TopBar, { BackButton } from '../../components/TopBar';
import { TIME_OPTIONS, type HeadsCategory, type HeadsSeconds } from '../../game/headsup';
import { SHAPE, type Theme } from '../../theme';
import { useTheme, useThemedStyles } from '../../useTheme';

// จอตั้งค่าเกมทายนักเตะบนหัว (UX-51 · `hsetup` ใน `uxui/redesign-v2.html`) — จอเดียว: คำสั่งเอียง · เวลา 30/60/90 · หมวดฟรีเลือกได้หลายหมวด
// ไม่มีหมวดเสียเงิน/ราคา/แม่กุญแจ (RM-19: server กรองเหลือหมวดฟรีช่วง beta · แอปไม่ทำการซื้อ) · guest กับสมาชิกเห็นเหมือนกัน
// สถานะ: กำลังโหลด (โครงรอ) · ว่าง · โหลดไม่สำเร็จ/ออฟไลน์ + ลองใหม่ · ยังไม่เลือก (ปุ่มปิดพร้อมเหตุผล) · กำลังเตรียมการ์ด · ขอชุดไม่สำเร็จ
export type CategoryLoad =
  | { status: 'loading' }
  | { status: 'ready'; list: HeadsCategory[] }
  | { status: 'error'; message: string };

export type HeadsUpSetupProps = {
  categories: CategoryLoad;
  selected: ReadonlySet<string>;
  seconds: HeadsSeconds;
  starting: boolean;
  startError: string | null;
  onToggle: (code: string) => void;
  onSeconds: (s: HeadsSeconds) => void;
  onStart: () => void;
  onRetry: () => void;
  onBack: () => void;
};

export default function HeadsUpSetup({ categories, selected, seconds, starting, startError, onToggle, onSeconds, onStart, onRetry, onBack }: HeadsUpSetupProps) {
  const styles = useThemedStyles(makeStyles);
  const ready = categories.status === 'ready' && categories.list.length > 0;
  const none = ready && selected.size === 0;
  const canStart = ready && !none && !starting;

  return (
    <ScreenFrame
      top={<TopBar back={<BackButton testID="headsup-back" label="กลับหน้าแรก" onPress={onBack} />} title="ทายนักเตะบนหัว" subtitle="แปะมือถือที่หน้าผาก ให้เพื่อนใบ้" />}
      foot={
        <>
          {startError ? <AlertLine testID="headsup-start-error">{startError}</AlertLine> : null}
          <Button testID="headsup-start" label="เริ่มเลย" busy={starting} busyLabel="กำลังเตรียมการ์ด…" disabled={!canStart} onPress={onStart} />
          <Text style={styles.footNote}>{none ? 'เลือกอย่างน้อย 1 หมวด' : 'เล่นบนเครื่องเดียว · เริ่มแล้วถือเครื่องแนวนอน'}</Text>
        </>
      }
    >
      <View style={styles.words}>
        <Plate tone="line" style={styles.word}>
          <Text style={styles.wordHint}>ก้มเครื่องลง</Text>
          <Text style={[styles.wordMain, styles.wordOk]}>✓ ถูก</Text>
        </Plate>
        <Plate tone="line" style={styles.word}>
          <Text style={styles.wordHint}>เงยเครื่องขึ้น</Text>
          <Text style={styles.wordMain}>↷ ข้าม</Text>
        </Plate>
      </View>
      <Text style={styles.note}>ข้ามไม่หักแต้ม · มีปุ่ม ถูก / ข้าม ให้แตะบนจอด้วย</Text>

      <SectionTitle>เวลาต่อรอบ</SectionTitle>
      <View accessibilityRole="radiogroup" accessibilityLabel="เวลาต่อรอบ" style={styles.times}>
        {TIME_OPTIONS.map((s) => {
          const on = s === seconds;
          return (
            <Pressable
              key={s}
              testID={`headsup-time-${s}`}
              accessibilityRole="radio"
              accessibilityLabel={`${s} วินาที`}
              accessibilityState={{ selected: on, checked: on }}
              onPress={() => onSeconds(s)}
              style={styles.time}
            >
              <Plate tone={on ? 'on' : 'surface'} style={StyleSheet.absoluteFill} />
              <Text style={[styles.timeText, on && styles.timeTextOn]}>{on ? `✓ ${s} วิ` : `${s} วิ`}</Text>
            </Pressable>
          );
        })}
      </View>

      <SectionTitle aside={ready ? `เลือกแล้ว ${selected.size} หมวด` : undefined} asideTestID="headsup-picked-count">
        เลือกหมวดนักเตะ
      </SectionTitle>
      {categories.status === 'loading' ? (
        <View testID="headsup-categories-loading" accessibilityLiveRegion="polite" style={styles.block}>
          <Text style={styles.muted}>กำลังโหลดหมวด...</Text>
          {[1, 0.75, 0.55, 0.4].map((o) => (
            <Plate key={o} tone="surface" style={[styles.skeleton, { opacity: o }]} />
          ))}
        </View>
      ) : categories.status === 'error' ? (
        <View style={styles.block}>
          <AlertLine testID="headsup-categories-error">{categories.message}</AlertLine>
          <Button testID="headsup-categories-retry" label="ลองใหม่" variant="secondary" compact onPress={onRetry} />
        </View>
      ) : categories.list.length === 0 ? (
        <View testID="headsup-categories-empty" style={styles.empty}>
          <Text style={styles.emptyTitle}>ยังไม่มีหมวดให้เล่น</Text>
          <Text style={styles.muted}>ลองกลับมาใหม่ภายหลัง</Text>
        </View>
      ) : (
        <View style={styles.cats}>
          {categories.list.map((c) => (
            <CategoryRow key={c.code} category={c} on={selected.has(c.code)} onPress={() => onToggle(c.code)} />
          ))}
        </View>
      )}
    </ScreenFrame>
  );
}

function CategoryRow({ category: c, on, onPress }: { category: HeadsCategory; on: boolean; onPress: () => void }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <Pressable
      testID={`headsup-cat-${c.code}`}
      accessibilityRole="checkbox"
      accessibilityLabel={c.subtitle ? `${c.nameTh} · ${c.subtitle}` : c.nameTh}
      accessibilityState={{ checked: on }}
      onPress={onPress}
      style={[styles.cat, on && styles.catOn]}
    >
      {on ? <View pointerEvents="none" style={styles.catBar} /> : null}
      <Shirt category={c} />
      {/* ชื่อ ≤ 40 และคำอธิบาย ≤ 60 ตัว (validator ของ server) — ขึ้นบรรทัดใหม่ ไม่ตัด */}
      <View style={styles.catText}>
        <Text style={styles.catName}>{c.nameTh}</Text>
        {c.subtitle ? <Text style={styles.catSub}>{c.subtitle}</Text> : null}
      </View>
      <View style={[styles.box, on && styles.boxOn]}>{on ? <Text style={styles.boxMark}>✓</Text> : null}</View>
    </Pressable>
  );
}

// เสื้อวาดจากสี/เลขของหมวด (ค่าจาก server ตอนรัน ไม่ใช่สีที่ฝังในจอ) · ไม่มีค่า → ใช้สีของธีม
function Shirt({ category: c }: { category: HeadsCategory }) {
  const { colors, fonts } = useTheme();
  const kit = c.kitColor ?? colors.pitch;
  const trim = c.trimColor ?? colors.ink;
  return (
    <Svg width={34} height={34} viewBox="0 0 40 40" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Path d="M12 4h5c1 3 5 3 6 0h5l10 7-5 8-4-2v19H11V17l-4 2-5-8z" fill={kit} stroke={colors.edge} strokeWidth={1.5} />
      <Path d="M17 4c1 3 5 3 6 0" fill="none" stroke={trim} strokeWidth={2} />
      {c.shirtNo !== null ? (
        <SvgText x={20} y={29} textAnchor="middle" fill={trim} fontFamily={fonts.displayBold} fontSize={13}>
          {String(c.shirtNo)}
        </SvgText>
      ) : null}
    </Svg>
  );
}

const makeStyles = ({ colors: c, fonts: f }: Theme) =>
  StyleSheet.create({
    words: { flexDirection: 'row', gap: 4 },
    word: { flex: 1, paddingVertical: 10, paddingHorizontal: 18 },
    wordHint: { color: c.muted, fontFamily: f.body, fontSize: 13, lineHeight: 19 },
    wordMain: { color: c.ink, fontFamily: f.displayBold, fontSize: 20, lineHeight: 28 },
    wordOk: { color: c.success },
    note: { color: c.muted, fontFamily: f.body, fontSize: 13, lineHeight: 19, marginTop: -8 },
    times: { flexDirection: 'row', gap: 2, marginTop: -4 },
    time: { flex: 1, minHeight: 52, alignItems: 'center', justifyContent: 'center' },
    timeText: { color: c.ink, fontFamily: f.displayBold, fontSize: 17 },
    timeTextOn: { color: c.onPrimary },
    block: { gap: 10, marginTop: -4 },
    muted: { color: c.muted, fontFamily: f.body, fontSize: 13.5, lineHeight: 20, textAlign: 'center' },
    skeleton: { height: 48 },
    empty: { alignItems: 'center', gap: 4, paddingVertical: 24, paddingHorizontal: 8 },
    emptyTitle: { color: c.ink, fontFamily: f.displayBold, fontSize: 19, lineHeight: 26 },
    cats: { marginTop: -12 },
    cat: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingVertical: 4, paddingLeft: 4, paddingRight: 8, borderBottomWidth: 1, borderBottomColor: c.line },
    catOn: { backgroundColor: c.surface, paddingLeft: 10 },
    catBar: { position: 'absolute', top: 0, bottom: 0, left: 0, width: 4, backgroundColor: c.primary },
    catText: { flex: 1, minWidth: 0 },
    catName: { color: c.ink, fontFamily: f.displayBold, fontSize: 16, lineHeight: 22 },
    catSub: { color: c.muted, fontFamily: f.body, fontSize: 12, lineHeight: 16 },
    box: { width: 24, height: 24, borderWidth: 2, borderColor: c.edge, alignItems: 'center', justifyContent: 'center', borderRadius: SHAPE.radius },
    boxOn: { backgroundColor: c.primary, borderColor: c.primary },
    boxMark: { color: c.onPrimary, fontFamily: f.displayBold, fontSize: 15, lineHeight: 20 },
    footNote: { color: c.muted, fontFamily: f.body, fontSize: 13, lineHeight: 19, textAlign: 'center' },
  });

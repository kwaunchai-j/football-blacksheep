import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';

import AlertLine from '../../components/AlertLine';
import Button from '../../components/Button';
import Plate from '../../components/Plate';
import ScreenFrame from '../../components/ScreenFrame';
import SectionTitle from '../../components/SectionTitle';
import TopBar, { BackButton } from '../../components/TopBar';
import type { ImageSource } from '../../api/client';
import AuthImage from '../../components/AuthImage';
import { TIME_OPTIONS, type HeadsCategory, type HeadsSeconds } from '../../game/headsup';
import { ART_LIGHT, ART_NAME_BAND, inkOn, SHAPE, type Theme } from '../../theme';
import { useTheme, useThemedStyles } from '../../useTheme';
import CategoryArt, { artColors } from './CategoryArt';

// จอตั้งค่าเกมทายนักเตะบนหัว (UX-51 · `hsetup` ใน `uxui/redesign-v2.html`) — จอเดียว: หมวดเป็นช่องสี่เหลี่ยมใหญ่ 2 คอลัมน์ (ผู้ใช้ขอ 2026-12-19) เลือกได้หมวดเดียว · เวลา 30/60/90 อยู่แถบล่างคู่ปุ่มเริ่ม
// คำสั่งเอียงย่อเหลือบรรทัดเดียวใต้ปุ่ม — จอนับถอยหลังก่อนเล่นบอกซ้ำแบบเต็มอยู่แล้ว
// แสดงทุกหมวด · หมวดที่ยังไม่ได้ซื้อขึ้นแม่กุญแจ เลือกไม่ได้ แตะแล้วบอกเหตุผลในช่องนั้น (ผู้ใช้ตัดสิน 2026-12-19 แทน RM-19 ข้อ 1)
// ภาพในช่อง: รูปที่เจ้าของแอปวางไว้ที่ server/images/headsup/ · ไม่มีรูปหรือโหลดรูปไม่ได้ = เสื้อบอล (CategoryArt)
// ไม่แสดงราคา/ปุ่มซื้อ: แอปยังไม่มีจอซื้อหมวด — เปิดร้านเมื่อไรต้องเปลี่ยน LOCKED_REASON กับทางไปซื้อด้วย
// สถานะ: กำลังโหลด (โครงรอ) · ว่าง · โหลดไม่สำเร็จ/ออฟไลน์ + ลองใหม่ · ยังไม่เลือก (ปุ่มปิดพร้อมเหตุผล) · กำลังเตรียมการ์ด · ขอชุดไม่สำเร็จ
export type CategoryLoad =
  | { status: 'loading' }
  | { status: 'ready'; list: HeadsCategory[] }
  | { status: 'error'; message: string };

export type HeadsUpSetupProps = {
  categories: CategoryLoad;
  selected: string | null;
  seconds: HeadsSeconds;
  starting: boolean;
  startError: string | null;
  onPick: (code: string) => void;
  onSeconds: (s: HeadsSeconds) => void;
  onStart: () => void;
  onRetry: () => void;
  onBack: () => void;
  imageSource: (path: string | null) => ImageSource | null;
};

const LOCKED_REASON = 'ต้องซื้อก่อนเล่น\nยังไม่เปิดขาย';

export default function HeadsUpSetup({ categories, selected, seconds, starting, startError, onPick, onSeconds, onStart, onRetry, onBack, imageSource }: HeadsUpSetupProps) {
  const styles = useThemedStyles(makeStyles);
  const ready = categories.status === 'ready' && categories.list.length > 0;
  const [lockedTap, setLockedTap] = useState<string | null>(null); // หมวดล็อกที่เพิ่งแตะ — เปิดเหตุผลในช่องนั้นช่องเดียว
  const none = ready && selected === null;
  const canStart = ready && !none && !starting;

  return (
    <ScreenFrame
      top={<TopBar back={<BackButton testID="headsup-back" label="กลับหน้าแรก" onPress={onBack} />} title="ทายนักเตะบนหัว" subtitle="แปะมือถือที่หน้าผาก ให้เพื่อนใบ้" />}
      foot={
        <>
          <View style={styles.timeRow}>
            <Text style={styles.timeLabel}>เวลา</Text>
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
          </View>
          {startError ? <AlertLine testID="headsup-start-error">{startError}</AlertLine> : null}
          <Button testID="headsup-start" label="เริ่มเลย" busy={starting} busyLabel="กำลังเตรียมการ์ด…" disabled={!canStart} onPress={onStart} />
          <Text style={styles.footNote}>{none ? 'เลือก 1 หมวดก่อนเริ่ม' : 'ถือแนวนอน · ก้มลง = ถูก · เงยขึ้น = ข้าม'}</Text>
        </>
      }
    >
      <SectionTitle aside={ready ? 'เลือกได้ 1 หมวด' : undefined} asideTestID="headsup-pick-rule">
        เลือกหมวดนักเตะ
      </SectionTitle>
      {categories.status === 'loading' ? (
        <View testID="headsup-categories-loading" accessibilityLiveRegion="polite" style={styles.block}>
          <Text style={styles.muted}>กำลังโหลดหมวด...</Text>
          <View style={styles.grid}>
            {[1, 0.8, 0.6, 0.4].map((o) => (
              <View key={o} style={[styles.cell, styles.skeleton, { opacity: o }]}>
                <View style={styles.square} />
              </View>
            ))}
          </View>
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
        <View accessibilityRole="radiogroup" accessibilityLabel="หมวดนักเตะ" style={styles.grid}>
          {categories.list.map((c) => (
            <CategoryTile
              key={c.code}
              category={c}
              image={imageSource(c.imagePath)}
              on={c.owned && c.code === selected}
              showReason={!c.owned && c.code === lockedTap}
              onPress={() => {
                setLockedTap(c.owned ? null : c.code);
                if (c.owned) onPick(c.code);
              }}
            />
          ))}
        </View>
      )}
    </ScreenFrame>
  );
}

function CategoryTile({ category: c, image, on, showReason, onPress }: { category: HeadsCategory; image: ImageSource | null; on: boolean; showReason: boolean; onPress: () => void }) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const locked = !c.owned;
  const [shown, setShown] = useState<string | null>(null); // path ของรูปที่โหลดเสร็จแล้ว — ก่อนนั้น/โหลดไม่ได้ เห็นเสื้อ
  const photo = image !== null && shown === c.imagePath;
  const [tall, setTall] = useState(false); // ชื่อเกิน 2 บรรทัดพาดลงบนตัวเสื้อ อ่านยาก → รองด้วยแถบมืดเหมือนบนรูป
  const band = photo || tall;
  const label = c.subtitle ? `${c.nameTh} · ${c.subtitle}` : c.nameTh;
  return (
    <Pressable
      testID={`headsup-cat-${c.code}`}
      accessibilityRole="radio"
      accessibilityLabel={locked ? `${label} · ล็อกอยู่ ยังไม่ได้ซื้อ` : label}
      accessibilityState={{ selected: on, checked: on, disabled: locked }}
      onPress={onPress}
      style={({ pressed }) => [styles.cell, styles.tile, on && styles.tileOn, pressed && styles.tilePressed]}
    >
      <View style={styles.square} />
      <View testID={`headsup-picture-${c.code}`} style={styles.picture}>
        <CategoryArt category={c} />
        {image ? (
          <AuthImage
            testID={`headsup-image-${c.code}`}
            source={image}
            resizeMode="cover"
            resizeMethod="resize" // Android: ย่อตอนถอดรหัส — รูปกล้องใบใหญ่ไม่กินหน่วยความจำ
            onLoad={() => setShown(c.imagePath)}
            onError={() => setShown(null)}
            style={[StyleSheet.absoluteFill, styles.photo, !photo && styles.photoHidden]}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          />
        ) : null}
        {locked ? <View testID={`headsup-dim-${c.code}`} pointerEvents="none" style={[StyleSheet.absoluteFill, styles.dim]} /> : null}
        {/* ชื่อ ≤ 40 ตัว (validator ของ server) — ขึ้นบรรทัดใหม่ ไม่ตัด · ชื่อกับป้ายเรียงต่อกัน ไม่วางทับ: ไม่พอที่เมื่อไรช่องสูงขึ้นเอง (#98) */}
        <Text
          maxFontSizeMultiplier={1.3}
          onTextLayout={(e) => setTall(e.nativeEvent.lines.length > 2)}
          style={[styles.tileName, band && styles.tileNameBand, { color: locked || band ? ART_LIGHT : inkOn(artColors(c, colors).bg) }]}
        >
          {c.nameTh}
        </Text>
        {showReason ? (
          <Text testID={`headsup-locked-reason-${c.code}`} accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.3} style={styles.reason}>
            {LOCKED_REASON}
          </Text>
        ) : locked ? (
          <View testID={`headsup-lock-${c.code}`} style={styles.badge}>
            <LockIcon />
            <Text style={styles.badgeText}>ล็อก</Text>
          </View>
        ) : on ? (
          <View testID={`headsup-on-${c.code}`} style={[styles.badge, styles.badgeOn]}>
            <Text style={[styles.badgeText, styles.badgeTextOn]}>✓ เลือก</Text>
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

function LockIcon() {
  const { colors } = useTheme();
  return (
    <Svg width={16} height={18} viewBox="0 0 16 18" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Path d="M4 8V5.5a4 4 0 0 1 8 0V8" fill="none" stroke={colors.ink} strokeWidth={2} />
      <Rect x={1.5} y={8} width={13} height={9} rx={1.5} fill={colors.ink} />
    </Svg>
  );
}

const makeStyles = ({ colors: c, fonts: f }: Theme) =>
  StyleSheet.create({
    timeRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    timeLabel: { color: c.muted, fontFamily: f.bodySemiBold, fontSize: 14, lineHeight: 20 },
    times: { flex: 1, flexDirection: 'row', gap: 2 },
    time: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
    timeText: { color: c.ink, fontFamily: f.displayBold, fontSize: 16 },
    timeTextOn: { color: c.onPrimary },
    block: { gap: 10, marginTop: -4 },
    muted: { color: c.muted, fontFamily: f.body, fontSize: 13.5, lineHeight: 20, textAlign: 'center' },
    skeleton: { backgroundColor: c.surface, borderWidth: 6, borderColor: c.bg, borderRadius: 20 },
    empty: { alignItems: 'center', gap: 4, paddingVertical: 24, paddingHorizontal: 8 },
    emptyTitle: { color: c.ink, fontFamily: f.displayBold, fontSize: 19, lineHeight: 26 },
    grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 2, marginTop: -8, marginHorizontal: -4 },
    cell: { width: '49.6%', flexDirection: 'row' },
    // ตัวค้ำ: ไม่กินที่แนวนอน แต่ดันช่องให้สูงอย่างน้อยเท่าความกว้าง — ใช้แทน aspectRatio ของช่อง ซึ่งตรึงความสูงจนชื่อยาวถูกตัด
    square: { width: '100%', aspectRatio: 1, marginRight: '-100%' },
    // ขอบจองที่ไว้ทุกช่อง เลือกแล้วแค่เปลี่ยนสี ภาพจึงไม่ขยับ
    tile: { padding: 2, borderWidth: 4, borderColor: c.bg, borderRadius: 20 },
    tileOn: { borderColor: c.primary },
    tilePressed: { opacity: 0.85 },
    picture: { width: '100%', borderRadius: 14, overflow: 'hidden', borderWidth: 1, borderColor: c.line },
    photo: { width: '100%', height: '100%' },
    photoHidden: { opacity: 0 },
    dim: { backgroundColor: c.scrim, opacity: 0.7 },
    tileName: { paddingTop: 9, paddingBottom: 7, paddingHorizontal: 11, fontFamily: f.displayBold, fontSize: 19, lineHeight: 26 },
    tileNameBand: { backgroundColor: ART_NAME_BAND },
    badge: { alignSelf: 'flex-start', margin: 8, marginTop: 'auto', flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 9, paddingVertical: 3, borderRadius: SHAPE.radius, backgroundColor: c.bg },
    badgeOn: { backgroundColor: c.primary },
    badgeText: { color: c.ink, fontFamily: f.bodySemiBold, fontSize: 13, lineHeight: 20 },
    badgeTextOn: { color: c.onPrimary },
    reason: { margin: 8, marginTop: 'auto', paddingHorizontal: 9, paddingVertical: 6, borderRadius: SHAPE.radius, backgroundColor: c.bg, color: c.ink, fontFamily: f.bodySemiBold, fontSize: 13, lineHeight: 19 },
    footNote: { color: c.muted, fontFamily: f.body, fontSize: 13, lineHeight: 19, textAlign: 'center' },
  });

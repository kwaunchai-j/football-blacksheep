import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import type { AvatarInfo } from '../../api/auth';
import AlertLine from '../../components/AlertLine';
import { BETA_BANNER_TEXT, BetaFrameBanner } from '../../components/BetaFrameBanner';
import Button from '../../components/Button';
import Plate from '../../components/Plate';
import ScreenFrame from '../../components/ScreenFrame';
import SectionTitle from '../../components/SectionTitle';
import type { JudgedCard } from '../../game/headsupEngine';
import type { Theme } from '../../theme';
import { useTheme, useThemedStyles } from '../../useTheme';

// สรุปผลทายนักเตะบนหัว (UX-56 · UX-59 · `hsummary` ใน `uxui/redesign-v2.html`)
// ผลแสดงเสมอไม่ว่า /finish ตอบอะไร · ไม่ส่ง/ไม่บันทึกคะแนน · กล่องกรอบ beta ตามสถานะของ /finish:
//   กำลังบันทึก · ได้ครั้งแรก (`newlyGranted`) · มีอยู่แล้ว · ไม่นับเป็นเกมที่เล่นจบ (400) · บันทึกไม่สำเร็จ + ลองอีกครั้ง
//   `granted` เป็นจริงทุกครั้งที่ตรวจผ่าน จึงไม่ใช้ตัดสินว่า "ได้กรอบใหม่" — ใช้ `newlyGranted` (review #56)
// full mode (betaFrame ปิด): granted = false → ไม่แสดงกล่องกรอบเลย
export const BETA_FRAME_CODE = 'beta_tester';
export const HAS_FRAME_TEXT = 'คุณมีกรอบ Beta Tester แล้ว';
export const NOT_COUNTED_TEXT = 'ไม่นับเป็นเกมที่เล่นจบ';
export const FINISH_FAILED_TEXT = 'บันทึกกรอบไม่สำเร็จ ลองใหม่';

export type FinishState = { status: 'saving' } | { status: 'done'; granted: boolean; newlyGranted: boolean } | { status: 'notCounted' } | { status: 'failed' };

export type HeadsUpSummaryProps = {
  judged: readonly JudgedCard[];
  hits: number;
  passes: number;
  seconds: number;
  finish: FinishState;
  /** features.betaFrame — ปิด (โหมด full) = ไม่แสดงกล่องกรอบเลย ไม่ว่า /finish ตอบอะไร */
  frameEnabled: boolean;
  isMember: boolean;
  userName?: string;
  avatar?: AvatarInfo;
  frameAssetUrl: string | null;
  againBusy: boolean;
  againError: string | null;
  onRetryFinish: () => void;
  onProfile: () => void;
  onAgain: () => void;
  onSettings: () => void;
  onHome: () => void;
};

export default function HeadsUpSummary(p: HeadsUpSummaryProps) {
  const styles = useThemedStyles(makeStyles);
  return (
    <ScreenFrame
      gap={14}
      foot={
        <>
          {p.againError ? <AlertLine testID="headsup-again-error">{p.againError}</AlertLine> : null}
          <Button testID="headsup-again" label="เล่นอีกรอบ" busy={p.againBusy} busyLabel="กำลังเตรียมการ์ด…" onPress={p.onAgain} />
          <View style={styles.duo}>
            <Button testID="headsup-settings" label="เปลี่ยนหมวด/เวลา" variant="secondary" compact disabled={p.againBusy} onPress={p.onSettings} style={styles.duoBtn} />
            <Button testID="headsup-home" label="กลับหน้าแรก" variant="secondary" compact disabled={p.againBusy} onPress={p.onHome} style={styles.duoBtn} />
          </View>
        </>
      }
    >
      <View style={styles.score}>
        <Text style={styles.scoreLabel}>ทายถูก</Text>
        <Text testID="headsup-hits" accessibilityLabel={`ทายถูก ${p.hits} ใบ`} style={styles.scoreNum}>
          {p.hits}
        </Text>
        <Text testID="headsup-totals" style={styles.scoreLabel}>
          จาก {p.judged.length} ใบ · ข้าม {p.passes} ใบ · {p.seconds} วินาที
        </Text>
      </View>

      <FrameBlock {...p} />

      <SectionTitle>การ์ดรอบนี้</SectionTitle>
      {p.judged.length === 0 ? (
        <Text testID="headsup-no-cards" style={styles.empty}>
          ยังไม่มีการ์ดที่ตัดสินในรอบนี้
        </Text>
      ) : (
        <View style={styles.rows}>
          {p.judged.map((j, i) => (
            <View key={`${j.card.id}-${i}`} testID={`headsup-row-${i}`} style={styles.row}>
              <Text style={[styles.mark, j.result === 'hit' ? styles.markHit : styles.markPass]}>{j.result === 'hit' ? '✓' : '↷'}</Text>
              {/* ชื่อยาวขึ้นบรรทัดใหม่ ไม่ตัดทิ้ง */}
              <Text style={[styles.name, j.result === 'pass' && styles.namePass]}>{j.card.nameTh}</Text>
              <Text style={styles.verdict}>{j.result === 'hit' ? 'ถูก' : 'ข้าม'}</Text>
            </View>
          ))}
        </View>
      )}
    </ScreenFrame>
  );
}

function FrameBlock({ frameEnabled, finish, isMember, userName, avatar, frameAssetUrl, onRetryFinish, onProfile }: HeadsUpSummaryProps) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();

  if (!frameEnabled) return null;
  if (finish.status === 'saving') {
    return (
      <Plate tone="surface" testID="headsup-frame-saving" accessible accessibilityRole="progressbar" accessibilityLabel="กำลังบันทึกกรอบ" style={styles.earn}>
        <ActivityIndicator color={colors.primary} />
        <Text style={styles.earnTitle}>กำลังบันทึกกรอบ…</Text>
      </Plate>
    );
  }
  if (finish.status === 'failed') {
    return (
      <Plate tone="surface" testID="headsup-frame-failed" accessibilityRole="alert" style={styles.earn}>
        <View style={styles.earnText}>
          <Text style={[styles.earnTitle, { color: colors.danger }]}>✕ {FINISH_FAILED_TEXT}</Text>
          <Text style={styles.earnSub}>ผลเกมยังอยู่ครบ</Text>
        </View>
        <View style={styles.retry}>
          <Button testID="headsup-finish-retry" label="ลองอีกครั้ง" variant="secondary" compact onPress={onRetryFinish} />
        </View>
      </Plate>
    );
  }
  if (finish.status === 'notCounted') {
    return (
      <Plate tone="surface" testID="headsup-frame-notcounted" accessibilityRole="alert" style={styles.earn}>
        <View style={styles.earnText}>
          <Text style={styles.earnTitle}>{NOT_COUNTED_TEXT}</Text>
          <Text style={styles.earnSub}>รอบนี้ไม่ได้ใช้รับกรอบ</Text>
        </View>
      </Plate>
    );
  }
  if (!finish.granted) return null;

  return (
    <View style={styles.bannerWrap}>
      <BetaFrameBanner
        testID="headsup-frame-banner"
        name={userName}
        avatar={avatar}
        frameCode={BETA_FRAME_CODE}
        frameAssetUrl={frameAssetUrl}
        text={finish.newlyGranted ? BETA_BANNER_TEXT : HAS_FRAME_TEXT}
        hint={isMember ? 'เลือกใส่ได้ที่ โปรไฟล์ › กรอบ' : 'ระบบใส่ให้บนบัญชี guest นี้'}
      />
      {isMember ? (
        <Pressable testID="headsup-to-profile" accessibilityRole="link" accessibilityLabel="ไปที่โปรไฟล์" onPress={onProfile} style={styles.link}>
          <Text style={styles.linkText}>ไปที่โปรไฟล์</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const makeStyles = ({ colors: c, fonts: f }: Theme) =>
  StyleSheet.create({
    score: { alignItems: 'center', paddingTop: 8 },
    scoreLabel: { color: c.muted, fontFamily: f.body, fontSize: 14.5, lineHeight: 22, textAlign: 'center' },
    scoreNum: { color: c.success, fontFamily: f.displayBold, fontSize: 88, lineHeight: 96 },
    earn: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 76, paddingVertical: 12, paddingHorizontal: 20 },
    earnText: { flex: 1, minWidth: 0, gap: 2 },
    earnTitle: { flexShrink: 1, color: c.ink, fontFamily: f.displayBold, fontSize: 15, lineHeight: 21 },
    earnSub: { color: c.muted, fontFamily: f.body, fontSize: 12.5, lineHeight: 18 },
    retry: { width: 120 },
    bannerWrap: { gap: 2 },
    link: { minHeight: 44, alignSelf: 'flex-end', justifyContent: 'center', paddingHorizontal: 12 },
    linkText: { color: c.primary, fontFamily: f.bodyMedium, fontSize: 14.5, textDecorationLine: 'underline' },
    empty: { color: c.muted, fontFamily: f.body, fontSize: 13.5, lineHeight: 20, textAlign: 'center' },
    rows: { marginTop: -14 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: c.line },
    mark: { width: 20, fontFamily: f.displayBold, fontSize: 16, textAlign: 'center' },
    markHit: { color: c.success },
    markPass: { color: c.muted },
    name: { flex: 1, minWidth: 0, color: c.ink, fontFamily: f.bodySemiBold, fontSize: 15, lineHeight: 22 },
    namePass: { color: c.muted },
    verdict: { color: c.muted, fontFamily: f.body, fontSize: 12.5 },
    duo: { flexDirection: 'row', gap: 8 },
    duoBtn: { flex: 1 },
  });

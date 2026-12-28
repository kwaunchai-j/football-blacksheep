// โปรไฟล์ › ผู้เล่นที่คุณบล็อก (F-18 ST-16 · design.md BL-2 · UX-68) — ทางเดียวที่ยกเลิกบล็อกได้
// แสดงชื่อและรูปปัจจุบัน (ผู้บล็อกเลือกเปิดดูเอง จึงไม่ซ่อน) · "ยกเลิกบล็อก" แตะครั้งเดียว ไม่ถามซ้ำ (บล็อกใหม่ได้ในห้อง)
import { useContext, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { fetchBlocks, removeBlock, type BlockedUser } from '../api/account';
import AlertLine from '../components/AlertLine';
import Button from '../components/Button';
import OfflineBar from '../components/OfflineBar';
import PlayerAvatar from '../components/PlayerAvatar';
import Plate, { PlateFill } from '../components/Plate';
import ScreenFrame from '../components/ScreenFrame';
import SectionTitle from '../components/SectionTitle';
import TopBar, { BackButton } from '../components/TopBar';
import { useFrameCatalogMap } from '../frames/catalog';
import { frameAssetFor } from '../game/avatars';
import { GameActionsContext } from '../game/gameContexts';
import type { Services } from '../services';
import type { Theme } from '../theme';
import { useTheme, useThemedStyles } from '../useTheme';
import { useOnline } from '../useOnline';

export const UNBLOCK_FAILED = 'ยกเลิกบล็อกไม่สำเร็จ กรุณาลองใหม่';

export default function BlockedPlayersScreen({ services, onBack }: { services: Pick<Services, 'api' | 'frames'>; onBack: () => void }) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const notices = useContext(GameActionsContext);
  const online = useOnline();
  const assetUrls = useFrameCatalogMap(services.frames);
  const [people, setPeople] = useState<BlockedUser[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [removing, setRemoving] = useState<number | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    let live = true;
    fetchBlocks(services.api)
      .then((list) => {
        if (!live) return;
        setPeople(Array.isArray(list) ? list : []);
        setFailed(false);
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [services.api, attempt]);

  function retry() {
    setFailed(false);
    setAttempt((n) => n + 1);
  }

  async function unblock(person: BlockedUser) {
    if (removing !== null) return;
    setRemoving(person.userId);
    try {
      await removeBlock(services.api, person.userId);
      if (mounted.current) setPeople((list) => list?.filter((p) => p.userId !== person.userId) ?? null);
      notices?.notify('success', `ยกเลิกบล็อก ${person.publicName} แล้ว · ถ้าอยู่ห้องเดียวกันจะเห็นชื่อและคำใบ้ตามปกติ`);
    } catch {
      notices?.notify('error', UNBLOCK_FAILED);
    } finally {
      if (mounted.current) setRemoving(null);
    }
  }

  return (
    <ScreenFrame
      top={
        <>
          <TopBar title="ผู้เล่นที่คุณบล็อก" subtitle={people ? `${people.length} คน` : undefined} back={<BackButton testID="blocked-back" label="กลับ" onPress={onBack} />} />
          {online ? null : <OfflineBar>ไม่มีอินเทอร์เน็ต · ต่อเน็ตแล้วรายชื่อจึงจะโหลด</OfflineBar>}
        </>
      }
    >
      <Text style={styles.small}>
        คนที่คุณบล็อกจะไม่ถูกจับคู่กับคุณในการสุ่มหาผู้เล่น และในห้องที่ใส่รหัส ชื่อ รูป และคำใบ้ของเขาจะถูกซ่อน (แตะเพื่อดูได้) · เขาไม่รู้ว่าถูกบล็อก
      </Text>

      {people === null ? (
        failed || !online ? (
          <View style={styles.errorBlock}>
            <AlertLine testID="blocked-error">{online ? 'โหลดรายชื่อไม่สำเร็จ' : 'โหลดรายชื่อไม่ได้ เพราะไม่มีอินเทอร์เน็ต'}</AlertLine>
            <Button testID="blocked-retry" compact label="ลองใหม่" variant="secondary" disabled={!online} onPress={retry} />
          </View>
        ) : (
          <View>
            <Text testID="blocked-loading" accessibilityLiveRegion="polite" style={styles.loading}>
              กำลังโหลด…
            </Text>
            <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.skeletons}>
              {[1, 0.88, 0.76, 0.64].map((o) => (
                <Plate key={o} tone="surface" style={[styles.skeleton, { opacity: o }]} />
              ))}
            </View>
          </View>
        )
      ) : people.length === 0 ? (
        <View testID="blocked-empty" style={styles.empty}>
          <Text style={styles.emptyTitle}>ยังไม่ได้บล็อกใคร</Text>
          <Text style={styles.emptyText}>เจอผู้เล่นที่ไม่อยากเห็น กด “บล็อก” ข้างชื่อเขาในห้องได้</Text>
        </View>
      ) : (
        <View>
          <SectionTitle aside={`${people.length} คน`}>รายชื่อ</SectionTitle>
          {people.map((p) => (
            <View key={p.userId} testID={`blocked-${p.userId}`} style={styles.row}>
              <PlayerAvatar name={p.publicName} avatar={p.avatar} size={44} frameAssetUrl={frameAssetFor(assetUrls, p.avatar)} />
              <Text style={styles.name}>{p.publicName}</Text>
              <Pressable
                testID={`unblock-${p.userId}`}
                accessibilityRole="button"
                accessibilityLabel={`ยกเลิกบล็อก ${p.publicName}`}
                accessibilityState={{ disabled: removing !== null || !online, busy: removing === p.userId }}
                disabled={removing !== null || !online}
                onPress={() => void unblock(p)}
                style={styles.unblock}
              >
                <PlateFill tone="edge" />
                {removing === p.userId ? <ActivityIndicator color={colors.ink} /> : null}
                <Text style={styles.unblockText}>{removing === p.userId ? 'กำลังยกเลิก…' : 'ยกเลิกบล็อก'}</Text>
              </Pressable>
            </View>
          ))}
        </View>
      )}
    </ScreenFrame>
  );
}

const makeStyles = ({ colors: c, fonts: f }: Theme) =>
  StyleSheet.create({
    small: { color: c.muted, fontFamily: f.body, fontSize: 13, lineHeight: 19 },
    errorBlock: { gap: 12 },
    loading: { color: c.muted, fontFamily: f.body, fontSize: 14, lineHeight: 20, textAlign: 'center', paddingBottom: 10 },
    skeletons: { gap: 14 },
    skeleton: { height: 48 },
    empty: { alignItems: 'center', paddingVertical: 36, paddingHorizontal: 8, gap: 6 },
    emptyTitle: { color: c.ink, fontFamily: f.displayBold, fontSize: 20, lineHeight: 28 },
    emptyText: { color: c.muted, fontFamily: f.body, fontSize: 13, lineHeight: 19, textAlign: 'center' },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 60, paddingVertical: 6, paddingHorizontal: 4, borderBottomWidth: 1, borderBottomColor: c.line },
    name: { flex: 1, minWidth: 0, color: c.ink, fontFamily: f.bodySemiBold, fontSize: 15, lineHeight: 22 },
    unblock: { minWidth: 116, minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 12 },
    unblockText: { color: c.ink, fontFamily: f.displayBold, fontSize: 14, lineHeight: 20 },
  });

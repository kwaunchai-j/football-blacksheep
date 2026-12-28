// บัญชีรอลบ (F-18 ST-12 · ST-20 · design.md DL-2 · DL-3 · DL-7 · UX-65) — จอเดียวที่เข้าได้ระหว่างรอ: ไม่มีเมนู ไม่มีปุ่มกลับ
// ยกเลิกการลบ · สมาชิก: ออกจากระบบ · guest: เริ่มเป็น guest ใหม่ (ถามก่อน — บัญชีเดิมจะกู้ไม่ได้อีก)
import { useContext, useEffect, useRef, useState } from 'react';
import { BackHandler, Platform, StyleSheet, Text, View } from 'react-native';

import type { DeletionActions } from '../auth/deletionActions';
import { formatDueAt, timeLeft } from '../auth/deletionDate';
import type { PendingDeletion } from '../auth/deletionStore';
import AlertLine from '../components/AlertLine';
import Button from '../components/Button';
import ConfirmDialog from '../components/ConfirmDialog';
import Logo from '../components/LogoC';
import Plate from '../components/Plate';
import PolicyLink from '../components/PolicyLink';
import ScreenFrame from '../components/ScreenFrame';
import WarnBox from '../components/WarnBox';
import { GameActionsContext } from '../game/gameContexts';
import type { Theme } from '../theme';
import { useThemedStyles } from '../useTheme';
import { useOnline } from '../useOnline';

export const CANCEL_FAILED = 'ยกเลิกการลบไม่สำเร็จ บัญชียังรอลบอยู่ กรุณาลองใหม่';
export const CANCEL_DONE = 'ยกเลิกการลบบัญชีแล้ว กำลังพาเข้าแอป…';
export const NEW_GUEST_FAILED = 'เริ่ม guest ใหม่ไม่สำเร็จ กรุณาลองใหม่';

export default function DeletionPendingScreen({
  pending,
  actions,
  apiBaseUrl,
}: {
  pending: Extract<PendingDeletion, { status: 'pending' | 'gone' }>;
  actions: Pick<DeletionActions, 'cancel' | 'startNewGuest' | 'leave'>;
  apiBaseUrl: string;
}) {
  const styles = useThemedStyles(makeStyles);
  const notices = useContext(GameActionsContext);
  const online = useOnline();
  const [busy, setBusy] = useState<'cancel' | 'new' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [expired, setExpired] = useState(false);
  const [confirmingNew, setConfirmingNew] = useState(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  // ปุ่มย้อนกลับของ Android ไม่พาออกจากจอนี้
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => sub.remove();
  }, []);

  const web = Platform.OS === 'web';

  if (pending.status === 'gone') {
    return (
      <ScreenFrame
        foot={
          <>
            <Button testID="deletion-to-login" label="กลับไปหน้าเข้าสู่ระบบ" onPress={actions.leave} />
            <PolicyLink apiBaseUrl={apiBaseUrl} />
          </>
        }
      >
        <View style={styles.body}>
          <Logo />
          <View>
            <Text testID="deletion-gone" accessibilityRole="header" style={styles.title}>
              บัญชีนี้ถูกลบแล้ว
            </Text>
            <Text style={styles.muted}>ครบ 7 วันแล้ว ข้อมูลของบัญชีนี้ถูกลบถาวร ขอบคุณที่เล่นกับเรา · อยากเล่นอีกครั้งเริ่มใหม่ด้วยบัญชีใหม่ได้เลย</Text>
          </View>
        </View>
      </ScreenFrame>
    );
  }

  const { guest, deletionDueAt } = pending;
  const left = timeLeft(deletionDueAt);
  const secondary = guest ? 'เริ่มเป็น guest ใหม่' : 'ออกจากระบบ';

  async function run(kind: 'cancel' | 'new') {
    setBusy(kind);
    setError(null);
    setExpired(false);
    try {
      if (kind === 'new') await actions.startNewGuest();
      else {
        const result = await actions.cancel();
        if (result === 'cancelled') notices?.notify('success', CANCEL_DONE);
        else if (result === 'expired' && mounted.current) setExpired(true);
      }
    } catch {
      if (mounted.current) setError(kind === 'new' ? NEW_GUEST_FAILED : CANCEL_FAILED);
    } finally {
      if (mounted.current) setBusy(null);
    }
  }

  return (
    <ScreenFrame
      foot={
        <>
          {error ? <AlertLine testID="deletion-error">{error}</AlertLine> : null}
          {expired ? (
            // guest ขอ cancelToken ใบใหม่ได้เอง · สมาชิกต้องกลับไปเข้าระบบ
            <Button testID="deletion-relogin" label="เข้าสู่ระบบอีกครั้ง" onPress={() => (guest ? void run('cancel') : actions.leave())} />
          ) : (
            <Button
              testID="deletion-cancel"
              label={error ? 'ลองใหม่' : 'ยกเลิกการลบบัญชี'}
              busy={busy === 'cancel'}
              busyLabel="กำลังยกเลิกการลบ…"
              disabled={!online || busy !== null}
              onPress={() => void run('cancel')}
            />
          )}
          <Button
            testID="deletion-leave"
            label={expired ? 'ออกจากระบบ' : secondary}
            variant="text"
            busy={busy === 'new'}
            disabled={busy !== null}
            onPress={() => (guest && !expired ? setConfirmingNew(true) : actions.leave())}
          />
          <PolicyLink apiBaseUrl={apiBaseUrl} />
        </>
      }
    >
      <View style={styles.body}>
        <Logo />
        <View>
          <Text testID="deletion-pending-title" accessibilityRole="header" style={styles.title}>
            บัญชีของคุณกำลังรอลบ
          </Text>
          <Text style={styles.muted}>ระหว่างนี้เล่นเกมไม่ได้ · เปลี่ยนใจกดยกเลิกการลบ แล้วกลับมาเล่นต่อได้ทันที ทุกอย่างยังอยู่ครบ</Text>
        </View>
        <Plate tone="line" style={styles.count}>
          <Text style={styles.muted}>ลบถาวรในอีก</Text>
          <Text testID="deletion-left" style={styles.number}>
            {left.value} <Text style={styles.unit}>{left.unit}</Text>
          </Text>
          <Text testID="deletion-due" style={styles.date}>
            วันที่ {formatDueAt(deletionDueAt)}
          </Text>
        </Plate>
        {guest ? (
          <WarnBox testID="deletion-guest-warning" title={web ? 'ถ้าล้างข้อมูลเบราว์เซอร์ จะยกเลิกการลบไม่ได้' : 'ถ้าลบแอปออก จะยกเลิกการลบไม่ได้'}>
            {`บัญชี guest ผูกกับ${web ? 'เบราว์เซอร์นี้' : 'เครื่องนี้'} · ถ้ายังอยากกู้บัญชี ${web ? 'อย่าล้างข้อมูลเบราว์เซอร์' : 'อย่าลบแอป'} ไม่เช่นนั้นข้อมูลจะถูกลบตามกำหนด`}
          </WarnBox>
        ) : null}
        {online ? null : <Text style={styles.small}>ไม่มีอินเทอร์เน็ต · ต้องต่อเน็ตเพื่อยกเลิกการลบ · ถ้าไม่ยกเลิก บัญชีจะถูกลบตามกำหนดเดิม</Text>}
        {expired ? (
          <Text testID="deletion-expired" accessibilityLiveRegion="polite" style={styles.small}>
            เพื่อความปลอดภัย ต้องเข้าสู่ระบบอีกครั้งก่อนยกเลิกการลบ
          </Text>
        ) : null}
      </View>

      <ConfirmDialog
        testID="new-guest-dialog"
        visible={confirmingNew}
        destructive
        title="เริ่มเป็น guest ใหม่?"
        message="guest เดิมจะยกเลิกการลบไม่ได้อีก และถูกลบตามกำหนด · guest ใหม่เริ่มจากศูนย์ ไม่มีกรอบและผลการเล่นเดิม"
        confirmLabel="เริ่มเป็น guest ใหม่"
        onCancel={() => setConfirmingNew(false)}
        onConfirm={() => {
          setConfirmingNew(false);
          void run('new');
        }}
      />
    </ScreenFrame>
  );
}

const makeStyles = ({ colors: c, fonts: f }: Theme) =>
  StyleSheet.create({
    body: { flex: 1, gap: 16, paddingTop: 6 },
    title: { color: c.ink, fontFamily: f.displayBold, fontSize: 26, lineHeight: 36 },
    muted: { color: c.muted, fontFamily: f.body, fontSize: 15, lineHeight: 22, marginTop: 4 },
    small: { color: c.muted, fontFamily: f.body, fontSize: 13, lineHeight: 19 },
    count: { alignItems: 'center', paddingVertical: 14, paddingHorizontal: 16 },
    number: { color: c.ink, fontFamily: f.displayBold, fontSize: 72, lineHeight: 86 },
    unit: { fontSize: 26, lineHeight: 36 },
    date: { color: c.ink, fontFamily: f.body, fontSize: 13, lineHeight: 19 },
  });

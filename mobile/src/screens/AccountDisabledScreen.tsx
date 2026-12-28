// บัญชีถูกปิด (F-18 · design.md GA-12 · DL-13) — เข้าเล่นไม่ได้ แต่ยังลบบัญชีจากแอปได้ · ยกเลิกการลบเองไม่ได้
// สามสถานะ: กดลบได้ · ส่งคำขอลบแล้ว (เห็นกำหนดลบ) · หมดเวลายืนยันตัวตน (กลับไปเข้าระบบอีกครั้ง)
import { useEffect, useState } from 'react';
import { BackHandler, StyleSheet, Text, View } from 'react-native';

import type { DeletionActions } from '../auth/deletionActions';
import { formatDueAt } from '../auth/deletionDate';
import type { PendingDeletion } from '../auth/deletionStore';
import type { AppleAdapter, CryptoAdapter } from '../auth/nativeProviders';
import Button from '../components/Button';
import Logo from '../components/LogoC';
import PolicyLink from '../components/PolicyLink';
import ScreenFrame from '../components/ScreenFrame';
import type { Services } from '../services';
import type { Theme } from '../theme';
import { useThemedStyles } from '../useTheme';
import DeleteAccountScreen from './DeleteAccountScreen';

export default function AccountDisabledScreen({
  account,
  services,
  actions,
  apple,
  crypto,
}: {
  account: Extract<PendingDeletion, { status: 'disabled' }>;
  services: Pick<Services, 'user' | 'apiBaseUrl'>;
  actions: Pick<DeletionActions, 'requestDisabled' | 'leave'>;
  apple: AppleAdapter | null;
  crypto: CryptoAdapter;
}) {
  const styles = useThemedStyles(makeStyles);
  const [deleting, setDeleting] = useState(false);
  const canDelete = account.deletionToken !== null;
  const showForm = deleting && canDelete;

  // ปุ่มย้อนกลับของ Android: จากจอลบกลับมาจอนี้ · จากจอนี้กลับหน้าเข้าระบบ
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (showForm) setDeleting(false);
      else actions.leave();
      return true;
    });
    return () => sub.remove();
  }, [showForm, actions]);

  if (showForm) {
    return (
      <DeleteAccountScreen
        services={services}
        actions={{ request: actions.requestDisabled }}
        apple={apple}
        crypto={crypto}
        disabledAccount={account}
        onBack={() => setDeleting(false)}
      />
    );
  }

  const detail = account.deletionDueAt
    ? `ส่งคำขอลบบัญชีแล้ว จะลบถาวรในวันที่ ${formatDueAt(account.deletionDueAt)} · ยกเลิกเองไม่ได้`
    : canDelete
      ? 'เข้าเล่นไม่ได้ · ถ้าต้องการลบบัญชีและข้อมูล ลบได้จากที่นี่ แต่ลบแล้วจะยกเลิกเองไม่ได้'
      : 'หมดเวลายืนยันตัวตน บัญชียังไม่ถูกลบ · เข้าสู่ระบบอีกครั้งแล้วกดลบบัญชี';

  return (
    <ScreenFrame
      foot={
        <>
          {canDelete ? <Button testID="disabled-delete" label="ลบบัญชี" variant="secondary" tone="danger" onPress={() => setDeleting(true)} /> : null}
          <Button testID="disabled-to-login" label="กลับไปหน้าเข้าสู่ระบบ" variant={canDelete ? 'text' : 'primary'} onPress={actions.leave} />
          <PolicyLink apiBaseUrl={services.apiBaseUrl} />
        </>
      }
    >
      <View style={styles.body}>
        <Logo />
        <View>
          <Text testID="disabled-title" accessibilityRole="header" style={styles.title}>
            บัญชีนี้ถูกปิดการใช้งาน
          </Text>
          <Text testID="disabled-detail" accessibilityLiveRegion="polite" style={styles.muted}>
            {detail}
          </Text>
        </View>
      </View>
    </ScreenFrame>
  );
}

const makeStyles = ({ colors: c, fonts: f }: Theme) =>
  StyleSheet.create({
    body: { flex: 1, gap: 16, paddingTop: 6 },
    title: { color: c.ink, fontFamily: f.displayBold, fontSize: 26, lineHeight: 36 },
    muted: { color: c.muted, fontFamily: f.body, fontSize: 15, lineHeight: 22, marginTop: 4 },
  });

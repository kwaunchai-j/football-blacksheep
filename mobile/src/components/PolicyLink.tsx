// ลิงก์ "นโยบายความเป็นส่วนตัว" (F-18 ST-9 · UX-62) — หน้าถามอายุ · หน้าเข้าระบบ · หน้าบัญชีรอลบ
// เปิดไม่ได้ = บอกที่แถบแจ้งเตือน
import { useContext } from 'react';
import { Platform, Pressable, StyleSheet, Text } from 'react-native';

import { GameActionsContext } from '../game/gameContexts';
import { openPrivacyPolicy } from '../privacy';
import type { Theme } from '../theme';
import { useThemedStyles } from '../useTheme';

export const POLICY_LABEL = 'นโยบายความเป็นส่วนตัว';

export default function PolicyLink({ apiBaseUrl }: { apiBaseUrl: string }) {
  const styles = useThemedStyles(makeStyles);
  const actions = useContext(GameActionsContext);
  const open = async () => {
    const problem = await openPrivacyPolicy(apiBaseUrl);
    if (problem) actions?.notify('error', problem);
  };
  return (
    <Pressable testID="policy-link" accessibilityRole="link" accessibilityLabel={POLICY_LABEL} onPress={() => void open()} style={styles.link}>
      <Text style={styles.text}>{Platform.OS === 'web' ? `${POLICY_LABEL} ↗` : POLICY_LABEL}</Text>
    </Pressable>
  );
}

const makeStyles = ({ colors: c, fonts: f }: Theme) =>
  StyleSheet.create({
    link: { alignSelf: 'center', minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 },
    text: { color: c.primary, fontFamily: f.bodySemiBold, fontSize: 13, lineHeight: 19, textDecorationLine: 'underline' },
  });

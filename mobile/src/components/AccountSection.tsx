// โปรไฟล์ › "บัญชีและความเป็นส่วนตัว" (F-18 ST-2 · ST-6 · ST-9 · ST-16 · UX-63) — ไม่รอข้อมูลใด ใช้ได้แม้ตัวเลือกกรอบโหลดไม่สำเร็จ
import { useContext } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { GameActionsContext } from '../game/gameContexts';
import { openPrivacyPolicy } from '../privacy';
import type { Theme } from '../theme';
import { useThemedStyles } from '../useTheme';
import { POLICY_LABEL } from './PolicyLink';
import SectionTitle from './SectionTitle';

export default function AccountSection({ guest, apiBaseUrl, onBlocked, onDelete }: { guest: boolean; apiBaseUrl: string; onBlocked: () => void; onDelete: () => void }) {
  const notices = useContext(GameActionsContext);
  const web = Platform.OS === 'web';
  const policy = async () => {
    const problem = await openPrivacyPolicy(apiBaseUrl);
    if (problem) notices?.notify('error', problem);
  };
  return (
    <View>
      <SectionTitle>บัญชีและความเป็นส่วนตัว</SectionTitle>
      <Row testID="account-policy" title={POLICY_LABEL} sub={web ? 'เปิดในแท็บใหม่' : 'เปิดในเบราว์เซอร์'} mark="↗" onPress={() => void policy()} />
      <Row testID="account-blocked" title="ผู้เล่นที่คุณบล็อก" sub="ดูรายชื่อ และยกเลิกบล็อก" onPress={onBlocked} />
      <Row
        testID="account-delete"
        danger
        title="ลบบัญชี"
        sub={`${guest ? `ลบข้อมูล guest ของ${web ? 'เบราว์เซอร์นี้' : 'เครื่องนี้'}` : 'ลบบัญชีและข้อมูลของคุณ'} · รอ 7 วัน ยกเลิกได้`}
        onPress={onDelete}
      />
    </View>
  );
}

function Row({ title, sub, onPress, testID, mark = '›', danger = false }: { title: string; sub: string; onPress: () => void; testID: string; mark?: string; danger?: boolean }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={`${title} ${sub}`} onPress={onPress} style={styles.row}>
      <View style={styles.text}>
        <Text style={[styles.title, danger && styles.danger]}>{title}</Text>
        <Text style={styles.sub}>{sub}</Text>
      </View>
      <Text accessibilityElementsHidden importantForAccessibility="no" style={styles.mark}>
        {mark}
      </Text>
    </Pressable>
  );
}

const makeStyles = ({ colors: c, fonts: f }: Theme) =>
  StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingVertical: 6, paddingHorizontal: 4, borderBottomWidth: 1, borderBottomColor: c.line },
    text: { flex: 1, minWidth: 0 },
    title: { color: c.ink, fontFamily: f.displayBold, fontSize: 16, lineHeight: 23 },
    danger: { color: c.danger },
    sub: { color: c.muted, fontFamily: f.body, fontSize: 12.5, lineHeight: 18 },
    mark: { color: c.muted, fontFamily: f.displayBold, fontSize: 20, lineHeight: 26 },
  });

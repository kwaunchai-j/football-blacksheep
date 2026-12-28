// ด่านอายุ 13 ปี ก่อนเข้าระบบ (F-18 ST-19 · ST-25 · PP-3 · UX-61) — ถามครั้งเดียว ไม่ขอวันเกิด ไม่ส่งไป server ใช้ได้ตอนออฟไลน์
// สองปุ่มน้ำหนักเท่ากัน ไม่ชี้ว่าควรตอบข้อไหน · ตอบว่าไม่ถึง 13 แล้วเข้าไม่ได้และไม่มีปุ่มตอบใหม่
import { useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';

import type { AgeAnswer, AgeState } from '../auth/ageStore';
import AlertLine from '../components/AlertLine';
import Button from '../components/Button';
import Logo from '../components/LogoC';
import OfflineBar from '../components/OfflineBar';
import PolicyLink from '../components/PolicyLink';
import ScreenFrame from '../components/ScreenFrame';
import type { Theme } from '../theme';
import { useThemedStyles } from '../useTheme';
import { useOnline } from '../useOnline';

const web = () => Platform.OS === 'web';

export default function AgeScreen({ age, onAnswer, apiBaseUrl }: { age: AgeState; onAnswer: (answer: AgeAnswer) => Promise<void>; apiBaseUrl: string }) {
  const styles = useThemedStyles(makeStyles);
  const online = useOnline();
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  async function answer(value: AgeAnswer) {
    if (saving) return;
    setSaving(true);
    setFailed(false);
    try {
      await onAnswer(value);
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }

  if (age === 'under') {
    return (
      <ScreenFrame foot={<PolicyLink apiBaseUrl={apiBaseUrl} />}>
        <View style={styles.body}>
          <Logo />
          <View>
            <Text testID="age-under" accessibilityRole="header" style={styles.title}>
              ขออภัย ยังใช้แอปนี้ไม่ได้
            </Text>
            <Text style={styles.muted}>FUTDiva สำหรับผู้เล่นอายุ 13 ปีขึ้นไป เมื่ออายุถึงแล้วกลับมาเล่นกับเพื่อนได้เลย</Text>
          </View>
          <Text style={styles.small}>
            {web() ? 'ปิดแท็บนี้ได้เลย · เบราว์เซอร์จำคำตอบนี้ไว้ ล้างข้อมูลเว็บแล้วจะถามใหม่' : 'ปิดแอปได้เลย · เครื่องจำคำตอบนี้ไว้ ลบแอปแล้วติดตั้งใหม่จะถามใหม่'}
          </Text>
        </View>
      </ScreenFrame>
    );
  }

  return (
    <ScreenFrame
      top={online ? undefined : <OfflineBar>ไม่มีอินเทอร์เน็ต · ถามอายุไม่ต้องใช้เน็ต ตอบต่อได้เลย</OfflineBar>}
      foot={
        <>
          {failed ? (
            <AlertLine testID="age-error">{`บันทึกคำตอบไม่สำเร็จ กรุณาลองใหม่${web() ? ' · ถ้าใช้โหมดส่วนตัว ลองเปิดเบราว์เซอร์แบบปกติ' : ''}`}</AlertLine>
          ) : null}
          <Button testID="age-adult" compact label="ฉันอายุ 13 ปีขึ้นไป" variant="secondary" busy={saving} busyLabel="กำลังบันทึก…" onPress={() => void answer('adult')} />
          <Button testID="age-under-button" compact label="ฉันอายุไม่ถึง 13 ปี" variant="secondary" disabled={saving} onPress={() => void answer('under')} />
          <PolicyLink apiBaseUrl={apiBaseUrl} />
        </>
      }
    >
      <View style={styles.body}>
        <Logo />
        <View>
          <Text accessibilityRole="header" style={styles.title}>
            ก่อนเริ่มเล่น
          </Text>
          <Text style={styles.muted}>FUTDiva เล่นกับเพื่อนและผู้เล่นคนอื่นในห้องเดียวกัน เกมนี้สำหรับผู้เล่นอายุ 13 ปีขึ้นไป</Text>
        </View>
        <View style={styles.ask}>
          <Text style={styles.question}>คุณอายุ 13 ปีขึ้นไปหรือไม่</Text>
          <Text style={styles.small}>{`ตอบครั้งเดียว ไม่ต้องใช้เอกสาร · คำตอบเก็บไว้ใน${web() ? 'เบราว์เซอร์นี้' : 'เครื่องนี้'}เท่านั้น ไม่ส่งไปที่เซิร์ฟเวอร์`}</Text>
        </View>
      </View>
    </ScreenFrame>
  );
}

const makeStyles = ({ colors: c, fonts: f }: Theme) =>
  StyleSheet.create({
    body: { flex: 1, justifyContent: 'center', gap: 20, paddingVertical: 24 },
    title: { color: c.ink, fontFamily: f.displayBold, fontSize: 28, lineHeight: 38 },
    muted: { color: c.muted, fontFamily: f.body, fontSize: 15, lineHeight: 22, marginTop: 8 },
    ask: { gap: 4 },
    question: { color: c.ink, fontFamily: f.displayBold, fontSize: 21, lineHeight: 30 },
    small: { color: c.muted, fontFamily: f.body, fontSize: 13, lineHeight: 19 },
  });

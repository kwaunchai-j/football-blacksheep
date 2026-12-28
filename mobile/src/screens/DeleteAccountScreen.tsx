// ลบบัญชี (F-18 ST-2 · ST-4 · ST-5 · ST-12…ST-14 · design.md DL-1 · DL-4 · DL-7 · UX-64)
// บอกสามอย่างก่อนกด: ลบอะไร · เก็บอะไร · รอ 7 วันยกเลิกได้ — ยืนยันสองชั้น (ปุ่มบนจอ แล้วกล่องยืนยัน) · บัญชี Apple มีหน้าต่างของ Apple ต่อจากกล่อง
// สำเร็จ = แอปเข้าสถานะรอลบ (จอนี้หายไปเอง) · ล้ม = บัญชียังไม่ถูกลบ
import { useContext, useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';

import { ApiError } from '../api/client';
import { estimatedDueAt, formatDueAt } from '../auth/deletionDate';
import type { DeletionActions } from '../auth/deletionActions';
import { toHex } from '../auth/guestDevice';
import type { AppleAdapter, CryptoAdapter } from '../auth/nativeProviders';
import { useUserState } from '../auth/useUser';
import AlertLine from '../components/AlertLine';
import Button from '../components/Button';
import ConfirmDialog from '../components/ConfirmDialog';
import OfflineBar from '../components/OfflineBar';
import Plate, { plateInk } from '../components/Plate';
import ScreenFrame from '../components/ScreenFrame';
import SectionTitle from '../components/SectionTitle';
import TopBar, { BackButton } from '../components/TopBar';
import WarnBox from '../components/WarnBox';
import { GameActionsContext } from '../game/gameContexts';
import type { Services } from '../services';
import type { Theme } from '../theme';
import { useTheme, useThemedStyles } from '../useTheme';
import { useOnline } from '../useOnline';

export const DELETE_FAILED = 'ส่งคำขอลบไม่สำเร็จ บัญชียังไม่ถูกลบ กรุณาลองใหม่';
export const APPLE_FAILED = 'ยืนยันกับ Apple ไม่สำเร็จ บัญชียังไม่ถูกลบ กรุณาลองใหม่';
export const APPLE_CANCELLED = 'ยกเลิกการยืนยันกับ Apple แล้ว บัญชียังไม่ถูกลบ';

const STEPS = [
  ['บัญชีใช้ไม่ได้ทันที', 'เล่นเกมไม่ได้ เข้าสู่ระบบอีกครั้งจะเจอแค่หน้ายกเลิกการลบ'],
  ['รอ 7 วัน เปลี่ยนใจได้', 'กด “ยกเลิกการลบบัญชี” เมื่อไรก็ได้ แล้วกลับมาเล่นต่อได้ตามเดิม'],
  ['ครบ 7 วัน ระบบลบถาวร', 'กู้คืนไม่ได้ · ชื่อที่ใช้อยู่จะว่างให้คนอื่นใช้ได้'],
] as const;

// บัญชีที่ถูกปิด (DL-13): ลบได้ แต่ระหว่างรอเข้าเล่นไม่ได้และยกเลิกเองไม่ได้
const DISABLED_STEPS = [
  ['ส่งคำขอแล้วยกเลิกเองไม่ได้', 'บัญชีที่ถูกปิดเข้าใช้ไม่ได้ จึงไม่มีปุ่มยกเลิกการลบ'],
  ['รอ 7 วันก่อนลบ', 'ระหว่างนี้ไม่ต้องทำอะไรเพิ่ม'],
  ['ครบ 7 วัน ระบบลบถาวร', 'กู้คืนไม่ได้ · ชื่อที่ใช้อยู่จะว่างให้คนอื่นใช้ได้'],
] as const;

class AppleStepFailed extends Error {}

export default function DeleteAccountScreen({
  services,
  actions,
  apple,
  crypto,
  onBack,
  disabledAccount,
}: {
  services: Pick<Services, 'user'>;
  actions: Pick<DeletionActions, 'request'>;
  apple: AppleAdapter | null;
  crypto: CryptoAdapter;
  onBack: () => void;
  /** มาจากจอ "บัญชีถูกปิด" (DL-13) — ไม่มี user ในเครื่อง จอนั้นบอกมาเองว่าเป็นบัญชีแบบไหน */
  disabledAccount?: { guest: boolean; provider: 'google' | 'apple' | null };
}) {
  const styles = useThemedStyles(makeStyles);
  const notices = useContext(GameActionsContext);
  const online = useOnline();
  const { user } = useUserState(services.user);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // ส่งคำขอแล้ว session ถูกล้างก่อนจอเปลี่ยน — คงหน้าตาเดิมไว้จากค่าที่เห็นล่าสุด
  const [identity, setIdentity] = useState(user);
  if (user && user !== identity) setIdentity(user);
  if (!identity && !disabledAccount) return null;
  const guest = disabledAccount ? disabledAccount.guest : identity?.kind === 'guest';
  const appleAccount = (disabledAccount ? disabledAccount.provider : identity?.provider) === 'apple';
  const disabled = disabledAccount !== undefined;
  const web = Platform.OS === 'web';
  const device = web ? 'เบราว์เซอร์นี้' : 'เครื่องนี้';

  // null = ผู้ใช้ปิดหน้าต่างของ Apple
  async function appleCode(): Promise<string | null> {
    if (!apple) throw new AppleStepFailed();
    try {
      const credential = await apple.signIn(await crypto.sha256Hex(toHex(await crypto.randomBytes(32))));
      if (!credential) return null;
      if (!credential.authorizationCode) throw new AppleStepFailed();
      return credential.authorizationCode;
    } catch {
      throw new AppleStepFailed();
    }
  }

  async function send() {
    setConfirming(false);
    setBusy(true);
    setError(null);
    try {
      let code: string | undefined;
      // บัญชีที่ผูก Apple ไว้ต้องส่ง code ของ Apple — รู้จาก provider หรือจากคำตอบ APPLE_REAUTH_REQUIRED
      for (let needsApple = appleAccount; ; needsApple = true) {
        if (needsApple) {
          const fresh = await appleCode();
          if (fresh === null) {
            notices?.notify('info', APPLE_CANCELLED);
            return;
          }
          code = fresh;
        }
        try {
          await actions.request(code);
          return;
        } catch (err) {
          if (!needsApple && apple && err instanceof ApiError && err.code === 'APPLE_REAUTH_REQUIRED') continue;
          throw err;
        }
      }
    } catch (err) {
      if (!mounted.current) return;
      if (err instanceof AppleStepFailed) setError(APPLE_FAILED);
      // ข้อความของ server (เช่น ส่งถี่เกิน) แสดงตามที่ส่งมา
      else if (err instanceof ApiError && err.status >= 400 && err.status < 500) setError(`${err.message} · บัญชียังไม่ถูกลบ`);
      else setError(DELETE_FAILED);
    } finally {
      if (mounted.current) setBusy(false);
    }
  }

  const removed = guest
    ? ['ชื่อ guest และกรอบที่ระบบใส่ให้', `รหัสที่ผูก guest กับ${device}`, 'ผลการเล่นและสถิติของบัญชี', 'รายชื่อผู้เล่นที่คุณบล็อก']
    : ['ชื่อที่ใช้ในเกม รูปโปรไฟล์ และกรอบที่ได้', `อีเมลและรหัสบัญชี ${appleAccount ? 'Apple' : 'Google'} ที่ผูกไว้`, 'ผลการเล่นและสถิติของบัญชี', 'รายชื่อผู้เล่นที่คุณบล็อก'];
  const kept = [
    'รายงานผู้เล่นที่เกี่ยวกับบัญชีนี้ (ทั้งที่คุณส่งและที่ส่งถึงคุณ) เก็บต่อโดยตัดชื่อและตัวตนออก',
    'ข้อความในรายงาน เช่น คำใบ้ที่ถูกรายงาน ลบทิ้งหลังครบ 90 วัน อาจช้ากว่านั้นถ้าระบบไม่ได้ทำงานอยู่',
  ];

  return (
    <ScreenFrame
      top={
        <>
          <TopBar
            title="ลบบัญชี"
            subtitle={guest ? 'บัญชี guest' : appleAccount ? 'เข้าสู่ระบบด้วย Apple' : 'เข้าสู่ระบบด้วย Google'}
            back={<BackButton testID="delete-back" label="กลับ" onPress={onBack} />}
          />
          {online ? null : <OfflineBar>ไม่มีอินเทอร์เน็ต · ต้องต่อเน็ตก่อนจึงลบบัญชีได้</OfflineBar>}
        </>
      }
      foot={
        <>
          {error ? <AlertLine testID="delete-error">{error}</AlertLine> : null}
          <Button
            testID="delete-account"
            label={error ? 'ลองใหม่' : 'ลบบัญชี'}
            variant="secondary"
            tone="danger"
            busy={busy}
            busyLabel="กำลังส่งคำขอลบ…"
            disabled={!online}
            onPress={() => (error ? void send() : setConfirming(true))}
          />
          <Button testID="delete-cancel" label={disabled ? 'ไม่ลบ กลับ' : 'ไม่ลบ กลับไปโปรไฟล์'} variant="text" disabled={busy} onPress={onBack} />
        </>
      }
    >
      <Text accessibilityRole="header" style={styles.title}>
        {disabled ? 'ลบบัญชีที่ถูกปิด' : 'ลบบัญชีแล้วยังเปลี่ยนใจได้ใน 7 วัน'}
      </Text>

      <SectionTitle>หลังกดลบ จะเกิดอะไรขึ้น</SectionTitle>
      {(disabled ? DISABLED_STEPS : STEPS).map(([head, text], i) => (
        <Step key={head} no={i + 1} head={head} text={text} />
      ))}
      {/* บัญชีที่ถูกปิดใช้ไม่ได้อยู่แล้ว จึงไม่พูดถึง "ใช้ไม่ได้เมื่อครบกำหนด" */}
      <Text style={styles.small}>{`${disabled ? '' : 'ครบกำหนดแล้วบัญชีใช้ไม่ได้ทันที แต่'}ข้อมูลอาจถูกลบจริงช้ากว่ากำหนด ถ้าช่วงนั้นระบบไม่ได้ทำงานอยู่`}</Text>

      <SectionTitle>ข้อมูลที่จะถูกลบ</SectionTitle>
      <Bullets testID="delete-removed" items={removed} />
      <SectionTitle>ข้อมูลที่ยังเก็บไว้</SectionTitle>
      <Bullets testID="delete-kept" items={kept} kept />
      <Text style={styles.small}>เก็บไว้เพื่อให้ทีมงานตรวจรายงานและดูแลชุมชนได้ต่อ</Text>

      {guest && !disabled ? (
        <WarnBox testID="delete-guest-warning" title={web ? 'ถ้าล้างข้อมูลเบราว์เซอร์ระหว่างรอ จะยกเลิกการลบไม่ได้' : 'ถ้าลบแอปออกระหว่างรอ จะยกเลิกการลบไม่ได้'}>
          {`บัญชี guest ผูกกับ${device} · ${web ? 'อย่าล้างข้อมูลเบราว์เซอร์' : 'อย่าลบแอป'} จนกว่าจะครบ 7 วัน หรือจนกว่าจะยกเลิก`}
        </WarnBox>
      ) : null}
      {appleAccount ? (
        <Text style={styles.small}>ตอนกดยืนยัน จะมีหน้าต่างของ Apple ให้ยืนยันตัวตนอีกครั้ง และระบบจะยกเลิกสิทธิ์ที่แอปนี้มีกับบัญชี Apple ของคุณด้วย</Text>
      ) : !guest && !disabled ? (
        <Text style={styles.small}>ถ้าเปลี่ยนใจ เข้าสู่ระบบด้วย Google ตามเดิม แล้วกด “ยกเลิกการลบบัญชี”</Text>
      ) : null}

      <ConfirmDialog
        testID="delete-dialog"
        visible={confirming}
        destructive
        title="ลบบัญชีนี้?"
        message={`${disabled ? 'บัญชี' : 'บัญชีจะใช้ไม่ได้ทันที และ'}ถูกลบถาวรในวันที่ ${formatDueAt(estimatedDueAt())} · ${
          disabled ? 'ยกเลิกเองไม่ได้' : 'ก่อนถึงวันนั้นเข้าสู่ระบบอีกครั้งเพื่อยกเลิกการลบได้'
        }${
          appleAccount ? ' · หลังกด “ลบบัญชี” จะมีหน้าต่างของ Apple ให้ยืนยันตัวตน' : ''
        }`}
        confirmLabel="ลบบัญชี"
        onCancel={() => setConfirming(false)}
        onConfirm={() => void send()}
      />
    </ScreenFrame>
  );
}

function Step({ no, head, text }: { no: number; head: string; text: string }) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  return (
    <View style={styles.step}>
      <Plate tone="on" style={styles.stepNo}>
        <Text style={[styles.stepNoText, { color: plateInk(colors, 'on') }]}>{no}</Text>
      </Plate>
      <View style={styles.stepBody}>
        <Text style={styles.stepHead}>{head}</Text>
        <Text style={styles.small}>{text}</Text>
      </View>
    </View>
  );
}

function Bullets({ items, kept = false, testID }: { items: string[]; kept?: boolean; testID: string }) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  return (
    <View testID={testID} style={styles.list}>
      {items.map((item) => (
        <View key={item} style={styles.item}>
          <View style={[styles.dot, { backgroundColor: kept ? colors.edge : colors.primary }]} />
          <Text style={styles.itemText}>{item}</Text>
        </View>
      ))}
    </View>
  );
}

const makeStyles = ({ colors: c, fonts: f }: Theme) =>
  StyleSheet.create({
    title: { color: c.ink, fontFamily: f.displayBold, fontSize: 24, lineHeight: 33 },
    small: { color: c.muted, fontFamily: f.body, fontSize: 13, lineHeight: 19 },
    step: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
    stepNo: { width: 34, height: 28, alignItems: 'center', justifyContent: 'center' },
    stepNoText: { fontFamily: f.displayBold, fontSize: 14, lineHeight: 20 },
    stepBody: { flex: 1, minWidth: 0 },
    stepHead: { color: c.ink, fontFamily: f.displayBold, fontSize: 16, lineHeight: 23 },
    list: { gap: 8 },
    item: { flexDirection: 'row', gap: 10 },
    dot: { width: 8, height: 8, marginTop: 7, transform: [{ skewX: '-10deg' }] },
    itemText: { flex: 1, color: c.ink, fontFamily: f.body, fontSize: 14, lineHeight: 21 },
  });

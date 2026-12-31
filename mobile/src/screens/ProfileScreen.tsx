import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import type { PublicUser } from '../api/auth';
import { ApiError } from '../api/client';
import { fetchProfileOptions, setAvatar, setFrame, type FrameOption } from '../api/profile';
import { useUserState } from '../auth/useUser';
import AccountSection from '../components/AccountSection';
import AlertLine from '../components/AlertLine';
import Button from '../components/Button';
import PlayerAvatar from '../components/PlayerAvatar';
import Plate, { PlateFill } from '../components/Plate';
import RenameForm from '../components/RenameForm';
import ScreenFrame from '../components/ScreenFrame';
import ThemePicker from '../components/ThemePicker';
import TopBar, { BackButton } from '../components/TopBar';
import { useFeatures } from '../features/useFeatures';
import { useFrameCatalogMap } from '../frames/catalog';
import type { Services } from '../services';
import { SHAPE, type Theme } from '../theme';
import { useTheme, useThemedStyles } from '../useTheme';

// จอโปรไฟล์ (T-2003 · T-2716 · AV-1…AV-4 · MA-12 · MA-14 · RM-8 · RM-17 · GA-4)
//
// - แสดงเฉพาะ publicName (MA-14) · อีเมลแสดงเมื่อไม่เป็น NULL ไม่งั้นบอกวิธีเข้าระบบ · ไม่มีช่อง "รูป Google" (AV-2)
// - **สมาชิก**: เลือกรูป (letter เป็นตัวแรก + preset) และกรอบที่ "มีอยู่" ใส่/ถอดได้ · ไม่มีราคา/ปุ่มซื้อ (ร้านค้า = หลัง MVP · RM-8)
// - **guest**: เปลี่ยนรูป/กรอบไม่ได้ (GA-4) — แต่เห็นกรอบ beta ที่ระบบใส่ให้อัตโนมัติ (RM-17) ในอวาตาร์ตัวอย่างด้านบน
// - การซ่อนอ่านจาก features ทุกจุด (RM-8): เหรียญ ← economy · ปุ่มสมัครสมาชิกของ guest ← guestUpgrade · สถิติ/อันดับฤดูกาลไม่แสดงใน beta (ยังไม่มีข้อมูลสถิติบนจอนี้)
// หน้าตาตามฉบับอนุมัติ 2026-12-08 (T-2804 · `uxui/redesign-v2.html` จอ "โปรไฟล์และกรอบ" · UX-32 · UX-57): แถบบนมีปุ่มกลับ · แผงตัวตน · ตัวเลือกธีม · แท็บ รูปโปรไฟล์ / กรอบ (เริ่มที่ "กรอบ" ตามสถานะแรกของร่าง) · ช่องเลือก 4 คอลัมน์ · ออกจากระบบติดล่าง
// สถานะที่ครบ: guest · กำลังโหลด (โครงรอ) · โหลดไม่สำเร็จ + ลองใหม่ · กำลังบันทึก (ตารางจาง + ข้อความ) · บันทึกไม่สำเร็จ · ยังไม่มีกรอบ · ชื่อ/อีเมลยาว (ขึ้นบรรทัดใหม่ ไม่ตัด)
// server ตอบ { user } ทุกครั้งที่แก้ → ใช้เป็นแหล่งความจริงเสมอ ไม่เดาสถานะเอง
export default function ProfileScreen({ services }: { services: Pick<Services, 'api' | 'apiBaseUrl' | 'user' | 'features' | 'frames' | 'signOut'> }) {
  const styles = useThemedStyles(makeStyles);
  const router = useRouter();
  const [tab, setTab] = useState<'avatar' | 'frame'>('frame');
  const { user } = useUserState(services.user);
  const { features } = useFeatures(services.features);
  const assetUrls = useFrameCatalogMap(services.frames);

  const isMember = user?.kind === 'member';
  const [presets, setPresets] = useState<string[]>([]);
  const [frames, setFrames] = useState<FrameOption[]>([]);
  const [loading, setLoading] = useState(isMember);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // โหลดตัวเลือกของสมาชิก (รูปที่เลือกได้ + กรอบที่มี) · attempt เพิ่ม = ลองใหม่
  useEffect(() => {
    if (!isMember) return;
    let live = true;
    fetchProfileOptions(services.api)
      .then((options) => {
        if (!live) return;
        setPresets(options.presets);
        setFrames(options.frames);
        setLoadError(null);
        services.user.set(options.user);
      })
      .catch((err) => live && setLoadError(err instanceof ApiError ? err.message : 'โหลดตัวเลือกโปรไฟล์ไม่สำเร็จ'))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [isMember, attempt, services.api, services.user]);

  function retry() {
    setLoading(true);
    setLoadError(null);
    setAttempt((n) => n + 1);
  }

  async function run(key: string, action: () => Promise<{ user: PublicUser }>) {
    if (busy) return;
    setBusy(key);
    setActionError(null);
    try {
      const { user: next } = await action();
      services.user.set(next);
    } catch (err) {
      if (mounted.current) setActionError(err instanceof ApiError ? err.message : 'บันทึกไม่สำเร็จ กรุณาลองใหม่');
    } finally {
      if (mounted.current) setBusy(null);
    }
  }

  if (!user) return null;

  const avatar = user.avatar ?? { kind: 'letter' as const, ref: null, frameCode: null };
  const currentFrame = avatar.frameCode;
  // ร้านปิด = เปลี่ยนชื่อได้ฟรีทุกคนรวม guest · ร้านเปิดต้องใช้การ์ดซึ่งแอปยังไม่มีจอ → ไม่แสดงดินสอ (server ตัดสินซ้ำ)
  const canRename = !features.shop;
  // RM-17: ในจอเลือกกรอบแสดงเฉพาะกรอบที่ผู้เล่น "มีอยู่" ทุกโหมดของรุ่นนี้ (ไม่มีราคา/ปุ่มซื้อ — T-2102 หลัง MVP)
  const ownedFrames = frames.filter((f) => f.owned);

  const accountLine =
    user.kind === 'guest'
      ? features.economy
        ? 'บัญชี guest · ผูกกับเครื่องนี้ · ลบแอปแล้วเหรียญหาย'
        : 'บัญชี guest · ผูกกับเครื่องนี้'
      : (user.email ?? (user.provider === 'apple' ? 'เข้าสู่ระบบด้วย Apple' : user.provider === 'google' ? 'เข้าสู่ระบบด้วย Google' : null));

  return (
    <ScreenFrame
      top={<TopBar title="โปรไฟล์" back={<BackButton testID="profile-back" label="กลับ" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />} />}
      foot={<Button testID="profile-signout" compact label="ออกจากระบบ" variant="secondary" onPress={() => void services.signOut()} />}
    >
      <Plate tone="surface" style={styles.identity}>
        <PlayerAvatar name={user.publicName} avatar={avatar} size={88} frameAssetUrl={currentFrame ? (assetUrls.get(currentFrame) ?? null) : null} />
        <View style={styles.identityText}>
          <View style={styles.nameRow}>
            <Text testID="profile-name" accessibilityRole="header" accessibilityLiveRegion="polite" style={styles.name}>
              {user.publicName}
            </Text>
            {canRename && !renaming ? (
              <Pressable testID="profile-rename" accessibilityRole="button" accessibilityLabel="แก้ไขชื่อ" onPress={() => setRenaming(true)} style={({ pressed }) => [styles.pencil, pressed && styles.pressed]}>
                <PencilIcon />
              </Pressable>
            ) : null}
          </View>
          {accountLine ? (
            <Text testID="profile-account-line" style={styles.muted}>
              {accountLine}
            </Text>
          ) : null}
          {features.economy ? (
            <Text testID="profile-coins" style={styles.coins}>
              เหรียญ {user.coins}
            </Text>
          ) : null}
        </View>
      </Plate>

      {canRename && renaming ? (
        <RenameForm
          api={services.api}
          current={user.publicName}
          onSaved={(next) => {
            services.user.set(next);
            setRenaming(false);
          }}
          onCancel={() => setRenaming(false)}
        />
      ) : null}

      {/* ตัวเลือกธีม (UX-21 · UX-32) — ทั้ง guest และสมาชิก · เป็นค่าบนเครื่อง ไม่ผูกบัญชี */}
      <ThemePicker />

      {user.kind === 'guest' ? (
        <View style={styles.guest}>
          <Text testID="profile-guest-note" style={styles.muted}>
            บัญชี guest เปลี่ยนรูปโปรไฟล์หรือกรอบเองไม่ได้{features.guestUpgrade ? ' · สมัครสมาชิกเพื่อปรับแต่งโปรไฟล์' : ''}
          </Text>
          {features.guestUpgrade ? (
            // T-2006 (อัปเกรด/รวมบัญชี) ยังไม่ถูกทำ และชะตาข้อมูล guest ยังไม่ตัดสิน (PQ-22) → แสดงปุ่มตามกติกา RM-8 แต่ยังกดไม่ได้
            <Button testID="profile-guest-upgrade" compact label="สมัครสมาชิกเพื่อเก็บความคืบหน้า" variant="secondary" disabled onPress={() => undefined} />
          ) : null}
        </View>
      ) : null}

      {isMember ? (
        loading ? (
          <View>
            <Text testID="profile-loading" accessibilityLiveRegion="polite" style={styles.loading}>
              กำลังโหลด…
            </Text>
            <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.skeletons}>
              {[1, 0.88, 0.76].map((o) => (
                <Plate key={o} tone="surface" style={[styles.skeleton, { opacity: o }]} />
              ))}
            </View>
          </View>
        ) : loadError ? (
          <View style={styles.errorBlock}>
            <AlertLine testID="profile-load-error">{loadError}</AlertLine>
            <Button testID="profile-retry" compact label="ลองใหม่" variant="secondary" onPress={retry} />
          </View>
        ) : (
          <>
            <View accessibilityRole="tablist" style={styles.tabs}>
              <Tab testID="profile-tab-avatar" label="รูปโปรไฟล์" selected={tab === 'avatar'} onPress={() => setTab('avatar')} />
              <Tab testID="profile-tab-frame" label="กรอบ" selected={tab === 'frame'} onPress={() => setTab('frame')} />
            </View>

            {tab === 'avatar' ? (
              <View style={[styles.grid, busy !== null && styles.gridBusy]}>
                <Tile
                  testID="avatar-letter"
                  label="ตัวอักษรแรก"
                  selected={avatar.kind === 'letter'}
                  disabled={busy !== null}
                  onPress={() => void run('letter', () => setAvatar(services.api, { kind: 'letter' }))}
                >
                  <PlayerAvatar name={user.publicName} avatar={{ kind: 'letter', ref: null, frameCode: null }} size={44} />
                </Tile>
                {presets.map((preset) => (
                  <Tile
                    key={preset}
                    testID={`avatar-preset-${preset}`}
                    label={`รูป ${preset}`}
                    selected={avatar.kind === 'preset' && avatar.ref === preset}
                    disabled={busy !== null}
                    onPress={() => void run(preset, () => setAvatar(services.api, { kind: 'preset', ref: preset }))}
                  >
                    <PlayerAvatar name={user.publicName} avatar={{ kind: 'preset', ref: preset, frameCode: null }} size={44} />
                  </Tile>
                ))}
              </View>
            ) : (
              <>
                <View style={[styles.grid, busy !== null && styles.gridBusy]}>
                  <Tile
                    testID="frame-none"
                    label="ไม่ใส่กรอบ"
                    selected={!currentFrame}
                    disabled={busy !== null}
                    onPress={() => void run('__none__', () => setFrame(services.api, null))}
                  >
                    <PlayerAvatar name={user.publicName} avatar={{ ...avatar, frameCode: null }} size={44} />
                  </Tile>
                  {ownedFrames.map((frame) => (
                    <Tile
                      key={frame.code}
                      testID={`frame-${frame.code}`}
                      label={frame.nameTh}
                      selected={currentFrame === frame.code}
                      disabled={busy !== null}
                      // กรอบที่ใส่อยู่ กดซ้ำ = ถอด (เหมือนจอเดิม)
                      onPress={() => void run(frame.code, () => setFrame(services.api, currentFrame === frame.code ? null : frame.code))}
                    >
                      <PlayerAvatar
                        name={user.publicName}
                        avatar={{ ...avatar, frameCode: frame.code }}
                        size={44}
                        frameAssetUrl={frame.assetUrl ?? assetUrls.get(frame.code) ?? null}
                      />
                    </Tile>
                  ))}
                </View>
                {ownedFrames.length === 0 ? (
                  <Text testID="frame-empty" style={styles.muted}>
                    {features.betaFrame ? 'ยังไม่มีกรอบ — เล่นจนจบ 1 เกมในช่วงทดสอบเพื่อรับกรอบ Beta Tester' : 'ยังไม่มีกรอบ'}
                  </Text>
                ) : null}
              </>
            )}
            {busy !== null ? (
              <Text testID="profile-saving" accessibilityRole="progressbar" accessibilityLiveRegion="polite" style={styles.saving}>
                กำลังบันทึก…
              </Text>
            ) : null}
          </>
        )
      ) : null}

      {actionError ? <AlertLine testID="profile-action-error">{actionError}</AlertLine> : null}

      <AccountSection
        guest={user.kind === 'guest'}
        apiBaseUrl={services.apiBaseUrl}
        onBlocked={() => router.push('/blocked-players')}
        onDelete={() => router.push('/delete-account')}
      />
    </ScreenFrame>
  );
}

function PencilIcon() {
  const { colors } = useTheme();
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24" accessible={false}>
      <Path d="M4 20l1-4.5L16.5 4 20 7.5 8.5 19 4 20zM14 6.5L17.5 10" fill="none" stroke={colors.primary} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
    </Svg>
  );
}

// แท็บ รูปโปรไฟล์ / กรอบ (UX-32) — แผ่นเอียง พื้นฟ้าทึบ + ตัวหนังสือเข้มเมื่อเลือก · สื่อด้วย accessibilityState ไม่ใช่สีอย่างเดียว
function Tab({ label, selected, onPress, testID }: { label: string; selected: boolean; onPress: () => void; testID: string }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <Pressable testID={testID} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected }} onPress={onPress} style={styles.tab}>
      <PlateFill tone={selected ? 'on' : 'surface'} />
      <Text style={[styles.tabLabel, selected && styles.tabLabelOn]}>{label}</Text>
    </Pressable>
  );
}

// ช่องเลือก (รูป/กรอบ): สถานะ "เลือกอยู่" ไม่สื่อด้วยสีอย่างเดียว — มีเครื่องหมาย ✓ + ข้อความชื่อ + ขอบหนา + accessibilityState (UX-4)
function Tile({
  label,
  selected,
  disabled,
  onPress,
  testID,
  children,
}: {
  label: string;
  selected: boolean;
  disabled: boolean;
  onPress: () => void;
  testID: string;
  children: React.ReactNode;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.cell}>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ selected, disabled }}
        disabled={disabled}
        onPress={onPress}
        style={[styles.tile, selected && styles.tileSelected]}
      >
        <View style={styles.tileFace}>{children}</View>
        <Text style={[styles.tileLabel, selected && styles.tileLabelSelected]}>{selected ? `✓ ${label}` : label}</Text>
      </Pressable>
    </View>
  );
}

const makeStyles = ({ colors: c, fonts: f }: Theme) =>
  StyleSheet.create({
    identity: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingVertical: 16, paddingHorizontal: 20 },
    identityText: { flex: 1, minWidth: 0, gap: 2 },
    nameRow: { flexDirection: 'row', alignItems: 'center' },
    pencil: { width: SHAPE.minTouch, height: SHAPE.minTouch, alignItems: 'center', justifyContent: 'center' },
    pressed: { opacity: 0.6 },
    name: { flexShrink: 1, color: c.ink, fontFamily: f.displayBold, fontSize: 22, lineHeight: 30 },
    muted: { color: c.muted, fontFamily: f.body, fontSize: 13, lineHeight: 19 },
    coins: { color: c.warn, fontFamily: f.displaySemiBold, fontSize: 16, lineHeight: 22 },
    guest: { gap: 10 },
    loading: { color: c.muted, fontFamily: f.body, fontSize: 14, lineHeight: 20, textAlign: 'center', paddingBottom: 10 },
    skeletons: { gap: 14 },
    skeleton: { height: 48 },
    errorBlock: { gap: 12 },
    tabs: { flexDirection: 'row', gap: 2 },
    tab: { flex: 1, minHeight: SHAPE.minTouch, alignItems: 'center', justifyContent: 'center' },
    tabLabel: { color: c.ink, fontFamily: f.displayBold, fontSize: 15, lineHeight: 22 },
    tabLabelOn: { color: c.onPrimary },
    grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -3 },
    gridBusy: { opacity: 0.55 },
    cell: { width: '25%', padding: 3 },
    tile: { minHeight: 86, alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 8, paddingHorizontal: 2, borderWidth: 2, borderColor: 'transparent', borderRadius: SHAPE.radius },
    tileSelected: { borderColor: c.primary, backgroundColor: c.surface },
    tileFace: { alignItems: 'center', justifyContent: 'center' },
    tileLabel: { color: c.muted, fontFamily: f.body, fontSize: 11.5, lineHeight: 15, textAlign: 'center' },
    tileLabelSelected: { color: c.ink, fontFamily: f.bodySemiBold },
    saving: { color: c.muted, fontFamily: f.body, fontSize: 13, lineHeight: 19, textAlign: 'center' },
  });

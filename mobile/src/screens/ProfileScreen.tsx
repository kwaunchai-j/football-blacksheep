import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { PublicUser } from '../api/auth';
import { ApiError } from '../api/client';
import { fetchProfileOptions, setAvatar, setFrame, type FrameOption } from '../api/profile';
import { useUserState } from '../auth/useUser';
import Button from '../components/Button';
import PlayerAvatar from '../components/PlayerAvatar';
import Screen from '../components/Screen';
import { useFeatures } from '../features/useFeatures';
import { useFrameCatalogMap } from '../frames/catalog';
import type { Services } from '../services';
import { BORDER, ACCENT, DANGER, HIGHLIGHT, INK, INK_MUTED, INK_SUBTLE, SURFACE, SURFACE_ALT } from '../theme';

// จอโปรไฟล์ (T-2003 · T-2716 · AV-1…AV-4 · MA-12 · MA-14 · RM-8 · RM-17 · GA-4)
//
// - แสดงเฉพาะ publicName (MA-14) · อีเมลแสดงเมื่อไม่เป็น NULL ไม่งั้นบอกวิธีเข้าระบบ · ไม่มีช่อง "รูป Google" (AV-2)
// - **สมาชิก**: เลือกรูป (letter เป็นตัวแรก + preset) และกรอบที่ "มีอยู่" ใส่/ถอดได้ · ไม่มีราคา/ปุ่มซื้อ (ร้านค้า = หลัง MVP · RM-8)
// - **guest**: เปลี่ยนรูป/กรอบไม่ได้ (GA-4) — แต่เห็นกรอบ beta ที่ระบบใส่ให้อัตโนมัติ (RM-17) ในอวาตาร์ตัวอย่างด้านบน
// - การซ่อนอ่านจาก features ทุกจุด (RM-8): เหรียญ ← economy · ปุ่มสมัครสมาชิกของ guest ← guestUpgrade · สถิติ/อันดับฤดูกาลไม่แสดงใน beta (ยังไม่มีข้อมูลสถิติบนจอนี้)
// server ตอบ { user } ทุกครั้งที่แก้ → ใช้เป็นแหล่งความจริงเสมอ ไม่เดาสถานะเอง
export default function ProfileScreen({ services }: { services: Pick<Services, 'api' | 'user' | 'features' | 'frames' | 'signOut'> }) {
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
  // RM-17: ในจอเลือกกรอบแสดงเฉพาะกรอบที่ผู้เล่น "มีอยู่" ทุกโหมดของรุ่นนี้ (ไม่มีราคา/ปุ่มซื้อ — T-2102 หลัง MVP)
  const ownedFrames = frames.filter((f) => f.owned);

  const accountLine =
    user.kind === 'guest'
      ? features.economy
        ? 'บัญชี guest · ผูกกับเครื่องนี้ · ลบแอปแล้วเหรียญหาย'
        : 'บัญชี guest · ผูกกับเครื่องนี้'
      : (user.email ?? (user.provider === 'apple' ? 'เข้าสู่ระบบด้วย Apple' : user.provider === 'google' ? 'เข้าสู่ระบบด้วย Google' : null));

  return (
    <Screen>
      <View style={styles.hero}>
        <PlayerAvatar name={user.publicName} avatar={avatar} size={88} frameAssetUrl={currentFrame ? (assetUrls.get(currentFrame) ?? null) : null} />
        <Text testID="profile-name" accessibilityRole="header" style={styles.name}>
          {user.publicName}
        </Text>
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

      {user.kind === 'guest' ? (
        <View style={styles.card}>
          <Text testID="profile-guest-note" style={styles.cardText}>
            บัญชี guest เปลี่ยนรูปโปรไฟล์หรือกรอบเองไม่ได้{features.guestUpgrade ? ' · สมัครสมาชิกเพื่อปรับแต่งโปรไฟล์' : ''}
          </Text>
          {features.guestUpgrade ? (
            // T-2006 (อัปเกรด/รวมบัญชี) ยังไม่ถูกทำ และชะตาข้อมูล guest ยังไม่ตัดสิน (PQ-22) → แสดงปุ่มตามกติกา RM-8 แต่ยังกดไม่ได้
            <Button testID="profile-guest-upgrade" label="สมัครสมาชิกเพื่อเก็บความคืบหน้า" variant="secondary" disabled onPress={() => undefined} />
          ) : null}
        </View>
      ) : null}

      {isMember ? (
        loading ? (
          <Text testID="profile-loading" style={styles.muted}>
            กำลังโหลด…
          </Text>
        ) : loadError ? (
          <View style={styles.card}>
            <Text testID="profile-load-error" accessibilityRole="alert" style={styles.error}>
              {loadError}
            </Text>
            <Button testID="profile-retry" label="ลองใหม่" variant="secondary" onPress={retry} />
          </View>
        ) : (
          <>
            <Text accessibilityRole="header" style={styles.sectionTitle}>
              รูปโปรไฟล์
            </Text>
            <View style={styles.grid}>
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

            <Text accessibilityRole="header" style={styles.sectionTitle}>
              กรอบ
            </Text>
            <View style={styles.grid}>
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
        )
      ) : null}

      {actionError ? (
        <Text testID="profile-action-error" accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.error}>
          {actionError}
        </Text>
      ) : null}

      <Button testID="profile-signout" label="ออกจากระบบ" variant="secondary" onPress={() => void services.signOut()} />
    </Screen>
  );
}

// ช่องเลือก (รูป/กรอบ): สถานะ "เลือกอยู่" ไม่สื่อด้วยสีอย่างเดียว — มีข้อความชื่อ + ขอบหนา + accessibilityState (UX-4)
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
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.tile, selected && styles.tileSelected, disabled && styles.tileDisabled]}
    >
      <View style={styles.tileFace}>{children}</View>
      <Text numberOfLines={1} style={[styles.tileLabel, selected && styles.tileLabelSelected]}>
        {selected ? `✓ ${label}` : label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', gap: 8, paddingBottom: 8 },
  name: { color: INK, fontSize: 22, fontWeight: '700', marginTop: 8 },
  muted: { color: INK_MUTED, fontSize: 14 },
  coins: { color: HIGHLIGHT, fontSize: 16, fontWeight: '600' },
  card: { backgroundColor: SURFACE, borderRadius: 14, borderWidth: 1, borderColor: BORDER, padding: 16, gap: 12 },
  cardText: { color: INK_MUTED, fontSize: 14, lineHeight: 20 },
  sectionTitle: { color: INK, fontSize: 16, fontWeight: '600' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: {
    width: 88,
    alignItems: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 4,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: BORDER,
    backgroundColor: SURFACE_ALT,
  },
  tileSelected: { borderColor: ACCENT },
  tileDisabled: { opacity: 0.55 },
  tileFace: { minHeight: 62, alignItems: 'center', justifyContent: 'center' },
  tileLabel: { color: INK_SUBTLE, fontSize: 12 },
  tileLabelSelected: { color: INK },
  error: { color: DANGER, fontSize: 14 },
});

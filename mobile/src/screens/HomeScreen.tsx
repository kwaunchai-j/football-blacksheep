import { Link } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { useUserState } from '../auth/useUser';
import Button from '../components/Button';
import PlayerAvatar from '../components/PlayerAvatar';
import Screen from '../components/Screen';
import { appConfig } from '../config/env';
import { useFeatures } from '../features/useFeatures';
import { useFrameCatalogMap } from '../frames/catalog';
import { useGameActions, useGameState } from '../game/gameContexts';
import { ROOM_CODE_LENGTH, normalizeRoomCode, type GameMode } from '../game/gameStore';
import type { Services } from '../services';
import { ACCENT, BORDER, HIGHLIGHT, INFO, INK, INK_MUTED, INK_SUBTLE, PLUM, SURFACE, SURFACE_ALT } from '../theme';

// หน้าแรก (T-2101 · T-2107 · MA-14 · RC-1 · PN-12 · RM-8) — สร้างห้อง · เข้าด้วยรหัส 5 ตัว · เข้าคิวสุ่มมาตรฐาน
//
// - สร้างห้องฟรีสำหรับทุกคน: ไม่มีข้อความ/ปุ่มที่สื่อว่ามีต้นทุน · ไม่ส่งชื่อ (server กำหนด) · ไม่มีตัวเลือกห้อง Hard ในรุ่นนี้ (Q-22 ข · T-2102 หลัง MVP)
// - แสดงเฉพาะ publicName (MA-14) — ไม่ fallback เป็นชื่อจริง · ไม่มียอดเหรียญ/ปุ่มโฆษณา/ร้านค้า (หลัง MVP)
// - ทางเข้าที่ปิดตาม release mode อ่านจาก features ทุกจุด ไม่ฝังค่า (RM-8): ตารางคะแนน ← leaderboard · ทายนักเตะบนหัว ← headsup
export const MODES: readonly { value: GameMode; label: string; desc: string; tint: string }[] = [
  { value: 'blacksheep', label: 'แกะดำ', desc: 'ใบ้คำ แล้วจับคนที่ไม่เหมือนใคร · 3–12 คน', tint: ACCENT },
  { value: 'quiz', label: 'ทายคำถามฟุตบอล', desc: 'ตอบเร็วและถูก ได้แต้มเยอะ · 3–12 คน', tint: INFO },
  { value: 'whoami', label: 'ใครคือใคร', desc: 'ทุกคนเห็นตัวตนคุณ ยกเว้นคุณ · 3–12 คน', tint: PLUM },
];
const CLUE_ROUNDS = [3, 5, 7] as const;

export default function HomeScreen({ services }: { services: Pick<Services, 'user' | 'features' | 'frames'> }) {
  const { user } = useUserState(services.user);
  const { features } = useFeatures(services.features);
  const assetUrls = useFrameCatalogMap(services.frames);
  const { pending, connected } = useGameState();
  const { createRoom, joinRoom, joinQueue } = useGameActions();

  const [mode, setMode] = useState<GameMode>('blacksheep');
  const [clueRounds, setClueRounds] = useState<number>(3);
  const [joining, setJoining] = useState(false);
  const [code, setCode] = useState('');

  const normalized = normalizeRoomCode(code);
  const frameCode = user?.avatar?.frameCode ?? null;

  return (
    <Screen>
      <View style={styles.header}>
        {user ? (
          <>
            <PlayerAvatar name={user.publicName} avatar={user.avatar} size={44} frameAssetUrl={frameCode ? (assetUrls.get(frameCode) ?? null) : null} />
            <View style={styles.headerText}>
              <Text style={styles.muted}>สวัสดี</Text>
              {/* แสดงเฉพาะ publicName (MA-14) */}
              <Text testID="home-user" style={styles.userName} numberOfLines={1}>
                {user.publicName}
              </Text>
            </View>
          </>
        ) : null}
        <Link href="/profile" testID="home-profile-link" accessibilityRole="link" accessibilityLabel="โปรไฟล์" style={styles.link}>
          โปรไฟล์
        </Link>
      </View>

      <View>
        <Text accessibilityRole="header" style={styles.title}>
          FUTDiva
        </Text>
        <Text style={styles.subtitle}>เลือกเกม แล้วชวนเพื่อนมาเล่นกัน</Text>
      </View>

      <View accessibilityRole="radiogroup" style={styles.modes}>
        {MODES.map((m) => {
          const selected = m.value === mode;
          return (
            <Pressable
              key={m.value}
              testID={`mode-${m.value}`}
              accessibilityRole="radio"
              accessibilityLabel={m.label}
              accessibilityState={{ selected, checked: selected }}
              onPress={() => setMode(m.value)}
              style={[styles.modeCard, selected && styles.modeSelected]}
            >
              <View style={[styles.dot, { backgroundColor: m.tint }]} />
              <View style={styles.modeText}>
                <Text style={styles.modeLabel}>{m.label}</Text>
                <Text style={styles.muted}>{m.desc}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>

      {mode === 'blacksheep' ? (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>จำนวนรอบใบ้ (ก่อนเปิดโหวต)</Text>
          <View accessibilityRole="radiogroup" style={styles.row}>
            {CLUE_ROUNDS.map((n) => (
              <Pressable
                key={n}
                testID={`rounds-${n}`}
                accessibilityRole="radio"
                accessibilityLabel={`${n} รอบ`}
                accessibilityState={{ selected: clueRounds === n, checked: clueRounds === n }}
                onPress={() => setClueRounds(n)}
                style={[styles.chip, clueRounds === n && styles.chipSelected]}
              >
                <Text style={styles.chipText}>{n} รอบ</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      <Button testID="create-room" label="สร้างห้อง" busy={pending === 'create'} disabled={pending !== null} onPress={() => createRoom(mode, mode === 'blacksheep' ? clueRounds : undefined)} />

      <Button
        testID="toggle-join"
        label="ใส่รหัสห้อง"
        variant="secondary"
        disabled={pending !== null}
        accessibilityHint="เปิดช่องกรอกรหัสห้อง"
        onPress={() => setJoining((v) => !v)}
      />
      {joining ? (
        <View style={styles.row}>
          <TextInput
            testID="join-code-input"
            accessibilityLabel="รหัสห้อง"
            placeholder={`รหัสห้อง ${ROOM_CODE_LENGTH} ตัวอักษร`}
            placeholderTextColor={INK_SUBTLE}
            autoFocus
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={ROOM_CODE_LENGTH + 2}
            value={code}
            onChangeText={setCode}
            onSubmitEditing={() => normalized.length === ROOM_CODE_LENGTH && joinRoom(normalized)}
            style={styles.input}
          />
          <Button
            testID="join-room"
            label="เข้า"
            busy={pending === 'join'}
            disabled={pending !== null || normalized.length !== ROOM_CODE_LENGTH}
            onPress={() => joinRoom(normalized)}
            style={styles.joinBtn}
          />
        </View>
      ) : null}

      {/* คิวสุ่มมาตรฐาน — guest และสมาชิกเข้าได้ (MM-2) · ไม่แสดงราคา/ยอดเหรียญ (คิวฟรี · RM-5) */}
      <Button testID="join-queue" label="สุ่มหาผู้เล่น" variant="secondary" disabled={pending !== null} accessibilityHint="เข้าคิวจับคู่ ครบคนเกมเริ่มทันที" onPress={joinQueue} />
      <Text style={styles.hint}>ครบคนเกมเริ่มทันที (แกะดำ ระดับมาตรฐาน)</Text>

      {features.headsup ? (
        <Link href="/headsup" testID="entry-headsup" accessibilityRole="link" style={styles.entry}>
          ทายนักเตะบนหัว
        </Link>
      ) : null}
      {features.leaderboard ? (
        <Link href="/leaderboard" testID="entry-leaderboard" accessibilityRole="link" style={styles.entry}>
          ตารางคะแนน
        </Link>
      ) : null}

      {user ? (
        <Text style={styles.hint}>เล่นในชื่อ {user.publicName}</Text>
      ) : null}
      {!connected ? (
        <Text testID="home-offline" accessibilityLiveRegion="polite" style={styles.hint}>
          กำลังเชื่อมต่อเซิร์ฟเวอร์...
        </Text>
      ) : null}

      {/* ไว้ตรวจว่าชี้ server ถูกตัวบนเครื่องจริง — ไม่โชว์ใน build production */}
      {appConfig.appEnv !== 'production' ? (
        <View>
          <Text testID="build-profile" style={styles.dev}>
            profile: {appConfig.appEnv}
          </Text>
          <Text testID="api-base-url" style={styles.dev}>
            API_BASE_URL: {appConfig.apiBaseUrl}
          </Text>
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  headerText: { flex: 1, minWidth: 0 },
  userName: { color: INK, fontSize: 16, fontWeight: '600' },
  link: { color: ACCENT, fontSize: 15, paddingVertical: 12, paddingHorizontal: 4, marginLeft: 'auto' },
  title: { color: INK, fontSize: 30, fontWeight: '700' },
  subtitle: { color: INK_MUTED, fontSize: 15, marginTop: 4 },
  muted: { color: INK_MUTED, fontSize: 12 },
  modes: { gap: 10 },
  modeCard: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, padding: 14, borderRadius: 16, backgroundColor: SURFACE, borderWidth: 2, borderColor: 'transparent' },
  modeSelected: { borderColor: ACCENT },
  dot: { width: 12, height: 12, borderRadius: 6 },
  modeText: { flex: 1, gap: 2 },
  modeLabel: { color: INK, fontSize: 16, fontWeight: '600' },
  section: { gap: 8 },
  sectionTitle: { color: INK_MUTED, fontSize: 13 },
  row: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  chip: { flex: 1, minHeight: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: SURFACE_ALT, borderWidth: 1, borderColor: BORDER },
  chipSelected: { borderColor: ACCENT, borderWidth: 2 },
  chipText: { color: INK, fontSize: 15 },
  input: { flex: 1, minHeight: 48, borderRadius: 14, borderWidth: 1, borderColor: BORDER, backgroundColor: SURFACE, color: INK, paddingHorizontal: 14, fontSize: 18, fontWeight: '700', letterSpacing: 3 },
  joinBtn: { minWidth: 80 },
  hint: { color: INK_MUTED, fontSize: 12, textAlign: 'center' },
  entry: { color: HIGHLIGHT, fontSize: 16, paddingVertical: 10, textAlign: 'center' },
  dev: { color: INK_SUBTLE, fontSize: 11, textAlign: 'center' },
});

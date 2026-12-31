import { Link, useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import type { FeatureKey } from '../api/appConfig';
import { useUserState } from '../auth/useUser';
import Button from '../components/Button';
import Logo from '../components/LogoC';
import ModePicture, { type ModePictureKind } from '../components/ModePicture';
import PlayerAvatar from '../components/PlayerAvatar';
import Screen from '../components/Screen';
import { resolveApiBaseUrl } from '../config/apiBase';
import { appConfig } from '../config/env';
import { useFeatures } from '../features/useFeatures';
import { useFrameCatalogMap } from '../frames/catalog';
import { useGameActions, useGameState } from '../game/gameContexts';
import { ROOM_CODE_LENGTH, normalizeRoomCode, type GameMode } from '../game/gameStore';
import { PLAYERS_LABEL, WHOAMI_FEATURE } from '../game/roomOptions';
import type { Services } from '../services';
import { SHAPE, type Theme } from '../theme';
import { useThemedStyles, useTheme } from '../useTheme';

// หน้าแรก (T-2101 · T-2107 · T-2803 · MA-14 · RC-1 · PN-12 · RM-8 · UX-26 · UX-28 · UX-29 · UX-30 · UX-50) — สร้างห้อง · เข้าด้วยรหัส 5 ตัว · เข้าคิวสุ่มมาตรฐาน · เลือก Heads Up
// ฐานคือ `uxui/redesign-v2.html` ฉบับที่อนุมัติ 2026-12-08: การ์ดโหมดเป็นป้ายเอียง 10° (แบบ 2 ของ UX-28) มีภาพประจำโหมด · ปุ่มสร้างห้องติดล่างพร้อมชื่อโหมด · ช่องรหัส 5 ช่องแสดงเลย
//
// - สร้างห้องฟรีสำหรับทุกคน: ไม่มีข้อความ/ปุ่มที่สื่อว่ามีต้นทุน · ไม่ส่งชื่อ (server กำหนด) · ไม่มีตัวเลือกห้อง Hard ในรุ่นนี้ (Q-22 ข · T-2102 หลัง MVP)
// - แสดงเฉพาะ publicName (MA-14) — ไม่ fallback เป็นชื่อจริง · ไม่มียอดเหรียญ/ปุ่มโฆษณา/ร้านค้า (หลัง MVP)
// - ทางเข้าที่ปิดตาม release mode อ่านจาก features ทุกจุด ไม่ฝังค่า (RM-8): ตารางคะแนน ← leaderboard · การ์ด "ทายนักเตะบนหัว" ← headsup · การ์ด "ใครคือใคร" ← whoami (RM-18)
//   ปิด = ไม่แสดงเลย (ไม่ใช่แสดงแบบกดไม่ได้) · เรียก config ไม่สำเร็จก็ซ่อน (ค่าตั้งต้นเป็น beta)
// - "ทายนักเตะบนหัว" ไม่ใช่ห้อง (เครื่องเดียว — RM-19): เลือกการ์ดแล้วปุ่มหลักเป็น "เลือกหมวดและเวลา" ไปที่ /headsup (จอเกม T-2106)
type Choice = GameMode | 'headsup';

type Card = { value: Choice; label: string; desc: string; meta: string; picture: ModePictureKind | null; feature?: FeatureKey };

// ลำดับตามฉบับอนุมัติ: แกะดำ · ทายคำถามฟุตบอล · ทายนักเตะบนหัว (+ ใครคือใคร เมื่อสวิตช์เปิด — ฉบับ POC ซ่อนทั้งใบ)
const WHOAMI_PLAYERS_LABEL = '3–10 คน'; // server/src/game/constants.js MIN_PLAYERS · MAX_PLAYERS_WHOAMI (มีเทสต์เทียบ)
export const MODE_CARDS: readonly Card[] = [
  { value: 'blacksheep', label: 'แกะดำ', desc: 'ใบ้คำ แล้วจับคนที่ไม่เหมือนใคร', meta: PLAYERS_LABEL, picture: 'sheep' },
  { value: 'quiz', label: 'ทายคำถามฟุตบอล', desc: 'ตอบเร็วและถูก ได้แต้มเยอะ', meta: PLAYERS_LABEL, picture: 'question' },
  { value: 'headsup', label: 'ทายนักเตะบนหัว', desc: 'แปะมือถือที่หน้าผาก ให้เพื่อนใบ้', meta: 'เครื่องเดียว', picture: 'forehead', feature: 'headsup' },
  { value: 'whoami', label: 'ใครคือใคร', desc: 'ทุกคนเห็นชื่อของคุณ ยกเว้นคุณ', meta: WHOAMI_PLAYERS_LABEL, picture: 'circle', feature: WHOAMI_FEATURE },
];
const CLUE_ROUNDS = [3, 5, 7] as const;

export default function HomeScreen({ services }: { services: Pick<Services, 'user' | 'features' | 'frames'> }) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const router = useRouter();
  const { user } = useUserState(services.user);
  const { features } = useFeatures(services.features);
  const assetUrls = useFrameCatalogMap(services.frames);
  const { pending, connected } = useGameState();
  const { createRoom, joinRoom, joinQueue } = useGameActions();

  const [chosen, setChosen] = useState<Choice>('blacksheep');
  const [clueRounds, setClueRounds] = useState<number>(3);
  const [code, setCode] = useState('');
  const [codeFocused, setCodeFocused] = useState(false);

  // การ์ดที่ปิดอยู่ไม่โผล่ในรายการ · ถ้าเลือกไว้แล้วถูกปิดทีหลัง (config รีเฟรช) ให้ตกกลับแกะดำ ไม่ส่งสร้างห้องโหมดที่ปิดโดยที่ไม่มีการ์ดให้เห็น
  const visible = MODE_CARDS.filter((m) => !m.feature || features[m.feature]);
  const selected: Choice = visible.some((m) => m.value === chosen) ? chosen : 'blacksheep';
  const card = visible.find((m) => m.value === selected) ?? MODE_CARDS[0];
  const isHeadsUp = selected === 'headsup';
  const normalized = normalizeRoomCode(code);
  const frameCode = user?.avatar?.frameCode ?? null;
  const frameAssetUrl = frameCode ? (assetUrls.get(frameCode) ?? null) : null;
  const locked = pending !== null;
  const codeReady = normalized.length === ROOM_CODE_LENGTH;
  const canJoin = codeReady && !locked && connected;
  const cursor = codeFocused ? Math.min(normalized.length, ROOM_CODE_LENGTH - 1) : -1;

  function submitCode() {
    if (canJoin) joinRoom(normalized);
  }

  return (
    <Screen bare>
      {!connected ? (
        <View testID="home-offline" accessibilityLiveRegion="polite" style={styles.offline}>
          <Text style={styles.offlineText}>กำลังเชื่อมต่อเซิร์ฟเวอร์…</Text>
        </View>
      ) : null}

      <View style={styles.header}>
        <Logo />
        <Link href="/profile" asChild>
          <Pressable
            testID="home-profile-link"
            accessibilityRole="link"
            accessibilityLabel={user ? `โปรไฟล์ ${user.publicName}` : 'โปรไฟล์'}
            style={styles.me}
          >
            {user ? <PlayerAvatar name={user.publicName} avatar={user.avatar} size={40} frameAssetUrl={frameAssetUrl} /> : null}
            <View style={styles.meText}>
              {/* แสดงเฉพาะ publicName (MA-14) */}
              {user ? (
                <Text testID="home-user" numberOfLines={1} style={styles.userName}>
                  {user.publicName}
                </Text>
              ) : null}
              <Text style={styles.profileLabel}>โปรไฟล์</Text>
            </View>
          </Pressable>
        </Link>
      </View>

      <View accessibilityRole="radiogroup" accessibilityLabel="เลือกเกม" style={styles.modes}>
        {visible.map((m) => {
          const on = m.value === selected;
          return (
            <View key={m.value} style={styles.modeBlock}>
              <ModeCard card={m} on={on} onPress={() => setChosen(m.value)} />
              {on && m.value === 'blacksheep' ? (
                <View accessibilityRole="radiogroup" accessibilityLabel="รอบใบ้ก่อนโหวต" style={styles.rounds}>
                  <Text style={styles.roundsLabel}>รอบใบ้ก่อนโหวต</Text>
                  {CLUE_ROUNDS.map((n) => {
                    const sel = clueRounds === n;
                    return (
                      <Pressable
                        key={n}
                        testID={`rounds-${n}`}
                        accessibilityRole="radio"
                        accessibilityLabel={`${n} รอบ`}
                        accessibilityState={{ selected: sel, checked: sel }}
                        onPress={() => setClueRounds(n)}
                        style={styles.roundTile}
                      >
                        <View pointerEvents="none" style={[styles.roundPlate, sel && { backgroundColor: colors.ink }]} />
                        <Text style={[styles.roundText, sel && { color: colors.bg }]}>{n}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              ) : null}
            </View>
          );
        })}
      </View>

      <View style={styles.spacer} />

      {/* ปุ่มสร้างห้องติดล่าง (UX-26) — ข้อความมีชื่อโหมด · Heads Up ไม่ใช่ห้อง จึงไม่ต้องรอ server และไม่ล็อกตามการเชื่อมต่อ */}
      <View style={styles.dock}>
        {isHeadsUp ? (
          <Button testID="choose-headsup" label="เลือกหมวดและเวลา" disabled={locked} onPress={() => router.push('/headsup')} />
        ) : (
          <Button
            testID="create-room"
            label={`สร้างห้อง${card.label}`}
            busy={pending === 'create'}
            busyLabel="กำลังสร้างห้อง…"
            disabled={locked || !connected}
            onPress={() => createRoom(selected as GameMode, selected === 'blacksheep' ? clueRounds : undefined)}
          />
        )}

        <Text style={[styles.hint, styles.hintLeft]}>มีรหัสห้องจากเพื่อน</Text>
        <View style={styles.codeRow}>
          <View style={styles.cells}>
            {Array.from({ length: ROOM_CODE_LENGTH }, (_, i) => (
              <View key={i} importantForAccessibility="no-hide-descendants" style={styles.cell}>
                <View pointerEvents="none" style={[styles.cellPlate, i === cursor && styles.cellPlateCur]} />
                <Text style={styles.cellText}>{normalized[i] ?? ''}</Text>
              </View>
            ))}
            {/* ช่องพิมพ์จริงวางทับ 5 ช่อง มองไม่เห็น (opacity) — แตะที่ไหนก็พิมพ์ได้ · ตัวอักษรที่เห็นคือช่องข้างล่าง */}
            <TextInput
              testID="join-code-input"
              accessibilityLabel="รหัสห้อง"
              accessibilityHint={`พิมพ์รหัส ${ROOM_CODE_LENGTH} ตัวอักษรจากเพื่อน`}
              autoCapitalize="characters"
              autoCorrect={false}
              caretHidden
              contextMenuHidden
              selectionColor="transparent"
              maxLength={ROOM_CODE_LENGTH + 2}
              value={code}
              onChangeText={setCode}
              onFocus={() => setCodeFocused(true)}
              onBlur={() => setCodeFocused(false)}
              onSubmitEditing={submitCode}
              returnKeyType="go"
              style={styles.codeInput}
            />
          </View>
          <Pressable
            testID="join-room"
            accessibilityRole="button"
            accessibilityLabel="เข้า"
            accessibilityHint="เข้าห้องด้วยรหัสที่กรอก"
            accessibilityState={{ disabled: !canJoin, busy: pending === 'join' }}
            disabled={!canJoin}
            onPress={submitCode}
            style={styles.go}
          >
            <View pointerEvents="none" style={[styles.goPlate, canJoin && styles.goPlateOn]} />
            {pending === 'join' ? <ActivityIndicator color={colors.muted} /> : <Text style={[styles.goText, canJoin && { color: colors.onPrimary }]}>เข้า</Text>}
          </Pressable>
        </View>

        {/* คิวสุ่มมาตรฐาน — guest และสมาชิกเข้าได้ (MM-2) · ไม่แสดงราคา/ยอดเหรียญ (คิวฟรี · RM-5) · เป็นของแกะดำเท่านั้น */}
        <Button
          testID="join-queue"
          label="สุ่มหาผู้เล่น · แกะดำ"
          variant="secondary"
          disabled={locked || !connected}
          accessibilityHint="เข้าคิวจับคู่ ครบคนเกมเริ่มทันที"
          onPress={joinQueue}
        />
        <Text style={[styles.hint, styles.hintCenter]}>ครบคนเกมเริ่มทันที (ระดับมาตรฐาน)</Text>

        {features.leaderboard ? (
          <Link href="/leaderboard" testID="entry-leaderboard" accessibilityRole="link" style={styles.entry}>
            ตารางคะแนน
          </Link>
        ) : null}

        {/* ไว้ตรวจว่าชี้ server ถูกตัวบนเครื่องจริง — ไม่โชว์ใน build production และเว็บที่ export แล้ว (คนเล่นเห็น · review.md #155) */}
        {appConfig.appEnv !== 'production' && (Platform.OS !== 'web' || __DEV__) ? (
          <View>
            <Text testID="build-profile" style={styles.dev}>
              profile: {appConfig.appEnv}
            </Text>
            <Text testID="api-base-url" style={styles.dev}>
              API_BASE_URL: {resolveApiBaseUrl(appConfig.apiBaseUrl)}
            </Text>
          </View>
        ) : null}
      </View>
    </Screen>
  );
}

// การ์ดโหมดแบบป้ายเอียง (UX-28 แบบ 2 · UX-30): ชั้นพื้นเอียง 10° แยกจากเนื้อหาที่ตั้งตรง · เลือกอยู่ = พื้นฟ้า + แถบ ink ที่ขอบขวา + ภาพใหญ่ขึ้น · พื้นที่กดเป็นสี่เหลี่ยมสูง ≥ 70
function ModeCard({ card, on, onPress }: { card: Card; on: boolean; onPress: () => void }) {
  const styles = useThemedStyles(makeStyles);
  const pictureWidth = card.picture === 'sheep' ? (on ? 92 : 70) : on ? 70 : 58;
  return (
    <Pressable
      testID={`mode-${card.value}`}
      accessibilityRole="radio"
      accessibilityLabel={card.label}
      accessibilityHint={`${card.desc} · ${card.meta}`}
      accessibilityState={{ selected: on, checked: on }}
      onPress={onPress}
      style={[styles.card, on && styles.cardOn]}
    >
      <View pointerEvents="none" style={[styles.cardPlate, on && styles.cardPlateOn]} />
      {on ? <View pointerEvents="none" style={styles.cardStripe} /> : null}
      <View style={styles.cardRow}>
        {card.picture ? (
          <View style={{ width: pictureWidth }}>
            <ModePicture kind={card.picture} selected={on} width={pictureWidth} />
          </View>
        ) : null}
        <View style={styles.cardText}>
          <Text style={[styles.cardName, on && styles.cardTextOn]}>{card.label}</Text>
          <Text style={[styles.cardDesc, on && styles.cardTextOn]}>{on ? `${card.desc} · ${card.meta}` : card.desc}</Text>
        </View>
      </View>
    </Pressable>
  );
}

const makeStyles = ({ colors: c, fonts: f }: Theme) =>
  StyleSheet.create({
    offline: { paddingVertical: 8, paddingHorizontal: 16, backgroundColor: c.surface },
    offlineText: { color: c.warn, fontFamily: f.bodySemiBold, fontSize: 13.5, lineHeight: 20 },
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 6, paddingBottom: 12, paddingHorizontal: 16, gap: 12 },
    // ผู้เล่น: รูปชิดขวา ชื่อ + "โปรไฟล์" เรียงชิดขวาทางซ้ายของรูป (ร่าง .me) — ทั้งก้อนเป็นลิงก์ไปโปรไฟล์ สูง ≥ 48
    me: { flexShrink: 1, flexDirection: 'row-reverse', alignItems: 'center', gap: 12, minHeight: 48 },
    meText: { flexShrink: 1, alignItems: 'flex-end' },
    userName: { color: c.ink, fontFamily: f.displaySemiBold, fontSize: 16, lineHeight: 20, maxWidth: 160 },
    profileLabel: { color: c.primary, fontFamily: f.body, fontSize: 12.5, lineHeight: 18 },

    modes: { gap: 16, paddingTop: 8 },
    modeBlock: { gap: 16 },
    card: { marginLeft: -12, marginRight: 26, paddingVertical: 11, paddingLeft: 24, paddingRight: 8, minHeight: 70, justifyContent: 'center' },
    cardOn: { marginRight: 22, paddingVertical: 16 },
    cardPlate: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: c.surface, borderRadius: SHAPE.radius, transform: [{ skewX: SHAPE.skew }] },
    cardPlateOn: { backgroundColor: c.primary },
    cardStripe: { position: 'absolute', top: 0, bottom: 0, right: -14, width: 6, backgroundColor: c.ink, transform: [{ skewX: SHAPE.skew }] },
    cardRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    cardText: { flex: 1, minWidth: 0, gap: 2 },
    cardName: { color: c.ink, fontFamily: f.displayBold, fontSize: 19, lineHeight: 25 },
    cardDesc: { color: c.muted, fontFamily: f.body, fontSize: 12.5, lineHeight: 18 },
    cardTextOn: { color: c.onPrimary },

    rounds: { flexDirection: 'row', alignItems: 'center', gap: 10, marginLeft: 22, marginRight: 32 },
    roundsLabel: { flex: 1, color: c.muted, fontFamily: f.body, fontSize: 13, lineHeight: 18 },
    roundTile: { width: 54, height: SHAPE.minTouch, alignItems: 'center', justifyContent: 'center' },
    roundPlate: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: c.surface, borderRadius: SHAPE.radius, transform: [{ skewX: SHAPE.skew }] },
    roundText: { color: c.ink, fontFamily: f.displayBold, fontSize: 18 },

    spacer: { flex: 1, minHeight: 16 },
    dock: { paddingHorizontal: 16, paddingBottom: 20, gap: 10 },
    hint: { color: c.muted, fontFamily: f.body, fontSize: 13, lineHeight: 19 },
    hintLeft: { marginBottom: -4 },
    hintCenter: { textAlign: 'center' },

    codeRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    cells: { flex: 1, flexDirection: 'row', gap: 2, height: 52 },
    cell: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    cellPlate: { position: 'absolute', top: 0, bottom: 0, left: 4, right: 4, borderWidth: 1.5, borderColor: c.edge, backgroundColor: c.bg, transform: [{ skewX: SHAPE.skew }] },
    cellPlateCur: { borderWidth: 2, borderColor: c.primary },
    cellText: { color: c.ink, fontFamily: f.displayBold, fontSize: 22, lineHeight: 28 },
    // ซ่อนตัวหนังสือด้วย opacity ทั้งช่อง — บน Android `color: 'transparent'` ไม่ซ่อนตัวอักษร (เห็นซ้อนกับช่องแรก) · ห้ามเป็น 0: iOS ไม่รับการแตะเมื่อต่ำกว่า 0.01
    codeInput: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, color: 'transparent', backgroundColor: 'transparent', fontSize: 22, opacity: 0.02 },
    go: { width: 66, height: 52, alignItems: 'center', justifyContent: 'center' },
    goPlate: { position: 'absolute', top: 0, bottom: 0, left: 5, right: 5, borderWidth: 1.5, borderColor: c.edge, transform: [{ skewX: SHAPE.skew }] },
    goPlateOn: { backgroundColor: c.primary, borderColor: c.primary },
    goText: { color: c.muted, fontFamily: f.displayBold, fontSize: 17 },

    entry: { color: c.primary, fontFamily: f.bodyMedium, fontSize: 16, paddingVertical: 10, textAlign: 'center' },
    dev: { color: c.muted, fontFamily: f.body, fontSize: 11, textAlign: 'center' },
  });

import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import type { AvatarInfo } from '../api/auth';
import BetaFrameNotice from '../components/BetaFrameBanner';
import Button from '../components/Button';
import ConfirmDialog from '../components/ConfirmDialog';
import Plate, { plateInk } from '../components/Plate';
import RevealButton from '../components/RevealButton';
import RoomAvatar, { NameBar } from '../components/RoomAvatar';
import RoomFrame from '../components/RoomFrame';
import RoomResync from '../components/RoomResync';
import SectionTitle from '../components/SectionTitle';
import { useFrameCatalogMap } from '../frames/catalog';
import { frameAssetFor } from '../game/avatars';
import { useGameActions, useGameState } from '../game/gameContexts';
import { headsUpDevice, type HeadsUpDevice } from '../game/headsupDevice';
import { useRoomNames } from '../game/useRoomNames';
import type { Services } from '../services';
import type { Theme } from '../theme';
import { useTheme, useThemedStyles } from '../useTheme';

// ใครคือใคร — เล่นต่อหน้ากันในวง คนละเครื่อง (ผู้ใช้เคาะ 2026-12-31): เห็นชื่อของเพื่อนทุกคน ของตัวเองเป็น "?"
// ถาม ตอบ ทาย กันปากเปล่า — จอนี้มีแค่ ดูชื่อของตัวเอง (ย้อนไม่ได้ในรอบนั้น) และหัวห้องสุ่มรอบใหม่/จบเกม
export type WhoamiOther = { pid: string; nickname: string; avatar?: AvatarInfo | null; name: string; revealed: boolean };
type Ask = 'mine' | 'next' | 'end';

const DIALOG: Record<Ask, { title: string; message: string; confirmLabel: string }> = {
  mine: { title: 'ดูชื่อของคุณเลยไหม?', message: 'ดูแล้วซ่อนกลับไม่ได้จนกว่าจะเริ่มรอบใหม่', confirmLabel: 'ดูชื่อของฉัน' },
  next: { title: 'สุ่มรอบใหม่?', message: 'ทุกคนจะได้ชื่อใหม่ทันที รวมคนที่ยังทายไม่ออก', confirmLabel: 'สุ่มรอบใหม่' },
  end: { title: 'จบเกมกลับห้องรอ?', message: 'ทุกคนในห้องจะถูกพากลับไปห้องรอ', confirmLabel: 'จบเกม' },
};

export default function WhoamiScreen({ services, device = headsUpDevice }: { services: Pick<Services, 'frames'>; device?: Pick<HeadsUpDevice, 'keepAwake' | 'watchActive'> }) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const { whoami, isHost } = useGameState();
  const { revealMine, nextWhoamiRound, playAgain } = useGameActions();
  const assetUrls = useFrameCatalogMap(services.frames);
  const { who, toggle } = useRoomNames();
  const [dialog, setDialog] = useState<{ ask: Ask; open: boolean }>({ ask: 'mine', open: false }); // เก็บ ask ไว้ตอนปิด ข้อความจะได้ไม่เปลี่ยนระหว่างกล่องจางหาย
  const openDialog = (ask: Ask) => setDialog({ ask, open: true });
  const close = () => setDialog((d) => ({ ...d, open: false }));

  // วางเครื่องไว้คุยกัน จอต้องไม่ดับ · เบราว์เซอร์ปล่อยล็อกเองเมื่อสลับแอป จึงขอใหม่ทุกครั้งที่กลับมา
  useEffect(() => {
    void device.keepAwake(true);
    const unwatch = device.watchActive((active) => {
      if (active) void device.keepAwake(true);
    });
    return () => {
      unwatch();
      void device.keepAwake(false);
    };
  }, [device]);

  if (!whoami) return <RoomResync screen="whoami" />;

  const others = (whoami.others ?? []) as WhoamiOther[];
  const mine = (whoami.mine ?? null) as string | null;
  const act = { mine: revealMine, next: nextWhoamiRound, end: playAgain };

  return (
    <RoomFrame
      title="ใครคือใคร"
      subtitle="ถามเพื่อนในวงให้รู้ว่าคุณคือใคร"
      foot={
        isHost ? (
          <>
            <Button testID="next-round" label="สุ่มรอบใหม่" onPress={() => openDialog('next')} />
            <Button testID="end-game" compact label="จบเกม กลับห้องรอ" variant="secondary" onPress={() => openDialog('end')} />
          </>
        ) : (
          <Text testID="waiting-host" style={styles.waiting}>
            หัวห้องเป็นคนกดสุ่มรอบใหม่
          </Text>
        )
      }
    >
      <BetaFrameNotice assetUrls={assetUrls} />

      <Plate tone="on" style={styles.mine}>
        <Text style={[styles.mineCaption, { color: plateInk(colors, 'on') }]}>คุณคือ</Text>
        <Text testID="my-name" accessibilityLiveRegion="polite" accessibilityLabel={mine ?? 'ยังไม่เปิดดู'} style={[mine ? styles.mineName : styles.mineHidden, { color: plateInk(colors, 'on') }]}>
          {mine ?? '?'}
        </Text>
      </Plate>
      {mine ? null : <Button testID="reveal-mine" compact label="ดูชื่อของฉัน" variant="secondary" onPress={() => openDialog('mine')} />}

      <View>
        <SectionTitle>เพื่อนในวง</SectionTitle>
        {others.map((o) => {
          const w = who(o.pid, o.nickname);
          return (
            <View key={o.pid} testID={`other-${o.pid}`} style={styles.row}>
              <RoomAvatar who={w} avatar={o.avatar} size={44} frameAssetUrl={frameAssetFor(assetUrls, o.avatar)} />
              <View style={styles.rowText}>
                {w.pending ? (
                  <NameBar />
                ) : (
                  <Text numberOfLines={1} style={styles.nick}>
                    {w.name}
                    {o.revealed ? ' · เปิดดูแล้ว' : ''}
                  </Text>
                )}
                <Text testID={`name-${o.pid}`} style={styles.name}>
                  {o.name}
                </Text>
              </View>
              {w.blocked ? <RevealButton testID={`reveal-${o.pid}`} revealed={!w.covered} onPress={() => toggle(w.key)} /> : null}
            </View>
          );
        })}
      </View>

      <ConfirmDialog
        testID="whoami-dialog"
        visible={dialog.open}
        {...DIALOG[dialog.ask]}
        onCancel={close}
        onConfirm={() => {
          act[dialog.ask]();
          close();
        }}
      />
    </RoomFrame>
  );
}

const makeStyles = ({ colors: c, fonts: f }: Theme) =>
  StyleSheet.create({
    mine: { alignItems: 'center', paddingVertical: 12, paddingHorizontal: 24 },
    mineCaption: { fontFamily: f.body, fontSize: 14, lineHeight: 20 },
    mineHidden: { fontFamily: f.displayBold, fontSize: 56, lineHeight: 72 },
    mineName: { fontFamily: f.displayBold, fontSize: 32, lineHeight: 44, textAlign: 'center' },
    row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, paddingVertical: 8, paddingHorizontal: 4, borderBottomWidth: 1, borderBottomColor: c.line },
    rowText: { flex: 1, minWidth: 0 },
    nick: { color: c.muted, fontFamily: f.body, fontSize: 13, lineHeight: 19 },
    name: { color: c.ink, fontFamily: f.displayBold, fontSize: 22, lineHeight: 30 },
    waiting: { color: c.muted, fontFamily: f.body, fontSize: 15, lineHeight: 22, textAlign: 'center', paddingVertical: 8 },
  });

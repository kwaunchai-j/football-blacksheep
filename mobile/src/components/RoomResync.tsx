import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';

import { useGameActions, useGameState } from '../game/gameContexts';
import type { Screen } from '../game/gameStore';
import { ROUTE_FOR_SCREEN } from '../game/GameNavigator';
import Button from './Button';
import { RETRY_LABEL } from './BootOverlay';
import RoomFrame from './RoomFrame';

// จอในห้องที่ไม่มีข้อมูลของช่วงนั้น (review.md #140) — ห้ามปล่อยจอว่างไม่มีปุ่ม
//   สถานะยังเป็นจอนี้ = ข้อมูลหาย: ขอสถานะห้องจาก server เอง · มีปุ่ม "ลองใหม่" และลูกศร "ออกจากห้อง" (RoomFrame)
//   สถานะไปจออื่นแล้ว = อยู่ระหว่างเปลี่ยนจอ (ไม่วาดอะไร กันข้อความกะพริบ) · ค้างเกิน LEAVING_GRACE_MS = พาไปจอที่ตรงกับสถานะเอง
export const LEAVING_GRACE_MS = 800;

export default function RoomResync({ screen }: { screen: Screen }) {
  const current = useGameState().screen;
  const { resync } = useGameActions();
  const router = useRouter();
  const leaving = current !== screen;
  const [stuck, setStuck] = useState(false);

  useEffect(() => {
    if (!leaving) resync();
  }, [leaving, resync]);

  useEffect(() => {
    if (!leaving) return undefined;
    const t = setTimeout(() => {
      setStuck(true);
      router.replace(ROUTE_FOR_SCREEN[current]);
    }, LEAVING_GRACE_MS);
    return () => clearTimeout(t);
  }, [leaving, current, router]);

  if (leaving && !stuck) return null;
  return <RoomFrame title="กำลังเชื่อมต่อเซิร์ฟเวอร์…" foot={<Button testID="room-retry" label={RETRY_LABEL} onPress={() => resync(true)} />} />;
}

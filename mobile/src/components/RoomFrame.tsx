import type { ReactNode } from 'react';
import { StyleSheet } from 'react-native';

import { TimerBar, TimerBox } from './CountdownTimer';
import LeaveRoomButton from './LeaveRoomButton';
import ScreenFrame from './ScreenFrame';
import TopBar from './TopBar';

// กรอบจอเล่นเกมในห้องของชุดจอ POC (T-2804 · UX-33): แถบบน = ลูกศรออกจากห้อง (ถามยืนยันเสมอ · B-816) + ชื่อจอ/บรรทัดรอง + ตัวจับเวลา (กล่องตัวเลขอยู่ขวาแถบบน · แถบเต็มความกว้างใต้แถบบน ตามร่าง UX-31) · เนื้อหาเลื่อนได้ · แถบล่างติดล่าง
// ใช้กับ แกะดำ (ใบ้คำ โหวต ผลรอบ) และทายคำถาม (คำถาม เฉลย จบเกม) — จอ "ฉันคือใคร" ยังใช้ GameScreen เดิม
export default function RoomFrame({
  title,
  subtitle,
  titleTestID,
  subtitleTestID,
  timer,
  foot,
  children,
  gap,
}: {
  title: string;
  subtitle?: string;
  titleTestID?: string;
  subtitleTestID?: string;
  /** ตัวจับเวลา — deadline (ms epoch) มาจาก store · ไม่ส่ง = ไม่มีตัวจับเวลา */
  timer?: { deadline: number; totalMs: number; size?: number };
  foot?: ReactNode;
  children?: ReactNode;
  gap?: number;
}) {
  return (
    <ScreenFrame
      gap={gap}
      top={
        <>
          <TopBar
            title={title}
            subtitle={subtitle}
            titleTestID={titleTestID}
            subtitleTestID={subtitleTestID}
            back={<LeaveRoomButton />}
            right={timer ? <TimerBox deadline={timer.deadline} totalMs={timer.totalMs} size={timer.size} /> : undefined}
          />
          {timer ? <TimerBar deadline={timer.deadline} totalMs={timer.totalMs} style={styles.bar} /> : null}
        </>
      }
      foot={foot}
    >
      {children}
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  bar: { marginHorizontal: 16, marginBottom: 12 },
});

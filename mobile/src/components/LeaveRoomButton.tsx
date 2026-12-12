import { useEffect, useState } from 'react';
import { BackHandler } from 'react-native';

import { useGameActions } from '../game/gameContexts';
import ConfirmDialog from './ConfirmDialog';
import { BackButton } from './TopBar';

// ลูกศรออกจากห้องบนทุกจอระหว่างเล่น (B-816 · UX-33: แผ่นเอียงกรอบ edge เหมือนแถบบนของจอเกม) — ถามยืนยันเสมอ เพราะรอบที่เล่นอยู่จะเดินต่อโดยไม่มีผู้ใช้
// ปุ่มย้อนกลับของ Android = ขอออกจากห้อง (ถามยืนยัน) ไม่ใช่ออกจากแอปเงียบ ๆ · ออกจริงผ่าน leaveRoom() ของ store (ส่ง leaveRoom + ล้างห้อง)
export default function LeaveRoomButton() {
  const { leaveRoom } = useGameActions();
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setConfirming(true);
      return true;
    });
    return () => sub.remove();
  }, []);

  return (
    <>
      <BackButton testID="leave-room" label="ออกจากห้อง" onPress={() => setConfirming(true)} />
      <ConfirmDialog
        testID="leave-dialog"
        visible={confirming}
        destructive
        title="ออกจากห้องนี้?"
        message="คุณจะออกจากห้องและกลับไปหน้าแรก ถ้ากำลังเล่นอยู่รอบนี้จะดำเนินต่อไปโดยไม่มีคุณ"
        confirmLabel="ออกจากห้อง"
        onCancel={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false);
          leaveRoom();
        }}
      />
    </>
  );
}


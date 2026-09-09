import { useEffect, useState } from 'react';
import { Progress } from 'antd';
import { SUCCESS, HIGHLIGHT, DANGER, INK_MUTED, BORDER } from '../theme';

// นาฬิกานับถอยหลังแบบวงแหวน สีจะไล่จากเขียว -> ทอง -> ชมพู ตามเวลาที่เหลือ (ยิ่งใกล้หมดเวลายิ่งเข้ม)
export default function CountdownRing({ deadline, totalMs, size = 72, label = null }) {
  // lazy initializer: Date.now() ต้องไม่ถูกเรียกระหว่าง render (ไม่งั้นค่าเริ่มต้นต่างกันทุกครั้งที่ React ลอง render ซ้ำ)
  const [remainingMs, setRemainingMs] = useState(() => Math.max(0, deadline - Date.now()));

  useEffect(() => {
    setRemainingMs(Math.max(0, deadline - Date.now()));
    const interval = setInterval(() => {
      setRemainingMs(Math.max(0, deadline - Date.now()));
    }, 200);
    return () => clearInterval(interval);
  }, [deadline]);

  const percent = totalMs > 0 ? Math.max(0, Math.min(100, (remainingMs / totalMs) * 100)) : 0;
  const seconds = Math.ceil(remainingMs / 1000);
  const color = percent > 50 ? SUCCESS : percent > 20 ? HIGHLIGHT : DANGER;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
      <Progress
        type="circle"
        percent={percent}
        size={size}
        strokeColor={color}
        trailColor={BORDER}
        format={() => <span style={{ color, fontWeight: 700 }}>{seconds}</span>}
      />
      {label && <span style={{ fontSize: 12, color: INK_MUTED }}>{label}</span>}
    </div>
  );
}

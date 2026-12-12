// อ่านการตั้งค่า "ลดการเคลื่อนไหว" ของเครื่อง (MA-17: effect ทุกตัวต้องเคารพ) — true = ห้ามวนอนิเมชันต่อเนื่อง ให้แสดงภาพนิ่งที่ยังสื่อความหมายครบ
// อ่านไม่ได้ = false (แสดงอนิเมชันตามปกติ) · เปลี่ยนค่าขณะเปิดแอปแล้วตามทันที
import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

export function useReduceMotion(): boolean {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((v) => alive && setReduce(Boolean(v)))
      .catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', (v) => setReduce(Boolean(v)));
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);
  return reduce;
}

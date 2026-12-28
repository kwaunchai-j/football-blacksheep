import { useWindowDimensions } from 'react-native';

// react-native-web ไม่มี adjustsFontSizeToFit — จอแคบกว่าที่ออกแบบไว้ (แนวนอน) ย่อชื่อตามความกว้าง ไม่ให้ตัดกลางคำ
export const DESIGN_WIDTH = 640;

export function useCardNameSize(size: number): number {
  const { width } = useWindowDimensions();
  return Math.round(size * Math.min(1, width / DESIGN_WIDTH));
}

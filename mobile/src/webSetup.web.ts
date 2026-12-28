import { loadAsync } from 'expo-font';
import { BackHandler } from 'react-native';

// เว็บไม่มี config plugin — โหลดฟอนต์ตอนเปิดหน้า · ชื่อ family = ชื่อไฟล์ (src/theme.ts `fonts`) · โหลดไม่ได้ = ใช้ฟอนต์ของเครื่อง ไม่ค้างจอ
// BackHandler: เบราว์เซอร์ไม่มีปุ่มย้อนกลับของเครื่อง และ react-native-web พิมพ์ console.error ทุกครั้งที่จอลงทะเบียน → ทำให้เงียบ
export function setupWeb(): void {
  BackHandler.addEventListener = () => ({ remove: () => undefined });
  void loadAsync({
    'ChakraPetch-SemiBold': require('../assets/fonts/ChakraPetch-SemiBold.ttf'),
    'ChakraPetch-Bold': require('../assets/fonts/ChakraPetch-Bold.ttf'),
    'BaiJamjuree-Regular': require('../assets/fonts/BaiJamjuree-Regular.ttf'),
    'BaiJamjuree-Medium': require('../assets/fonts/BaiJamjuree-Medium.ttf'),
    'BaiJamjuree-SemiBold': require('../assets/fonts/BaiJamjuree-SemiBold.ttf'),
  }).catch(() => undefined);
}

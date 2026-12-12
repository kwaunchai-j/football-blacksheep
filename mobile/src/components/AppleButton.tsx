import { AppleAuthenticationButton, AppleAuthenticationButtonStyle, AppleAuthenticationButtonType } from 'expo-apple-authentication';
import { StyleSheet } from 'react-native';

import { SHAPE } from '../theme';
import { useTheme } from '../useTheme';

// ปุ่ม Sign in with Apple แบบทางการของระบบ (HIG บังคับให้ใช้ปุ่มของ Apple หรือที่ตรงตามแนวทาง) — แสดงเฉพาะ iOS (MA-8)
// ตัวปุ่มเป็น native view: ปิดการกดซ้ำระหว่างเข้าสู่ระบบด้วยการไม่ส่ง onPress (ผู้เรียกควบคุม)
// สีปุ่มตามธีมเพื่อให้เห็นขอบเขตปุ่ม: พื้นมืด = ปุ่มขาว · พื้นสว่าง = ปุ่มดำ (ทั้งคู่เป็นแบบที่ Apple อนุญาต) · ทรงตรงมุม 4 เหมือนปุ่ม Login (UX-30)
export default function AppleButton({ onPress, disabled }: { onPress: () => void; disabled?: boolean }) {
  const { name } = useTheme();
  return (
    <AppleAuthenticationButton
      buttonType={AppleAuthenticationButtonType.SIGN_IN}
      buttonStyle={name === 'dark' ? AppleAuthenticationButtonStyle.WHITE : AppleAuthenticationButtonStyle.BLACK}
      cornerRadius={SHAPE.radius}
      style={[styles.button, disabled && styles.disabled]}
      onPress={disabled ? () => undefined : onPress}
    />
  );
}

const styles = StyleSheet.create({
  button: { height: 56, width: '100%' },
  disabled: { opacity: 0.5 },
});

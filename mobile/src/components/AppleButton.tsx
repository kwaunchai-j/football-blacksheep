import { AppleAuthenticationButton, AppleAuthenticationButtonStyle, AppleAuthenticationButtonType } from 'expo-apple-authentication';
import { StyleSheet } from 'react-native';

// ปุ่ม Sign in with Apple แบบทางการของระบบ (HIG บังคับให้ใช้ปุ่มของ Apple หรือที่ตรงตามแนวทาง) — แสดงเฉพาะ iOS (MA-8)
// ตัวปุ่มเป็น native view: ปิดการกดซ้ำระหว่างเข้าสู่ระบบด้วยการไม่ส่ง onPress (ผู้เรียกควบคุม)
export default function AppleButton({ onPress, disabled }: { onPress: () => void; disabled?: boolean }) {
  return (
    <AppleAuthenticationButton
      buttonType={AppleAuthenticationButtonType.SIGN_IN}
      buttonStyle={AppleAuthenticationButtonStyle.WHITE}
      cornerRadius={14}
      style={[styles.button, disabled && styles.disabled]}
      onPress={disabled ? () => undefined : onPress}
    />
  );
}

const styles = StyleSheet.create({
  button: { height: 48, width: '100%' },
  disabled: { opacity: 0.5 },
});

import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { COLUMN_WIDTH } from './WebFrame.web';

// จอ Heads Up ได้กรอบกว้างไว้เล่นแนวนอน (WebFrame) — จอตั้งค่า/สรุปออกแบบเป็นแนวตั้ง จึงคงความกว้างมือถือไว้กลางกรอบ
export default function PhoneColumn({ children }: { children: ReactNode }) {
  return (
    <View testID="phone-column" style={styles.column}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  column: { flex: 1, width: '100%', maxWidth: COLUMN_WIDTH, alignSelf: 'center' },
});

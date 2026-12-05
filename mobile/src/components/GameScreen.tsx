import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import LeaveRoomButton from './LeaveRoomButton';
import Screen from './Screen';

// กรอบจอเล่นเกมทุกจอ (B-816): ลูกศรออกจากห้องมุมบนซ้าย + ส่วนขวาของแถบบน (เช่น วงนับถอยหลัง) แล้วจึงเป็นเนื้อหา
export default function GameScreen({ right, children }: { right?: ReactNode; children: ReactNode }) {
  return (
    <Screen>
      <View style={styles.topBar}>
        <LeaveRoomButton />
        {right ?? null}
      </View>
      {children}
    </Screen>
  );
}

const styles = StyleSheet.create({
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
});

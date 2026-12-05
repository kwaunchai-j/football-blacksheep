import { StyleSheet, Text } from 'react-native';

import { INK_MUTED } from '../theme';

export default function SectionTitle({ children }: { children: string }) {
  return (
    <Text accessibilityRole="header" style={styles.title}>
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({
  title: { color: INK_MUTED, fontSize: 13, fontWeight: '600', letterSpacing: 0.3 },
});

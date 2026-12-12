import { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SHAPE, type Theme } from '../theme';
import { useTheme, useThemedStyles } from '../useTheme';
import Button from './Button';

// เลือกตัวตนที่คิดว่าเป็นของตัวเอง (B-813 โหมดทาย: ค้นหา/เลือกตัวตน · ยกเลิก/ยืนยัน · ยืนยันปิดเมื่อยังไม่เลือก)
// แทน antd Select แบบค้นหาของเว็บ — Modal เต็มจอ + ช่องค้นหา + รายการ · id ที่ส่งกลับเป็นค่าตามที่ server ส่งมา (ไม่แปลง)
export type Entity = { id: string | number; nameTh: string; category?: string };

export default function GuessPicker({
  visible,
  entities,
  onCancel,
  onConfirm,
}: {
  visible: boolean;
  entities: Entity[];
  onCancel: () => void;
  onConfirm: (id: Entity['id']) => void;
}) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<Entity['id'] | null>(null);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? entities.filter((e) => e.nameTh.toLowerCase().includes(q)) : entities;
  }, [entities, query]);

  const reset = () => {
    setQuery('');
    setPicked(null);
  };
  const cancel = () => {
    reset();
    onCancel();
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={cancel} statusBarTranslucent>
      <View style={[styles.root, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16 }]}>
        <Text accessibilityRole="header" style={styles.title}>
          คุณคือใคร?
        </Text>
        <TextInput
          testID="guess-search"
          accessibilityLabel="ค้นหาตัวตนที่คิดว่าใช่"
          placeholder="ค้นหา/เลือกตัวตนที่คิดว่าใช่"
          placeholderTextColor={colors.muted}
          value={query}
          onChangeText={setQuery}
          style={styles.input}
        />
        <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8 }}>
          {shown.length === 0 ? <Text style={styles.empty}>ไม่พบตัวตนที่ค้นหา</Text> : null}
          {shown.map((e) => {
            const selected = picked === e.id;
            return (
              <Pressable
                key={String(e.id)}
                testID={`guess-option-${e.id}`}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => setPicked(e.id)}
                style={[styles.option, selected && { borderColor: colors.primary, backgroundColor: colors.pitch }]}
              >
                <Text style={styles.optionText}>{e.nameTh}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
        <View style={styles.actions}>
          <Button testID="guess-cancel" label="ยกเลิก" variant="secondary" style={{ flex: 1 }} onPress={cancel} />
          <Button
            testID="guess-confirm"
            label="ยืนยันคำตอบ"
            disabled={picked === null}
            style={{ flex: 2 }}
            onPress={() => {
              if (picked === null) return;
              const id = picked;
              reset();
              onConfirm(id);
            }}
          />
        </View>
      </View>
    </Modal>
  );
}

const makeStyles = ({ colors: c }: Theme) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: c.bg, paddingHorizontal: 20, gap: 12 },
    title: { color: c.primary, fontSize: 18, fontWeight: '600' },
    input: { minHeight: 48, borderRadius: SHAPE.radius, borderWidth: 1.5, borderColor: c.edge, backgroundColor: c.bg, color: c.ink, paddingHorizontal: 14, fontSize: 16 },
    empty: { color: c.muted, fontSize: 14, textAlign: 'center', paddingVertical: 12 },
    option: { minHeight: 52, justifyContent: 'center', paddingHorizontal: 16, borderRadius: SHAPE.radius, backgroundColor: c.surface, borderWidth: 2, borderColor: c.line },
    optionText: { color: c.ink, fontSize: 16 },
    actions: { flexDirection: 'row', gap: 10 },
  });

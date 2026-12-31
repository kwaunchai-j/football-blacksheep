import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import type { PublicUser } from '../api/auth';
import { ApiError, type ApiClient } from '../api/client';
import { setPublicName } from '../api/profile';
import { publicNameProblem } from '../auth/publicName';
import AlertLine from './AlertLine';
import Button from './Button';
import NameField from './NameField';

// แก้ชื่อในหน้าโปรไฟล์ (ปุ่มดินสอข้างชื่อ) — เริ่มจากชื่อปัจจุบัน · บันทึกได้เมื่อชื่อต่างจากเดิม · ชื่อซ้ำ/คำหยาบ server ตัดสินและแสดงข้อความของ server
export default function RenameForm({ api, current, onSaved, onCancel }: { api: ApiClient; current: string; onSaved: (user: PublicUser) => void; onCancel: () => void }) {
  const [value, setValue] = useState(current);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const name = value.trim();
  const unchanged = name === '' || name === current;

  async function save() {
    if (busy || unchanged) return;
    const problem = publicNameProblem(name);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { user } = await setPublicName(api, name);
      onSaved(user);
    } catch (err) {
      if (!mounted.current) return;
      setError(err instanceof ApiError ? err.message : 'เปลี่ยนชื่อไม่สำเร็จ กรุณาลองใหม่');
      setBusy(false);
    }
  }

  return (
    <View testID="rename-form" style={styles.form}>
      <NameField
        testID="rename"
        value={value}
        onChange={(next) => {
          setValue(next);
          setError(null);
        }}
        onSubmit={() => void save()}
        busy={busy}
        autoFocus
      />
      {error ? <AlertLine testID="rename-error">{error}</AlertLine> : null}
      <View style={styles.actions}>
        <Button testID="rename-cancel" compact variant="secondary" label="ยกเลิก" disabled={busy} onPress={onCancel} style={styles.action} />
        <Button testID="rename-save" compact label="บันทึกชื่อ" busy={busy} busyLabel="กำลังบันทึก…" disabled={unchanged} onPress={() => void save()} style={styles.action} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: 12 },
  actions: { flexDirection: 'row', gap: 8 },
  action: { flex: 1 },
});

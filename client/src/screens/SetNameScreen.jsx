import { useState } from 'react';
import { Card, Input, Button, Typography, Space, Alert } from 'antd';
import { useGameActions, useGameState } from '../gameContexts';
import { updatePublicName } from '../profile';
import { PUBLIC_NAME_MAX, publicNameLength, publicNameProblem } from '../publicName';
import { INK, INK_MUTED, INK_SUBTLE, HIGHLIGHT } from '../theme';

const { Title, Text, Paragraph } = Typography;

// หน้าบังคับตั้งชื่อสาธารณะ — สมาชิกที่ยังไม่เคยตั้งชื่อเอง (publicNameSet=false) เห็นหน้านี้แทนทุกอย่าง และ "ข้ามไม่ได้"
// (design.md PN-7 · requirement.md F-1 เคาะ 2026-09-12) — ชื่อ 'ผู้เล่น<id>' ที่ระบบตั้งให้เป็นค่าชั่วคราว ไม่ใช่ชื่อที่ใช้งาน
// ครั้งแรกนี้ไม่ต้องใช้การ์ดเปลี่ยนชื่อ (PN-9) · ครั้งถัดไปต้องซื้อการ์ด
// นับความยาวด้วยวิธีเดียวกับ server (code point · PN-11) ส่วนคำหยาบและชื่อซ้ำ server เป็นคนตัดสิน
export default function SetNameScreen() {
  const { user } = useGameState();
  const { setProfile, logout } = useGameActions();
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [serverError, setServerError] = useState('');

  const problem = name ? publicNameProblem(name) : null;
  const length = publicNameLength(name);

  const submit = async () => {
    if (!name || problem || saving) return;
    setSaving(true);
    setServerError('');
    try {
      const { user: updated } = await updatePublicName(name);
      setProfile(updated); // publicNameSet กลายเป็น true → App ปล่อยเข้าเกม
    } catch (err) {
      setServerError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="panel tone-accent">
      <Space direction="vertical" size={14} style={{ width: '100%' }}>
        <div>
          <Title level={3} style={{ color: INK, marginBottom: 4 }}>
            ตั้งชื่อที่คนอื่นจะเห็น
          </Title>
          <Paragraph style={{ color: INK_MUTED, margin: 0 }}>
            ชื่อนี้จะแสดงในห้องและบนตารางคะแนนแทนชื่อจริงของคุณ ตั้งครั้งแรกฟรี — เปลี่ยนทีหลังต้องใช้การ์ดเปลี่ยนชื่อ
          </Paragraph>
        </div>

        <Input
          size="large"
          autoFocus
          placeholder="ไทย อังกฤษ ตัวเลข หรือ _ (3–20 ตัว)"
          value={name}
          maxLength={PUBLIC_NAME_MAX * 2 /* กันพิมพ์ยาวมาก แต่ให้ตัวนับด้านล่างเป็นคนบอกขีดจริง */}
          onChange={(e) => setName(e.target.value.replace(/\s+/g, ''))}
          onPressEnter={submit}
          status={problem || serverError ? 'error' : ''}
        />
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
          <Text style={{ color: problem ? '#d4685c' : INK_SUBTLE }}>{problem || 'ห้ามซ้ำกับคนอื่น และห้ามมีคำไม่เหมาะสม'}</Text>
          <Text style={{ color: length > PUBLIC_NAME_MAX ? '#d4685c' : INK_SUBTLE }}>
            {length}/{PUBLIC_NAME_MAX}
          </Text>
        </div>

        {serverError && <Alert type="error" showIcon message={serverError} />}

        <Button type="primary" size="large" block loading={saving} disabled={!name || Boolean(problem)} onClick={submit}>
          ใช้ชื่อนี้
        </Button>

        <div style={{ textAlign: 'center' }}>
          <Text style={{ color: INK_SUBTLE, fontSize: 12 }}>
            ล็อกอินเป็น <span style={{ color: HIGHLIGHT }}>{user?.email}</span> ·{' '}
            <Button type="link" size="small" onClick={logout} style={{ padding: 0, fontSize: 12 }}>
              ออกจากระบบ
            </Button>
          </Text>
        </div>
      </Space>
    </Card>
  );
}

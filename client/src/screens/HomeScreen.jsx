import { useState } from 'react';
import { Card, Input, Button, Typography, Space, Segmented } from 'antd';
import { PlusCircleOutlined, LoginOutlined } from '@ant-design/icons';
import { useGameActions } from '../GameContext';
import { NEON_GOLD } from '../theme';

const { Title, Paragraph } = Typography;

export default function HomeScreen() {
  const { createRoom, joinRoom } = useGameActions();
  const [mode, setMode] = useState('create');
  const [createNickname, setCreateNickname] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [joinNickname, setJoinNickname] = useState('');

  const handleCreate = () => {
    const nickname = createNickname.trim();
    if (!nickname) return;
    createRoom(nickname);
  };

  const handleJoin = () => {
    const code = joinCode.trim().toUpperCase();
    const nickname = joinNickname.trim();
    if (!code || !nickname) return;
    joinRoom(code, nickname);
  };

  return (
    <Space direction="vertical" size={18} style={{ width: '100%' }}>
      <div style={{ textAlign: 'center', padding: '8px 0 4px' }}>
        <Title level={2} style={{ color: '#fff', marginBottom: 4, textShadow: `0 0 22px rgba(57,255,136,0.4)` }}>
          🐑 ใครคือแกะดำ?
        </Title>
        <Paragraph style={{ color: 'rgba(255,255,255,0.65)', margin: 0 }}>
          เกมปาร์ตี้ทายใจ 3-12 คน ใบ้กันสั้นๆ แล้วจับให้ได้ว่าใครไม่เหมือนคนอื่น
        </Paragraph>
      </div>

      <Card className="glow-card accent-green">
        <Segmented
          block
          size="large"
          value={mode}
          onChange={setMode}
          options={[
            { label: 'สร้างห้อง', value: 'create', icon: <PlusCircleOutlined /> },
            { label: 'เข้าร่วมห้อง', value: 'join', icon: <LoginOutlined /> },
          ]}
          style={{ marginBottom: 20 }}
        />

        {mode === 'create' ? (
          <Space direction="vertical" style={{ width: '100%' }} size={12}>
            <Input
              size="large"
              placeholder="ชื่อเล่นของคุณ"
              maxLength={20}
              value={createNickname}
              onChange={(e) => setCreateNickname(e.target.value)}
              onPressEnter={handleCreate}
            />
            <Button type="primary" size="large" block onClick={handleCreate} style={{ color: '#04140a' }}>
              สร้างห้องใหม่
            </Button>
          </Space>
        ) : (
          <Space direction="vertical" style={{ width: '100%' }} size={12}>
            <Input
              size="large"
              placeholder="รหัสห้อง 5 ตัวอักษร"
              maxLength={5}
              style={{ textTransform: 'uppercase', letterSpacing: 3, fontWeight: 700 }}
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value)}
            />
            <Input
              size="large"
              placeholder="ชื่อเล่นของคุณ"
              maxLength={20}
              value={joinNickname}
              onChange={(e) => setJoinNickname(e.target.value)}
              onPressEnter={handleJoin}
            />
            <Button
              size="large"
              block
              onClick={handleJoin}
              style={{ borderColor: NEON_GOLD, color: NEON_GOLD }}
            >
              เข้าร่วมห้อง
            </Button>
          </Space>
        )}
      </Card>
    </Space>
  );
}

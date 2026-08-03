import { useState } from 'react';
import { Card, Input, Button, Typography, Space, Segmented } from 'antd';
import { PlusCircleOutlined, LoginOutlined } from '@ant-design/icons';
import { useGameActions } from '../GameContext';
import { NEON_GOLD, NEON_GREEN, NEON_BLUE, NEON_PINK } from '../theme';

const { Title, Paragraph, Text } = Typography;

const GAME_MODES = [
  { value: 'blacksheep', emoji: '🐑', label: 'แกะดำฟุตบอล', desc: 'ใบ้คำ แล้วจับให้ได้ว่าใครไม่เหมือนคนอื่น', color: NEON_GREEN },
  { value: 'quiz', emoji: '⚽', label: 'ทายคำถามฟุตบอล', desc: 'ตอบคำถามฟุตบอลแข่งกับเพื่อน ใครตอบถูกเร็วได้แต้มเยอะกว่า', color: NEON_BLUE },
  { value: 'whoami', emoji: '🕵️', label: 'ใครคือใคร', desc: 'ทุกคนเห็นตัวตนคุณ ยกเว้นตัวคุณเอง ถามคำถาม yes/no ไขให้ได้ว่าคุณคือใคร', color: NEON_PINK },
];

export default function HomeScreen() {
  const { createRoom, joinRoom } = useGameActions();
  const [tab, setTab] = useState('create');
  const [gameMode, setGameMode] = useState('blacksheep');
  const [clueRounds, setClueRounds] = useState(3);
  const [createNickname, setCreateNickname] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [joinNickname, setJoinNickname] = useState('');

  const handleCreate = () => {
    const nickname = createNickname.trim();
    if (!nickname) return;
    createRoom(nickname, gameMode, gameMode === 'blacksheep' ? clueRounds : undefined);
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
          value={tab}
          onChange={setTab}
          options={[
            { label: 'สร้างห้อง', value: 'create', icon: <PlusCircleOutlined /> },
            { label: 'เข้าร่วมห้อง', value: 'join', icon: <LoginOutlined /> },
          ]}
          style={{ marginBottom: 20 }}
        />

        {tab === 'create' ? (
          <Space direction="vertical" style={{ width: '100%' }} size={12}>
            <Text style={{ color: 'rgba(255,255,255,0.7)' }}>เลือกโหมดเกม</Text>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10 }}>
              {GAME_MODES.map((m) => {
                const selected = gameMode === m.value;
                return (
                  <div
                    key={m.value}
                    className="selectable-card"
                    onClick={() => setGameMode(m.value)}
                    style={{
                      cursor: 'pointer',
                      borderRadius: 14,
                      padding: '14px 10px',
                      textAlign: 'center',
                      border: `2px solid ${selected ? m.color : 'rgba(255,255,255,0.12)'}`,
                      background: selected ? `${m.color}22` : 'rgba(255,255,255,0.03)',
                      boxShadow: selected ? `0 0 20px -4px ${m.color}` : 'none',
                    }}
                  >
                    <div style={{ fontSize: 28 }}>{m.emoji}</div>
                    <div style={{ fontWeight: 700, color: '#fff', marginTop: 4 }}>{m.label}</div>
                    <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.6)', marginTop: 4 }}>{m.desc}</div>
                  </div>
                );
              })}
            </div>

            {gameMode === 'blacksheep' && (
              <>
                <Text style={{ color: 'rgba(255,255,255,0.7)' }}>จำนวนรอบใบ้ (ก่อนเปิดโหวต)</Text>
                <Segmented
                  block
                  value={clueRounds}
                  onChange={setClueRounds}
                  options={[
                    { label: '3 รอบ', value: 3 },
                    { label: '5 รอบ', value: 5 },
                    { label: '7 รอบ', value: 7 },
                  ]}
                />
              </>
            )}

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

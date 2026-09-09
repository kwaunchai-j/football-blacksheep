import { Card, Typography, List, Avatar, Tag, Button, Space } from 'antd';
import { UserOutlined, CrownOutlined } from '@ant-design/icons';
import { useGameState, useGameActions } from '../GameContext';
import { HIGHLIGHT, SURFACE_ALT, INK, colorForName, ON_SOLID, INK_SUBTLE } from '../theme';

const { Title, Text, Paragraph } = Typography;
const MIN_PLAYERS = 3;

const MODE_LABEL = {
  blacksheep: { emoji: '🐑', text: 'แกะดำฟุตบอล' },
  quiz: { emoji: '⚽', text: 'ทายคำถามฟุตบอล' },
  whoami: { emoji: '🕵️', text: 'ใครคือใคร' },
};

export default function LobbyScreen() {
  const { code, players, isHost, mode, clueRoundsSetting } = useGameState();
  const { startRound } = useGameActions();

  const canStart = players.length >= MIN_PLAYERS;
  const modeInfo = MODE_LABEL[mode] || MODE_LABEL.blacksheep;

  return (
    <Card className="panel tone-accent">
      <Title level={3} style={{ color: INK }}>
        ห้อง: <Text code copyable style={{ fontSize: '1.1em', letterSpacing: 3, color: HIGHLIGHT }}>{code}</Text>
      </Title>
      <Space style={{ marginBottom: 8 }}>
        <Tag>{modeInfo.emoji} โหมด: {modeInfo.text}</Tag>
        {mode === 'blacksheep' && <Tag>รอบใบ้: {clueRoundsSetting}</Tag>}
      </Space>
      <Paragraph type="secondary">ชวนเพื่อนใส่รหัสนี้เพื่อเข้าร่วม (ต้องมีอย่างน้อย {MIN_PLAYERS} คน)</Paragraph>

      <List
        dataSource={players}
        renderItem={(p) => (
          <List.Item style={{ borderColor: SURFACE_ALT }}>
            <Space>
              <Avatar
                style={{
                  backgroundColor: p.connected === false ? INK_SUBTLE : colorForName(p.nickname),
                  color: ON_SOLID,
                  fontWeight: 700,
                }}
                icon={p.connected === false ? <UserOutlined /> : undefined}
              >
                {p.connected === false ? undefined : p.nickname.slice(0, 1).toUpperCase()}
              </Avatar>
              <Text type={p.connected === false ? 'secondary' : undefined}>{p.nickname}</Text>
              {p.connected === false && <Tag color="default">หลุดการเชื่อมต่อ</Tag>}
            </Space>
            {p.isHost && (
              <Tag icon={<CrownOutlined />} color="gold">
                หัวห้อง
              </Tag>
            )}
          </List.Item>
        )}
        style={{ marginBottom: 16 }}
      />

      {isHost ? (
        <>
          <Button type="primary" size="large" block disabled={!canStart} onClick={startRound}>
            เริ่มเกม
          </Button>
          {!canStart && (
            <Paragraph type="secondary" style={{ marginTop: 8, textAlign: 'center' }}>
              ต้องมีผู้เล่นอย่างน้อย {MIN_PLAYERS} คนถึงจะเริ่มได้
            </Paragraph>
          )}
        </>
      ) : (
        <Paragraph type="secondary" style={{ textAlign: 'center' }}>
          รอหัวห้องเริ่มเกม...
        </Paragraph>
      )}
    </Card>
  );
}

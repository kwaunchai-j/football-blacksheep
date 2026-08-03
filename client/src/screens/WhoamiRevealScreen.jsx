import { Card, Typography, List, Avatar, Button, Space, Modal } from 'antd';
import { TrophyOutlined, CheckCircleFilled, CloseCircleFilled, ExclamationCircleFilled } from '@ant-design/icons';
import { useGameState, useGameActions } from '../GameContext';
import { colorForName, NEON_GOLD, NEON_GREEN, NEON_PINK } from '../theme';
import CountdownRing from '../components/CountdownRing';

const { Title, Text, Paragraph } = Typography;
const MEDALS = ['🥇', '🥈', '🥉'];

export default function WhoamiRevealScreen() {
  const { whoamiReveal, isHost } = useGameState();
  const { markReady, playAgain } = useGameActions();

  if (!whoamiReveal) return null;

  const allReady = whoamiReveal.readyCount >= whoamiReveal.totalPlayers;

  const confirmPlayAgain = () => {
    Modal.confirm({
      title: 'จบเกมกลับห้องรอ?',
      icon: <ExclamationCircleFilled style={{ color: NEON_PINK }} />,
      content: 'ทุกคนในห้องจะถูกพากลับไปหน้ารอ (lobby) แทนที่จะเล่นรอบต่อไปทันที',
      okText: 'จบเกม',
      okButtonProps: { danger: true },
      cancelText: 'ยกเลิก',
      onOk: playAgain,
    });
  };

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <Card className="glow-card accent-pink">
        <div style={{ textAlign: 'center', padding: '8px 0 4px' }}>
          <div style={{ fontSize: 44, lineHeight: 1 }}>🕵️</div>
          <Title level={3} style={{ color: NEON_PINK, marginTop: 8, marginBottom: 4 }}>
            เฉลยตัวตนทุกคน!
          </Title>
        </div>
        <List
          style={{ marginTop: 8 }}
          dataSource={whoamiReveal.reveals}
          renderItem={(r) => (
            <List.Item style={{ borderColor: 'rgba(255,255,255,0.08)' }}>
              <Space>
                <Avatar style={{ backgroundColor: colorForName(r.nickname), color: '#04140a', fontWeight: 700 }}>
                  {r.nickname.slice(0, 1).toUpperCase()}
                </Avatar>
                <Text>{r.nickname}</Text>
                {r.guessedCorrectly ? (
                  <CheckCircleFilled style={{ color: NEON_GREEN }} />
                ) : (
                  <CloseCircleFilled style={{ color: NEON_PINK }} />
                )}
              </Space>
              <Text strong style={{ color: NEON_GOLD }}>{r.entity ? r.entity.nameTh : '?'}</Text>
            </List.Item>
          )}
        />
      </Card>

      <Card className="glow-card accent-gold">
        <Text strong style={{ fontSize: 16, color: '#fff' }}>
          <TrophyOutlined style={{ color: NEON_GOLD, marginRight: 6 }} />
          คะแนนสะสมในห้องนี้
        </Text>
        <List
          style={{ marginTop: 12 }}
          dataSource={whoamiReveal.scoreboard}
          renderItem={(row, i) => (
            <List.Item style={{ borderColor: 'rgba(255,255,255,0.08)' }}>
              <Space>
                <span style={{ fontSize: 18, width: 24, display: 'inline-block' }}>{MEDALS[i] || `#${i + 1}`}</span>
                <Text>{row.nickname}</Text>
              </Space>
              <Text strong style={{ color: NEON_GOLD }}>{row.points} แต้ม</Text>
            </List.Item>
          )}
        />
      </Card>

      <Card className="glow-card accent-green">
        <Space direction="vertical" style={{ width: '100%' }} align="center">
          {!allReady && (
            <CountdownRing deadline={whoamiReveal.deadline} totalMs={whoamiReveal.readyTimeoutMs} size={56} label="กดพร้อมภายใน" />
          )}
          <Button type="primary" size="large" block disabled={whoamiReveal.alreadyReady} onClick={markReady} style={{ color: '#04140a' }}>
            {whoamiReveal.alreadyReady ? 'รอผู้เล่นคนอื่น...' : 'พร้อมเล่นรอบต่อไป'}
          </Button>
          <Paragraph type="secondary" style={{ margin: 0 }}>
            พร้อมแล้ว {whoamiReveal.readyCount}/{whoamiReveal.totalPlayers} คน
          </Paragraph>
          {isHost && (
            <Button block onClick={confirmPlayAgain}>
              จบเกม กลับห้องรอ (หัวห้อง)
            </Button>
          )}
        </Space>
      </Card>
    </Space>
  );
}

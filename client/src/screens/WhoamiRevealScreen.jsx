import { Card, Typography, List, Avatar, Button, Space, Modal } from 'antd';
import { TrophyOutlined, CheckCircleFilled, CloseCircleFilled, ExclamationCircleFilled } from '@ant-design/icons';
import { useGameState, useGameActions } from '../GameContext';
import CountdownRing from '../components/CountdownRing';
import { SUCCESS, HIGHLIGHT, DANGER, SURFACE_ALT, INK, colorForName, ON_SOLID } from '../theme';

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
      icon: <ExclamationCircleFilled style={{ color: DANGER }} />,
      content: 'ทุกคนในห้องจะถูกพากลับไปหน้ารอ (lobby) แทนที่จะเล่นรอบต่อไปทันที',
      okText: 'จบเกม',
      okButtonProps: { danger: true },
      cancelText: 'ยกเลิก',
      onOk: playAgain,
    });
  };

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <Card className="panel tone-danger">
        <div style={{ textAlign: 'center', padding: '8px 0 4px' }}>
          <div style={{ fontSize: 44, lineHeight: 1 }}>🕵️</div>
          <Title level={3} style={{ color: DANGER, marginTop: 8, marginBottom: 4 }}>
            เฉลยตัวตนทุกคน!
          </Title>
        </div>
        <List
          style={{ marginTop: 8 }}
          dataSource={whoamiReveal.reveals}
          renderItem={(r) => (
            <List.Item style={{ borderColor: SURFACE_ALT }}>
              <Space>
                <Avatar style={{ backgroundColor: colorForName(r.nickname), color: ON_SOLID, fontWeight: 700 }}>
                  {r.nickname.slice(0, 1).toUpperCase()}
                </Avatar>
                <Text>{r.nickname}</Text>
                {r.guessedCorrectly ? (
                  <CheckCircleFilled style={{ color: SUCCESS }} />
                ) : (
                  <CloseCircleFilled style={{ color: DANGER }} />
                )}
              </Space>
              <Text strong style={{ color: HIGHLIGHT }}>{r.entity ? r.entity.nameTh : '?'}</Text>
            </List.Item>
          )}
        />
      </Card>

      <Card className="panel tone-highlight">
        <Text strong style={{ fontSize: 16, color: INK }}>
          <TrophyOutlined style={{ color: HIGHLIGHT, marginRight: 6 }} />
          คะแนนสะสมในห้องนี้
        </Text>
        <List
          style={{ marginTop: 12 }}
          dataSource={whoamiReveal.scoreboard}
          renderItem={(row, i) => (
            <List.Item style={{ borderColor: SURFACE_ALT }}>
              <Space>
                <span style={{ fontSize: 18, width: 24, display: 'inline-block' }}>{MEDALS[i] || `#${i + 1}`}</span>
                <Text>{row.nickname}</Text>
              </Space>
              <Text strong style={{ color: HIGHLIGHT }}>{row.points} แต้ม</Text>
            </List.Item>
          )}
        />
      </Card>

      <Card className="panel tone-accent">
        <Space direction="vertical" style={{ width: '100%' }} align="center">
          {!allReady && (
            <CountdownRing deadline={whoamiReveal.deadline} totalMs={whoamiReveal.readyTimeoutMs} size={56} label="กดพร้อมภายใน" />
          )}
          <Button type="primary" size="large" block disabled={whoamiReveal.alreadyReady} onClick={markReady}>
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

import { Card, Typography, List, Space, Button, Modal } from 'antd';
import { TrophyOutlined, ExclamationCircleFilled } from '@ant-design/icons';
import { useGameState, useGameActions } from '../GameContext';
import { NEON_GOLD, NEON_PINK } from '../theme';

const { Title, Text, Paragraph } = Typography;
const MEDALS = ['🥇', '🥈', '🥉'];

export default function QuizFinishedScreen() {
  const { quizFinal, isHost } = useGameState();
  const { playAgain } = useGameActions();

  if (!quizFinal) return null;

  const winner = quizFinal.scoreboard[0];

  const confirmBackToLobby = () => {
    Modal.confirm({
      title: 'กลับห้องรอ?',
      icon: <ExclamationCircleFilled style={{ color: NEON_PINK }} />,
      content: 'ทุกคนในห้องจะถูกพากลับไปหน้ารอ เพื่อเริ่มเกมรอบใหม่',
      okText: 'กลับห้องรอ',
      cancelText: 'ยกเลิก',
      onOk: playAgain,
    });
  };

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <Card className="glow-card accent-gold">
        <div style={{ textAlign: 'center', padding: '8px 0 4px' }}>
          <div style={{ fontSize: 52, lineHeight: 1 }}>🏆</div>
          <Title level={3} style={{ color: NEON_GOLD, marginTop: 8, marginBottom: 4 }}>
            จบเกมทายคำถาม!
          </Title>
          {winner && (
            <Paragraph style={{ color: '#fff', margin: 0 }}>
              ผู้ชนะคือ <Text strong style={{ color: NEON_GOLD }}>{winner.nickname}</Text> ด้วย {winner.points} แต้ม
            </Paragraph>
          )}
        </div>
      </Card>

      <Card className="glow-card accent-green">
        <Text strong style={{ fontSize: 16, color: '#fff' }}>
          <TrophyOutlined style={{ color: NEON_GOLD, marginRight: 6 }} />
          ตารางคะแนนสุดท้าย
        </Text>
        <List
          style={{ marginTop: 12 }}
          dataSource={quizFinal.scoreboard}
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

      {isHost ? (
        <Button type="primary" size="large" block onClick={confirmBackToLobby} style={{ color: '#04140a' }}>
          กลับห้องรอ เล่นรอบใหม่
        </Button>
      ) : (
        <Paragraph type="secondary" style={{ textAlign: 'center' }}>
          รอหัวห้องกดกลับห้องรอ...
        </Paragraph>
      )}
    </Space>
  );
}

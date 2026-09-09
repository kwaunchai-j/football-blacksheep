import { useEffect, useRef } from 'react';
import confetti from 'canvas-confetti';
import { Card, Descriptions, List, Typography, Button, Space, Modal } from 'antd';
import { TrophyOutlined, ExclamationCircleFilled } from '@ant-design/icons';
import { useGameState, useGameActions } from '../GameContext';
import CountdownRing from '../components/CountdownRing';
import { SUCCESS, HIGHLIGHT, DANGER, SURFACE_ALT, INK } from '../theme';

const { Title, Text, Paragraph } = Typography;

const OUTCOME_META = {
  villagers_win: { emoji: '🎉', title: 'ชาวบ้านชนะ! จับแกะดำได้สำเร็จ', accentClass: 'tone-accent', color: SUCCESS },
  blacksheep_win_survived: { emoji: '🐺', title: 'แกะดำชนะ! ไม่มีใครจับได้', accentClass: 'tone-danger', color: DANGER },
};

const MEDALS = ['🥇', '🥈', '🥉'];

export default function ResultScreen() {
  const { result, isHost } = useGameState();
  const { markReady, playAgain } = useGameActions();
  const firedRef = useRef(null);

  useEffect(() => {
    if (!result || firedRef.current === result) return;
    firedRef.current = result;
    if (result.outcome === 'villagers_win') {
      confetti({
        particleCount: 120,
        spread: 80,
        origin: { y: 0.4 },
        colors: [SUCCESS, HIGHLIGHT, INK],
      });
    }
  }, [result]);

  if (!result) return null;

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

  const meta = OUTCOME_META[result.outcome] || { emoji: 'ℹ️', title: result.outcome, accentClass: 'tone-accent', color: SUCCESS };
  const pointsText = (result.pointsAwarded || []).map((p) => `${p.nickname} +${p.points} แต้ม`).join(', ');
  const allReady = result.readyCount >= result.totalPlayers;

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <Card className={`panel ${meta.accentClass}`}>
        <div style={{ textAlign: 'center', padding: '8px 0 4px' }}>
          <div style={{ fontSize: 52, lineHeight: 1 }}>{meta.emoji}</div>
          <Title level={3} style={{ color: meta.color, marginTop: 8, marginBottom: 4 }}>
            {meta.title}
          </Title>
          <Paragraph type="secondary" style={{ margin: 0 }}>
            ผู้เล่นที่ถูกโหวตออก: {result.eliminatedNickname}
          </Paragraph>
        </div>
        <Descriptions column={1} bordered size="small" style={{ marginTop: 16 }}>
          <Descriptions.Item label="แกะดำคือ">{result.blacksheepNickname}</Descriptions.Item>
          <Descriptions.Item label="คำของคนส่วนใหญ่">{result.majorityWord}</Descriptions.Item>
          <Descriptions.Item label="คำของแกะดำ">{result.blacksheepWord}</Descriptions.Item>
        </Descriptions>
        {pointsText && (
          <Paragraph type="secondary" style={{ marginTop: 12, marginBottom: 0 }}>
            ได้คะแนน: {pointsText}
          </Paragraph>
        )}
      </Card>

      <Card className="panel tone-highlight">
        <Text strong style={{ fontSize: 16, color: INK }}>
          <TrophyOutlined style={{ color: HIGHLIGHT, marginRight: 6 }} />
          คะแนนสะสมในห้องนี้
        </Text>
        <List
          style={{ marginTop: 12 }}
          dataSource={result.scoreboard || []}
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
            <CountdownRing deadline={result.deadline} totalMs={result.readyTimeoutMs} size={56} label="กดพร้อมภายใน" />
          )}
          <Button type="primary" size="large" block disabled={result.alreadyReady} onClick={markReady}>
            {result.alreadyReady ? 'รอผู้เล่นคนอื่น...' : 'พร้อมเล่นรอบต่อไป'}
          </Button>
          <Paragraph type="secondary" style={{ margin: 0 }}>
            พร้อมแล้ว {result.readyCount}/{result.totalPlayers} คน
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

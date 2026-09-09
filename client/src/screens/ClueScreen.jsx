import { useState } from 'react';
import { Card, Typography, Progress, Input, Button, Timeline, Space, Tag } from 'antd';
import { SoundOutlined, StepForwardOutlined } from '@ant-design/icons';
import { useGameState, useGameActions } from '../GameContext';
import CountdownRing from '../components/CountdownRing';
import { SUCCESS, HIGHLIGHT, INK_MUTED, BORDER } from '../theme';

const { Text, Paragraph } = Typography;

export default function ClueScreen() {
  const { clue, turnTimeoutMs } = useGameState();
  const { submitClue, skipTurn } = useGameActions();
  const [value, setValue] = useState('');

  if (!clue) return null;

  const handleSubmit = () => {
    const trimmed = value.trim();
    if (!trimmed) return;
    submitClue(trimmed);
    setValue('');
  };

  const percent = Math.round(((clue.roundNumber - 1) / clue.roundsRequired) * 100);

  return (
    <Card className={`panel ${clue.isYourTurn ? 'tone-highlight' : 'tone-accent'}`}>
      <Text type="secondary">หมวด: {clue.category}</Text>
      <div style={{ margin: '8px 0 12px' }}>
        <Text style={{ display: 'block', marginBottom: 6, color: INK_MUTED }}>คำของคุณ</Text>
        <span className="word-reveal">{clue.yourWord}</span>
      </div>
      <Paragraph type="secondary">
        พูดคำใบ้สั้นๆ ที่เกี่ยวกับคำของคุณ โดยไม่พูดคำนั้นตรงๆ (ถ้าคุณเป็นแกะดำ ให้ฟังคนอื่นแล้วเดาให้เนียนที่สุด!)
      </Paragraph>

      <Progress percent={percent} showInfo={false} strokeColor={SUCCESS} trailColor={BORDER} style={{ marginBottom: 4 }} />
      <Paragraph type="secondary" style={{ marginBottom: 16 }}>
        รอบใบ้ที่ {clue.roundNumber} / {clue.roundsRequired}
      </Paragraph>

      <Space align="center" style={{ marginBottom: 16, width: '100%', justifyContent: 'space-between' }}>
        <Tag
          icon={<SoundOutlined />}
          color={clue.isYourTurn ? 'gold' : 'default'}
          className={clue.isYourTurn ? 'pulse-ring' : undefined}
          style={{ fontSize: 14, padding: '6px 12px', borderRadius: 999 }}
        >
          {clue.isYourTurn ? 'ถึงตาคุณแล้ว! พูดคำใบ้ของคุณ' : `รอ ${clue.currentTurnNickname} พูดคำใบ้...`}
        </Tag>
        <CountdownRing deadline={clue.deadline} totalMs={turnTimeoutMs} size={56} />
      </Space>

      {clue.isYourTurn && (
        <>
          <Space.Compact style={{ width: '100%', marginBottom: 8 }}>
            <Input
              size="large"
              placeholder="พิมพ์คำใบ้..."
              maxLength={60}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              onPressEnter={handleSubmit}
              autoFocus
            />
            <Button type="primary" size="large" onClick={handleSubmit}>
              ส่งคำใบ้
            </Button>
          </Space.Compact>
          <Button block icon={<StepForwardOutlined />} onClick={skipTurn} style={{ marginBottom: 16 }}>
            ข้ามตานี้
          </Button>
        </>
      )}

      <Timeline
        style={{ maxHeight: 260, overflowY: 'auto', paddingTop: 8 }}
        items={clue.clues.map((c, i) => ({
          key: i,
          color: c.skipped ? 'gray' : HIGHLIGHT,
          children: (
            <>
              <Text strong>{c.nickname}:</Text> {c.clue}
            </>
          ),
        }))}
      />
    </Card>
  );
}

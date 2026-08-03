import { useState } from 'react';
import { Card, Typography, List, Avatar, Input, Button, Select, Timeline, Space, Tag } from 'antd';
import { QuestionCircleOutlined, BulbOutlined, SendOutlined } from '@ant-design/icons';
import { useGameState, useGameActions } from '../GameContext';
import { colorForName, NEON_GREEN, NEON_GOLD, NEON_PINK } from '../theme';
import CountdownRing from '../components/CountdownRing';

const { Title, Text, Paragraph } = Typography;

const ANSWER_OPTIONS = [
  { label: 'ใช่', value: 'yes', color: NEON_GREEN },
  { label: 'ไม่ใช่', value: 'no', color: NEON_PINK },
  { label: 'ไม่แน่ใจ', value: 'unsure', color: NEON_GOLD },
];

export default function WhoamiTurnScreen() {
  const { whoami, pid } = useGameState();
  const { askQuestion, answerQuestion, submitGuess } = useGameActions();
  const [questionText, setQuestionText] = useState('');
  const [guessMode, setGuessMode] = useState(false);
  const [guessValue, setGuessValue] = useState(null);

  if (!whoami) return null;

  const isMyAnswerToGive = whoami.pendingQuestion && whoami.pendingQuestion.targetId === pid;
  const isMyTurn = whoami.currentTurnId === pid && !whoami.pendingQuestion;
  const hasFinished = whoami.finishedPids.includes(pid);

  const handleAsk = () => {
    const trimmed = questionText.trim();
    if (!trimmed) return;
    askQuestion(whoami.nextTargetId, trimmed);
    setQuestionText('');
  };

  const handleGuessSubmit = () => {
    if (guessValue == null) return;
    submitGuess(guessValue);
    setGuessMode(false);
    setGuessValue(null);
  };

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <Card className="glow-card accent-pink">
        <Space align="center" style={{ width: '100%', justifyContent: 'space-between' }}>
          <div>
            <Title level={4} style={{ color: '#fff', margin: 0 }}>
              🕵️ ใครคือใคร
            </Title>
            <Text type="secondary">ตาที่ {whoami.turnsTaken + 1} / {whoami.maxTurns}</Text>
          </div>
          <CountdownRing deadline={whoami.deadline} totalMs={whoami.turnTimeoutMs} size={48} />
        </Space>
      </Card>

      <Card className="glow-card accent-green">
        <Text strong style={{ color: '#fff' }}>ตัวตนของเพื่อนๆ (ของคุณถูกซ่อนไว้)</Text>
        <List
          style={{ marginTop: 8 }}
          dataSource={whoami.others}
          renderItem={(o) => {
            const finished = whoami.finishedPids.includes(o.pid);
            return (
              <List.Item style={{ borderColor: 'rgba(255,255,255,0.08)' }}>
                <Space>
                  <Avatar style={{ backgroundColor: colorForName(o.nickname), color: '#04140a', fontWeight: 700 }}>
                    {o.nickname.slice(0, 1).toUpperCase()}
                  </Avatar>
                  <Text>{o.nickname}</Text>
                  {finished && <Tag color="gold">ทายถูกแล้ว</Tag>}
                </Space>
                <Text strong style={{ color: NEON_GOLD }}>{o.entity ? o.entity.nameTh : '?'}</Text>
              </List.Item>
            );
          }}
        />
      </Card>

      <Card className={`glow-card ${isMyAnswerToGive || isMyTurn ? 'accent-gold' : 'accent-blue'}`}>
        {isMyAnswerToGive ? (
          <>
            <Tag icon={<QuestionCircleOutlined />} color="gold" className="pulse-ring" style={{ fontSize: 14, padding: '6px 12px', borderRadius: 999, marginBottom: 12 }}>
              {whoami.pendingQuestion.askerNickname} ถามคุณ
            </Tag>
            <Title level={4} style={{ color: '#fff', marginTop: 0 }}>
              &ldquo;{whoami.pendingQuestion.question}&rdquo;
            </Title>
            <Paragraph type="secondary">คำถามนี้ถามเกี่ยวกับตัวตนของ {whoami.pendingQuestion.askerNickname} ที่คุณเห็นอยู่ ตอบตามจริงได้เลย</Paragraph>
            <Space style={{ width: '100%' }} size={8}>
              {ANSWER_OPTIONS.map((opt) => (
                <Button
                  key={opt.value}
                  block
                  onClick={() => answerQuestion(opt.value)}
                  style={{ borderColor: opt.color, color: opt.color }}
                >
                  {opt.label}
                </Button>
              ))}
            </Space>
          </>
        ) : hasFinished ? (
          <Paragraph type="secondary" style={{ textAlign: 'center', margin: 0 }}>
            🎉 คุณทายตัวตนตัวเองถูกแล้ว รอเพื่อนคนอื่นเล่นต่อ...
          </Paragraph>
        ) : isMyTurn ? (
          guessMode ? (
            <>
              <Text strong style={{ color: '#fff' }}>คุณคือใคร?</Text>
              <Select
                showSearch
                size="large"
                placeholder="ค้นหา/เลือกตัวตนที่คิดว่าใช่"
                style={{ width: '100%', marginTop: 8, marginBottom: 12 }}
                value={guessValue}
                onChange={setGuessValue}
                optionFilterProp="label"
                options={whoami.entityChoices.map((e) => ({ value: e.id, label: e.nameTh }))}
              />
              <Space style={{ width: '100%' }}>
                <Button block onClick={() => { setGuessMode(false); setGuessValue(null); }}>
                  ยกเลิก
                </Button>
                <Button type="primary" block disabled={guessValue == null} onClick={handleGuessSubmit} style={{ color: '#04140a' }}>
                  ยืนยันคำตอบ
                </Button>
              </Space>
            </>
          ) : (
            <>
              <Tag icon={<SendOutlined />} color="gold" className="pulse-ring" style={{ fontSize: 14, padding: '6px 12px', borderRadius: 999, marginBottom: 12 }}>
                ถึงตาคุณแล้ว!
              </Tag>
              <Text type="secondary">ถามคำถาม yes/no หนึ่งข้อกับ {whoami.nextTargetNickname} เกี่ยวกับตัวตนของคุณ</Text>
              <Space.Compact style={{ width: '100%', marginTop: 8, marginBottom: 12 }}>
                <Input
                  size="large"
                  placeholder={`ถาม ${whoami.nextTargetNickname}...`}
                  maxLength={120}
                  value={questionText}
                  onChange={(e) => setQuestionText(e.target.value)}
                  onPressEnter={handleAsk}
                  autoFocus
                />
                <Button type="primary" size="large" onClick={handleAsk} style={{ color: '#04140a' }}>
                  ถาม
                </Button>
              </Space.Compact>
              <Button block icon={<BulbOutlined />} onClick={() => setGuessMode(true)}>
                หรือทายตัวตนตัวเองเลย
              </Button>
            </>
          )
        ) : (
          <Paragraph type="secondary" style={{ textAlign: 'center', margin: 0 }}>
            รอ {whoami.currentTurnNickname} ถามหรือทาย...
          </Paragraph>
        )}
      </Card>

      {whoami.questionLog.length > 0 && (
        <Card className="glow-card accent-green">
          <Text strong style={{ color: '#fff' }}>ประวัติคำถาม</Text>
          <Timeline
            style={{ maxHeight: 220, overflowY: 'auto', marginTop: 12 }}
            items={whoami.questionLog.map((q, i) => ({
              key: i,
              color: q.answer === '(หมดเวลา)' || q.answer === '(ออกจากห้อง)' ? 'gray' : NEON_GREEN,
              children: (
                <>
                  <Text strong>{q.askerNickname}</Text> ถาม <Text strong>{q.targetNickname}</Text>: &ldquo;{q.question}&rdquo;
                  {' → '}
                  <Text style={{ color: NEON_GOLD }}>{answerLabel(q.answer)}</Text>
                </>
              ),
            }))}
          />
        </Card>
      )}
    </Space>
  );
}

function answerLabel(answer) {
  if (answer === 'yes') return 'ใช่';
  if (answer === 'no') return 'ไม่ใช่';
  if (answer === 'unsure') return 'ไม่แน่ใจ';
  return answer;
}

import { Card, Typography, Progress, Space, Tag } from 'antd';
import { useGameState, useGameActions } from '../GameContext';
import { NEON_GREEN, NEON_GOLD, NEON_PINK, NEON_BLUE } from '../theme';
import CountdownRing from '../components/CountdownRing';

const { Title, Text, Paragraph } = Typography;

const CHOICE_META = {
  a: { color: NEON_GREEN, label: 'A' },
  b: { color: NEON_GOLD, label: 'B' },
  c: { color: NEON_PINK, label: 'C' },
  d: { color: NEON_BLUE, label: 'D' },
};

export default function QuestionScreen() {
  const { quiz } = useGameState();
  const { submitAnswer } = useGameActions();

  if (!quiz) return null;

  const hasAnswered = quiz.myAnswer !== null;
  const percent = Math.round((quiz.questionIndex / quiz.totalQuestions) * 100);

  return (
    <Card className="glow-card accent-blue">
      <Space align="center" style={{ width: '100%', justifyContent: 'space-between', marginBottom: 8 }}>
        <Text type="secondary">
          ข้อ {quiz.questionIndex + 1} / {quiz.totalQuestions} {quiz.category ? `· ${quiz.category}` : ''}
        </Text>
        <CountdownRing deadline={quiz.deadline} totalMs={quiz.timeoutMs} size={48} />
      </Space>
      <Progress percent={percent} showInfo={false} strokeColor={NEON_BLUE} trailColor="rgba(255,255,255,0.08)" style={{ marginBottom: 16 }} />

      <Title level={3} style={{ color: '#fff', marginBottom: 20 }}>
        {quiz.question}
      </Title>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 16 }}>
        {['a', 'b', 'c', 'd'].map((key) => {
          const meta = CHOICE_META[key];
          const selected = quiz.myAnswer === key;
          const disabled = hasAnswered;
          return (
            <div
              key={key}
              className="selectable-card"
              onClick={() => !disabled && submitAnswer(key)}
              style={{
                cursor: disabled ? 'default' : 'pointer',
                borderRadius: 14,
                padding: '16px 14px',
                minHeight: 78,
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                border: `2px solid ${selected ? meta.color : 'rgba(255,255,255,0.12)'}`,
                background: selected ? `${meta.color}22` : 'rgba(255,255,255,0.03)',
                boxShadow: selected ? `0 0 20px -4px ${meta.color}` : 'none',
                opacity: disabled && !selected ? 0.45 : 1,
              }}
            >
              <span
                style={{
                  width: 30,
                  height: 30,
                  minWidth: 30,
                  borderRadius: 8,
                  background: meta.color,
                  color: '#04140a',
                  fontWeight: 800,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {meta.label}
              </span>
              <Text style={{ color: '#fff' }}>{quiz.choices[key]}</Text>
            </div>
          );
        })}
      </div>

      {hasAnswered ? (
        <Tag color="blue" style={{ padding: '6px 12px', borderRadius: 999 }}>
          ส่งคำตอบแล้ว รอเพื่อนคนอื่น...
        </Tag>
      ) : (
        <Paragraph type="secondary" style={{ margin: 0 }}>
          เลือกคำตอบที่ใช่ ยิ่งตอบเร็วยิ่งได้แต้มเยอะ!
        </Paragraph>
      )}
      <Paragraph type="secondary" style={{ marginTop: 8, marginBottom: 0 }}>
        ตอบแล้ว {quiz.answersIn}/{quiz.totalPlayers} คน
      </Paragraph>
    </Card>
  );
}

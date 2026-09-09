import { Card, Typography, Progress, Space, Tag } from 'antd';
import { useGameState, useGameActions } from '../GameContext';
import CountdownRing from '../components/CountdownRing';
import { SUCCESS, HIGHLIGHT, INFO, DANGER, SURFACE_ALT, BORDER, INK, ON_SOLID } from '../theme';

const { Title, Text, Paragraph } = Typography;

const CHOICE_META = {
  a: { color: SUCCESS, label: 'A' },
  b: { color: HIGHLIGHT, label: 'B' },
  c: { color: DANGER, label: 'C' },
  d: { color: INFO, label: 'D' },
};

export default function QuestionScreen() {
  const { quiz } = useGameState();
  const { submitAnswer } = useGameActions();

  if (!quiz) return null;

  const hasAnswered = quiz.myAnswer !== null;
  const percent = Math.round((quiz.questionIndex / quiz.totalQuestions) * 100);

  return (
    <Card className="panel tone-info">
      <Space align="center" style={{ width: '100%', justifyContent: 'space-between', marginBottom: 8 }}>
        <Text type="secondary">
          ข้อ {quiz.questionIndex + 1} / {quiz.totalQuestions} {quiz.category ? `· ${quiz.category}` : ''}
        </Text>
        <CountdownRing deadline={quiz.deadline} totalMs={quiz.timeoutMs} size={48} />
      </Space>
      <Progress percent={percent} showInfo={false} strokeColor={INFO} trailColor={BORDER} style={{ marginBottom: 16 }} />

      <Title level={3} style={{ color: INK, marginBottom: 20 }}>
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
                border: `2px solid ${selected ? meta.color : BORDER}`,
                background: selected ? `${meta.color}22` : SURFACE_ALT,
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
                  color: ON_SOLID,
                  fontWeight: 800,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {meta.label}
              </span>
              <Text style={{ color: INK }}>{quiz.choices[key]}</Text>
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

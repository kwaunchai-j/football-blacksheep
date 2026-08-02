import { Card, Typography, List, Space } from 'antd';
import { CheckCircleFilled, CloseCircleFilled } from '@ant-design/icons';
import { useGameState } from '../GameContext';
import { NEON_GREEN, NEON_PINK, NEON_GOLD, NEON_BLUE } from '../theme';

const { Title, Text } = Typography;

const CHOICE_META = {
  a: { color: NEON_GREEN, label: 'A' },
  b: { color: NEON_GOLD, label: 'B' },
  c: { color: NEON_PINK, label: 'C' },
  d: { color: NEON_BLUE, label: 'D' },
};

const MEDALS = ['🥇', '🥈', '🥉'];

export default function QuizRevealScreen() {
  const { quizReveal } = useGameState();

  if (!quizReveal) return null;

  const correctMeta = CHOICE_META[quizReveal.correctChoice];
  const sortedResults = [...quizReveal.results].sort((a, b) => b.points - a.points);

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <Card className="glow-card accent-green">
        <Text type="secondary">
          ข้อ {quizReveal.questionIndex + 1} / {quizReveal.totalQuestions}
        </Text>
        <Title level={4} style={{ color: '#fff', marginTop: 4 }}>
          {quizReveal.question}
        </Title>
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            padding: '8px 14px',
            borderRadius: 999,
            background: `${correctMeta.color}22`,
            border: `1px solid ${correctMeta.color}`,
            marginTop: 8,
          }}
        >
          <span
            style={{
              width: 24, height: 24, borderRadius: 6, background: correctMeta.color, color: '#04140a',
              fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13,
            }}
          >
            {correctMeta.label}
          </span>
          <Text style={{ color: correctMeta.color, fontWeight: 700 }}>
            {quizReveal.choices[quizReveal.correctChoice]}
          </Text>
        </div>
      </Card>

      <Card className="glow-card accent-gold">
        <Text strong style={{ color: '#fff' }}>ผลข้อนี้</Text>
        <List
          style={{ marginTop: 8 }}
          dataSource={sortedResults}
          renderItem={(r) => (
            <List.Item style={{ borderColor: 'rgba(255,255,255,0.08)' }}>
              <Space>
                {r.correct ? (
                  <CheckCircleFilled style={{ color: NEON_GREEN }} />
                ) : (
                  <CloseCircleFilled style={{ color: NEON_PINK }} />
                )}
                <Text>{r.nickname}</Text>
              </Space>
              <Text strong style={{ color: r.correct ? NEON_GREEN : 'rgba(255,255,255,0.4)' }}>
                {r.correct ? `+${r.points}` : '0'} แต้ม
              </Text>
            </List.Item>
          )}
        />
      </Card>

      <Card className="glow-card accent-blue">
        <Text strong style={{ color: '#fff' }}>คะแนนสะสม</Text>
        <List
          style={{ marginTop: 8 }}
          dataSource={quizReveal.scoreboard}
          renderItem={(row, i) => (
            <List.Item style={{ borderColor: 'rgba(255,255,255,0.08)' }}>
              <Space>
                <span style={{ fontSize: 16, width: 22, display: 'inline-block' }}>{MEDALS[i] || `#${i + 1}`}</span>
                <Text>{row.nickname}</Text>
              </Space>
              <Text strong style={{ color: NEON_GOLD }}>{row.points} แต้ม</Text>
            </List.Item>
          )}
        />
      </Card>
    </Space>
  );
}

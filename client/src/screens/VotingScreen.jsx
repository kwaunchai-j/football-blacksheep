import { Card, Typography, Timeline, Avatar, Button } from 'antd';
import { QuestionCircleOutlined } from '@ant-design/icons';
import { useGameState, useGameActions } from '../GameContext';
import { colorForName, NEON_GOLD, NEON_GREEN } from '../theme';

const { Title, Paragraph, Text } = Typography;

export default function VotingScreen() {
  const { voting, votedFor, pid } = useGameState();
  const { submitVote } = useGameActions();

  if (!voting) return null;

  const hasVoted = votedFor !== null;
  const choices = voting.players.filter((p) => p.id !== pid);

  return (
    <Card className="glow-card accent-pink">
      <Title level={3} style={{ color: '#fff' }}>
        🔍 โหวตหาแกะดำ
      </Title>
      <Paragraph type="secondary">ดูจากคำใบ้ทั้งหมด แล้วโหวตว่าใครน่าจะเป็นแกะดำ (ข้ามได้ถ้ายังไม่แน่ใจ)</Paragraph>

      <Timeline
        style={{ maxHeight: 200, overflowY: 'auto', marginBottom: 18 }}
        items={voting.clues.map((c, i) => ({
          key: i,
          color: c.skipped ? 'gray' : NEON_GREEN,
          children: (
            <>
              <Text strong>{c.nickname}:</Text> {c.clue}
            </>
          ),
        }))}
      />

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))',
          gap: 10,
          marginBottom: 16,
        }}
      >
        {choices.map((p) => {
          const selected = votedFor === p.id;
          const color = colorForName(p.nickname);
          return (
            <div
              key={p.id}
              className="selectable-card"
              onClick={() => !hasVoted && submitVote(p.id)}
              style={{
                cursor: hasVoted ? 'default' : 'pointer',
                borderRadius: 14,
                padding: '14px 10px',
                textAlign: 'center',
                border: `2px solid ${selected ? color : 'rgba(255,255,255,0.1)'}`,
                background: selected ? `${color}22` : 'rgba(255,255,255,0.03)',
                boxShadow: selected ? `0 0 20px -4px ${color}` : 'none',
              }}
            >
              <Avatar size={44} style={{ backgroundColor: color, color: '#04140a', fontWeight: 700, marginBottom: 6 }}>
                {p.nickname.slice(0, 1).toUpperCase()}
              </Avatar>
              <div>
                <Text style={{ display: 'block' }}>{p.nickname}</Text>
              </div>
            </div>
          );
        })}
      </div>

      <Button
        block
        icon={<QuestionCircleOutlined />}
        disabled={hasVoted}
        style={votedFor === 'skip' ? { borderColor: NEON_GOLD, color: NEON_GOLD } : undefined}
        onClick={() => submitVote('skip')}
      >
        ข้ามโหวตรอบนี้
      </Button>

      <Paragraph type="secondary" style={{ marginTop: 12, textAlign: 'center' }}>
        โหวตแล้ว {voting.votesIn}/{voting.totalPlayers} คน
      </Paragraph>
    </Card>
  );
}

import { Card, Typography, Timeline, Button } from 'antd';
import { QuestionCircleOutlined } from '@ant-design/icons';
import { useGameState, useGameActions } from '../GameContext';
import { SUCCESS, HIGHLIGHT, SURFACE_ALT, BORDER, INK, colorForName } from '../theme';
import PlayerAvatar from '../components/PlayerAvatar';

const { Title, Paragraph, Text } = Typography;

export default function VotingScreen() {
  const { voting, votedFor, pid } = useGameState();
  const { submitVote } = useGameActions();

  if (!voting) return null;

  const hasVoted = votedFor !== null;
  const choices = voting.players.filter((p) => p.id !== pid);

  return (
    <Card className="panel tone-danger">
      <Title level={3} style={{ color: INK }}>
        🔍 โหวตหาแกะดำ
      </Title>
      <Paragraph type="secondary">ดูจากคำใบ้ทั้งหมด แล้วโหวตว่าใครน่าจะเป็นแกะดำ (ข้ามได้ถ้ายังไม่แน่ใจ)</Paragraph>

      <Timeline
        style={{ maxHeight: 200, overflowY: 'auto', marginBottom: 18 }}
        items={voting.clues.map((c, i) => ({
          key: i,
          color: c.skipped ? 'gray' : SUCCESS,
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
                border: `2px solid ${selected ? color : BORDER}`,
                background: selected ? `${color}22` : SURFACE_ALT,
                boxShadow: selected ? `0 0 20px -4px ${color}` : 'none',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 6 }}>
                <PlayerAvatar name={p.nickname} avatar={p.avatar} size={44} />
              </div>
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
        style={votedFor === 'skip' ? { borderColor: HIGHLIGHT, color: HIGHLIGHT } : undefined}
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

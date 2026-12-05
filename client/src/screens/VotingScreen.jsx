import { Button } from 'antd';
import { CheckOutlined } from '@ant-design/icons';
import { useGameState, useGameActions } from '../gameContexts';
import PlayerAvatar from '../components/PlayerAvatar';
import { ACCENT, HIGHLIGHT, INK_MUTED, ON_SOLID } from '../theme';

export default function VotingScreen() {
  const { voting, votedFor, pid } = useGameState();
  const { submitVote } = useGameActions();

  if (!voting) return null;

  const hasVoted = votedFor !== null;
  const choices = voting.players.filter((p) => p.id !== pid);
  // คำใบ้ของผู้เล่นแต่ละคนรวมเป็นบรรทัดเดียวใต้ชื่อ (ดีไซน์: "อาร์เจนตินา · ไมอามี")
  const cluesOf = (nickname) =>
    voting.clues
      .filter((c) => c.nickname === nickname && !c.skipped)
      .map((c) => c.clue)
      .join(' · ');

  return (
    <div className="m-screen">
      <header className="m-header" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <h1 style={{ margin: 0, fontSize: 26, fontWeight: 700 }}>ใครคือแกะดำ?</h1>
        <p style={{ margin: 0, fontSize: 14, color: INK_MUTED, lineHeight: 1.45 }}>
          ดูจากคำใบ้ทั้งหมด แล้วโหวตว่าใครน่าจะเป็นแกะดำ (ข้ามได้ถ้ายังไม่แน่ใจ)
        </p>
      </header>

      <div className="m-body">
        {choices.map((p) => {
          const selected = votedFor === p.id;
          return (
            <button
              key={p.id}
              type="button"
              className="m-choice"
              aria-pressed={selected}
              disabled={hasVoted}
              onClick={() => submitVote(p.id)}
              style={{ borderColor: selected ? ACCENT : undefined, opacity: hasVoted && !selected ? 0.55 : 1 }}
            >
              <PlayerAvatar name={p.nickname} avatar={p.avatar} size={44} />
              <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
                <span style={{ fontSize: 16, fontWeight: 600 }}>{p.nickname}</span>
                <span style={{ fontSize: 13, color: INK_MUTED, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {cluesOf(p.nickname) || '—'}
                </span>
              </span>
              <span
                aria-hidden="true"
                style={{
                  width: 26, height: 26, borderRadius: '50%', flexShrink: 0, display: 'grid', placeItems: 'center',
                  border: `2px solid ${selected ? ACCENT : 'var(--border)'}`, background: selected ? ACCENT : 'transparent', color: ON_SOLID,
                }}
              >
                {selected && <CheckOutlined style={{ fontSize: 13 }} />}
              </span>
            </button>
          );
        })}

        <span style={{ fontSize: 13, color: INK_MUTED, marginTop: 4 }}>
          โหวตแล้ว {voting.votesIn} จาก {voting.totalPlayers} คน
        </span>
      </div>

      <footer className="m-footer">
        <Button
          block
          className="m-secondary"
          disabled={hasVoted}
          style={votedFor === 'skip' ? { borderColor: HIGHLIGHT, color: HIGHLIGHT } : undefined}
          onClick={() => submitVote('skip')}
        >
          {votedFor === 'skip' ? 'ข้ามโหวตแล้ว' : 'ข้ามโหวตรอบนี้'}
        </Button>
        {hasVoted && <span style={{ fontSize: 12, color: INK_MUTED, textAlign: 'center' }}>ส่งโหวตแล้ว รอเพื่อนคนอื่น...</span>}
      </footer>
    </div>
  );
}

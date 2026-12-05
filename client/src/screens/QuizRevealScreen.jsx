import { CheckOutlined, CloseOutlined } from '@ant-design/icons';
import { useGameState } from '../gameContexts';
import { RankList, SectionTitle } from '../components/mobile';
import { SUCCESS, DANGER, INK_MUTED, INK_SUBTLE, ON_SOLID } from '../theme';

export default function QuizRevealScreen() {
  const { quizReveal, players, pid } = useGameState();

  if (!quizReveal) return null;

  const sortedResults = [...quizReveal.results].sort((a, b) => b.points - a.points);
  const me = players?.find((p) => p.id === pid)?.nickname ?? null;
  const mine = sortedResults.find((r) => r.nickname === me);

  return (
    <div className="m-screen">
      <header className="m-header">
        <span style={{ fontSize: 14, color: INK_MUTED }}>
          ข้อ <span style={{ color: 'var(--ink)', fontWeight: 600 }}>{quizReveal.questionIndex + 1}</span> / {quizReveal.totalQuestions} · เฉลย
        </span>
      </header>

      <section className="m-card" style={{ margin: '12px 20px 0', display: 'flex', flexDirection: 'column', gap: 12, padding: 18, borderRadius: 20 }}>
        <p style={{ margin: 0, fontSize: 14, color: INK_MUTED, lineHeight: 1.45 }}>{quizReveal.question}</p>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', borderRadius: 14, background: 'var(--surface-alt)', border: `2px solid ${SUCCESS}` }}>
          <span style={{ width: 32, height: 32, borderRadius: 10, background: SUCCESS, color: ON_SOLID, display: 'grid', placeItems: 'center', flexShrink: 0 }}>
            <CheckOutlined />
          </span>
          <span style={{ fontSize: 18, fontWeight: 600, flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
            {quizReveal.correctChoice.toUpperCase()} · {quizReveal.choices[quizReveal.correctChoice]}
          </span>
        </div>
        {mine && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: 15, fontWeight: 600, color: mine.correct ? SUCCESS : DANGER }}>
              {mine.correct ? 'คุณตอบถูก!' : 'คุณตอบผิดหรือไม่ได้ตอบ'}
            </span>
            <span style={{ fontSize: 15, fontWeight: 600 }}>{mine.correct ? `+${mine.points}` : '0'}</span>
          </div>
        )}
      </section>

      <div className="m-body" style={{ paddingTop: 22, paddingBottom: 'calc(34px + env(safe-area-inset-bottom))' }}>
        <SectionTitle>ผลข้อนี้</SectionTitle>
        <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 6 }}>
          {sortedResults.map((r) => (
            <li key={r.nickname} className="m-rank" style={{ minHeight: 44 }}>
              <span aria-hidden="true" style={{ color: r.correct ? SUCCESS : DANGER, display: 'grid' }}>
                {r.correct ? <CheckOutlined /> : <CloseOutlined />}
              </span>
              <span style={{ flex: 1, minWidth: 0, fontSize: 15 }}>{r.nickname}</span>
              <span style={{ fontSize: 14, fontWeight: 600, color: r.correct ? SUCCESS : INK_SUBTLE }}>
                {r.correct ? `+${r.points}` : '0'} แต้ม
              </span>
            </li>
          ))}
        </ul>

        <div style={{ height: 12 }} />
        <SectionTitle>คะแนนสะสม</SectionTitle>
        <RankList rows={quizReveal.scoreboard} unit="แต้ม" highlightName={me} />
      </div>
    </div>
  );
}

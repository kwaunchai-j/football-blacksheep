import { useGameState, useGameActions } from '../gameContexts';
import CountdownRing from '../components/CountdownRing';
import { ACCENT, INK_MUTED, ON_SOLID, SURFACE_ALT } from '../theme';

const KEYS = ['a', 'b', 'c', 'd'];

export default function QuestionScreen() {
  const { quiz } = useGameState();
  const { submitAnswer } = useGameActions();

  if (!quiz) return null;

  const hasAnswered = quiz.myAnswer !== null;

  return (
    <div className="m-screen">
      <header className="m-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span style={{ fontSize: 14, color: INK_MUTED }}>
          ข้อ <span style={{ color: 'var(--ink)', fontWeight: 600 }}>{quiz.questionIndex + 1}</span> / {quiz.totalQuestions}
          {quiz.category ? ` · ${quiz.category}` : ''}
        </span>
        <CountdownRing deadline={quiz.deadline} totalMs={quiz.timeoutMs} size={44} />
      </header>

      <div className="m-body" style={{ gap: 24, paddingTop: 16 }}>
        <h1 style={{ margin: 0, fontSize: 24, fontWeight: 600, lineHeight: 1.4 }}>{quiz.question}</h1>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {KEYS.map((key) => {
            const selected = quiz.myAnswer === key;
            return (
              <button
                key={key}
                type="button"
                className="m-choice"
                aria-pressed={selected}
                disabled={hasAnswered}
                onClick={() => submitAnswer(key)}
                style={{
                  minHeight: 60,
                  fontSize: 17,
                  fontWeight: 500,
                  gap: 14,
                  borderColor: selected ? ACCENT : undefined,
                  background: selected ? SURFACE_ALT : undefined,
                  opacity: hasAnswered && !selected ? 0.5 : 1,
                }}
              >
                <span
                  style={{
                    width: 32, height: 32, borderRadius: 10, flexShrink: 0, display: 'grid', placeItems: 'center',
                    fontSize: 15, fontWeight: 600, background: selected ? ACCENT : SURFACE_ALT, color: selected ? ON_SOLID : INK_MUTED,
                  }}
                >
                  {key.toUpperCase()}
                </span>
                <span style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>{quiz.choices[key]}</span>
              </button>
            );
          })}
        </div>
      </div>

      <footer className="m-footer" style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <span style={{ fontSize: 14, color: INK_MUTED, flex: 1 }}>
          ตอบแล้ว {quiz.answersIn} จาก {quiz.totalPlayers} คน
        </span>
        <span style={{ fontSize: 13, color: hasAnswered ? '#7fae78' : INK_MUTED }}>
          {hasAnswered ? 'ล็อกคำตอบแล้ว' : 'ยิ่งตอบเร็วยิ่งได้แต้มเยอะ'}
        </span>
      </footer>
    </div>
  );
}

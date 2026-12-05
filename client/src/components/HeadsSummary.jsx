import { Button } from 'antd';
import { SectionTitle } from './mobile';
import { INK_MUTED, INK_SUBTLE, SUCCESS } from '../theme';

// สรุปหลังหมดเวลา — เฉพาะใบที่ตัดสินแล้ว (ใบที่ค้างอยู่ตอนหมดเวลาไม่นับ)
export default function HeadsSummary({ results, seconds, loading, error, onAgain, onChangeSetup, onHome }) {
  const correct = results.filter((r) => r.correct).length;

  return (
    <div className="m-screen">
      <section style={{ padding: 'calc(env(safe-area-inset-top) + 40px) 24px 16px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, textAlign: 'center' }}>
        <span style={{ fontSize: 14, color: INK_MUTED }}>หมดเวลา! ทายถูก</span>
        <span style={{ fontSize: 72, fontWeight: 700, color: SUCCESS, lineHeight: 1.1 }}>{correct}</span>
        <span style={{ fontSize: 15, color: INK_MUTED }}>
          จาก {results.length} คน ใน {seconds} วินาที
        </span>
      </section>

      <div className="m-body">
        <SectionTitle>นักเตะรอบนี้</SectionTitle>
        {results.length === 0 ? (
          <span style={{ fontSize: 14, color: INK_SUBTLE }}>ยังไม่มีใครถูกตัดสินในรอบนี้</span>
        ) : (
          <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 6 }}>
            {results.map((r, i) => (
              <li key={`${r.name}-${i}`} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px', borderRadius: 14, background: 'var(--surface)' }}>
                <span
                  aria-label={r.correct ? 'ถูก' : 'ผ่าน'}
                  style={{
                    width: 26, height: 26, borderRadius: '50%', flexShrink: 0, display: 'grid', placeItems: 'center', fontSize: 14, fontWeight: 700,
                    background: r.correct ? '#2c3a2b' : 'var(--surface-alt)', color: r.correct ? '#9cc795' : INK_SUBTLE,
                  }}
                >
                  {r.correct ? '✓' : '–'}
                </span>
                <span style={{ fontSize: 15, color: r.correct ? 'var(--ink)' : INK_MUTED }}>{r.name}</span>
              </li>
            ))}
          </ul>
        )}
        <p style={{ margin: '6px 0 0', fontSize: 13, color: INK_MUTED, textAlign: 'center' }}>ส่งมือถือให้คนต่อไป แล้วกดเล่นอีกรอบ</p>
        {error && <p style={{ margin: 0, fontSize: 13, color: '#d4685c', textAlign: 'center' }}>{error}</p>}
      </div>

      <footer className="m-footer">
        <Button type="primary" block className="m-cta" loading={loading} onClick={onAgain}>
          เล่นอีกรอบ
        </Button>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
          <Button block className="m-secondary" onClick={onChangeSetup}>
            เปลี่ยนหมวด
          </Button>
          <Button block className="m-secondary" onClick={onHome}>
            กลับหน้าแรก
          </Button>
        </div>
      </footer>
    </div>
  );
}

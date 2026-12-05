import { Button, Modal } from 'antd';
import { CheckCircleFilled, CloseCircleFilled, ExclamationCircleFilled } from '@ant-design/icons';
import { useGameState, useGameActions } from '../gameContexts';
import CountdownRing from '../components/CountdownRing';
import AdBanner from '../components/AdBanner';
import PlayerAvatar from '../components/PlayerAvatar';
import { RankList, SectionTitle } from '../components/mobile';
import { SUCCESS, DANGER, INK_MUTED } from '../theme';

export default function WhoamiRevealScreen() {
  const { whoamiReveal, isHost, players, pid } = useGameState();
  const { markReady, playAgain } = useGameActions();

  if (!whoamiReveal) return null;

  const allReady = whoamiReveal.readyCount >= whoamiReveal.totalPlayers;
  const me = players?.find((p) => p.id === pid)?.nickname ?? null;

  const confirmPlayAgain = () => {
    Modal.confirm({
      title: 'จบเกมกลับห้องรอ?',
      icon: <ExclamationCircleFilled style={{ color: DANGER }} />,
      content: 'ทุกคนในห้องจะถูกพากลับไปหน้ารอ (lobby) แทนที่จะเล่นรอบต่อไปทันที',
      okText: 'จบเกม',
      okButtonProps: { danger: true },
      cancelText: 'ยกเลิก',
      onOk: playAgain,
    });
  };

  return (
    <div className="m-screen">
      <section style={{ padding: 'calc(env(safe-area-inset-top) + 40px) 24px 14px', textAlign: 'center' }}>
        <h1 style={{ margin: 0, fontSize: 28, fontWeight: 700, color: DANGER, lineHeight: 1.2 }}>เฉลยตัวตนทุกคน!</h1>
      </section>

      <div className="m-body" style={{ paddingTop: 4 }}>
        <SectionTitle>ตัวตนของทุกคน</SectionTitle>
        <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 8 }}>
          {whoamiReveal.reveals.map((r) => (
            <li
              key={r.nickname}
              style={{
                display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px', borderRadius: 16,
                background: r.nickname === me ? 'var(--surface-alt)' : 'var(--surface)',
              }}
            >
              <PlayerAvatar name={r.nickname} avatar={r.avatar} size={36} />
              <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
                <span style={{ fontSize: 15, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.nickname}</span>
                <span style={{ fontSize: 13, color: INK_MUTED }}>{r.entity ? r.entity.nameTh : '?'}</span>
              </div>
              <span aria-label={r.guessedCorrectly ? 'ทายถูก' : 'ทายไม่ถูก'} style={{ fontSize: 18, display: 'grid' }}>
                {r.guessedCorrectly ? <CheckCircleFilled style={{ color: SUCCESS }} /> : <CloseCircleFilled style={{ color: DANGER }} />}
              </span>
            </li>
          ))}
        </ul>

        <div style={{ height: 12 }} />
        <SectionTitle>คะแนนสะสมในห้องนี้</SectionTitle>
        <RankList rows={whoamiReveal.scoreboard} unit="แต้ม" highlightName={me} />
        {/* แบนเนอร์หลังผลรอบ — ช่วงที่ทุกคนหยุดอ่านผล · ไม่วาดถ้ายังไม่ตั้ง AdSense */}
        <AdBanner slot="result" />
      </div>

      <footer className="m-footer">
        {!allReady && (
          <div style={{ display: 'flex', justifyContent: 'center' }}>
            <CountdownRing deadline={whoamiReveal.deadline} totalMs={whoamiReveal.readyTimeoutMs} size={48} label="กดพร้อมภายใน" />
          </div>
        )}
        <Button type="primary" block className="m-cta" disabled={whoamiReveal.alreadyReady} onClick={markReady}>
          {whoamiReveal.alreadyReady ? 'รอผู้เล่นคนอื่น...' : 'พร้อมเล่นรอบต่อไป'}
        </Button>
        <span style={{ fontSize: 12, color: INK_MUTED, textAlign: 'center' }}>
          พร้อมแล้ว {whoamiReveal.readyCount}/{whoamiReveal.totalPlayers} คน
        </span>
        {isHost && (
          <Button block className="m-ghost" onClick={confirmPlayAgain}>
            จบเกม กลับห้องรอ (หัวห้อง)
          </Button>
        )}
      </footer>
    </div>
  );
}

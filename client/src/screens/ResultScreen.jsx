import { useEffect, useRef } from 'react';
import confetti from 'canvas-confetti';
import { Button, Modal } from 'antd';
import { ExclamationCircleFilled } from '@ant-design/icons';
import { useGameState, useGameActions } from '../gameContexts';
import CountdownRing from '../components/CountdownRing';
import AdBanner from '../components/AdBanner';
import PlayerAvatar from '../components/PlayerAvatar';
import { RankList, SectionTitle } from '../components/mobile';
import { SUCCESS, HIGHLIGHT, DANGER, INK, INK_MUTED } from '../theme';

const OUTCOME_META = {
  villagers_win: { title: 'ชาวบ้านชนะ!', sub: 'จับแกะดำได้สำเร็จ', color: SUCCESS },
  blacksheep_win_survived: { title: 'แกะดำชนะ!', sub: 'ไม่มีใครจับได้', color: DANGER },
};

export default function ResultScreen() {
  const { result, isHost, pid, players } = useGameState();
  const { markReady, playAgain } = useGameActions();
  const firedRef = useRef(null);

  useEffect(() => {
    if (!result || firedRef.current === result) return;
    firedRef.current = result;
    if (result.outcome === 'villagers_win') {
      confetti({
        particleCount: 120,
        spread: 80,
        origin: { y: 0.4 },
        colors: [SUCCESS, HIGHLIGHT, INK],
      });
    }
  }, [result]);

  if (!result) return null;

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

  const meta = OUTCOME_META[result.outcome] || { title: result.outcome, sub: '', color: SUCCESS };
  const allReady = result.readyCount >= result.totalPlayers;
  const pointsByName = new Map((result.pointsAwarded || []).map((p) => [p.nickname, p.points]));
  const me = players?.find((p) => p.id === pid)?.nickname ?? null;
  const rows = (result.scoreboard || []).map((r) => ({
    nickname: r.nickname,
    points: r.points,
    delta: pointsByName.get(r.nickname) ? `+${pointsByName.get(r.nickname)}` : '',
  }));
  const blacksheep = players?.find((p) => p.nickname === result.blacksheepNickname);

  return (
    <div className="m-screen">
      <section style={{ padding: 'calc(env(safe-area-inset-top) + 40px) 24px 20px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, textAlign: 'center' }}>
        <h1 style={{ margin: 0, fontSize: 28, fontWeight: 700, color: meta.color, lineHeight: 1.2 }}>{meta.title}</h1>
        <p style={{ margin: 0, fontSize: 15, color: INK_MUTED }}>{meta.sub}</p>
        <p style={{ margin: 0, fontSize: 13, color: INK_MUTED }}>ผู้เล่นที่ถูกโหวตออก: {result.eliminatedNickname}</p>
      </section>

      <section className="m-card" style={{ margin: '0 20px', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <PlayerAvatar name={result.blacksheepNickname} avatar={blacksheep?.avatar} size={48} />
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
            <span style={{ fontSize: 12, color: INK_MUTED }}>แกะดำคือ</span>
            <span style={{ fontSize: 18, fontWeight: 600 }}>{result.blacksheepNickname}</span>
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
          <div style={{ padding: '10px 12px', borderRadius: 12, background: 'var(--surface-alt)', display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span style={{ fontSize: 12, color: INK_MUTED }}>คำของชาวบ้าน</span>
            <span style={{ fontSize: 15, fontWeight: 600 }}>{result.majorityWord}</span>
          </div>
          <div style={{ padding: '10px 12px', borderRadius: 12, background: 'var(--surface-alt)', display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span style={{ fontSize: 12, color: INK_MUTED }}>คำของแกะดำ</span>
            <span style={{ fontSize: 15, fontWeight: 600 }}>{result.blacksheepWord}</span>
          </div>
        </div>
      </section>

      <div className="m-body" style={{ paddingTop: 20 }}>
        <SectionTitle>คะแนนสะสมในห้องนี้</SectionTitle>
        <RankList rows={rows} highlightName={me} />
        {/* แบนเนอร์หลังผลรอบ — ช่วงที่ทุกคนหยุดอ่านผล · ไม่วาดถ้ายังไม่ตั้ง AdSense */}
        <AdBanner slot="result" />
      </div>

      <footer className="m-footer">
        {!allReady && (
          <div style={{ display: 'flex', justifyContent: 'center' }}>
            <CountdownRing deadline={result.deadline} totalMs={result.readyTimeoutMs} size={48} label="กดพร้อมภายใน" />
          </div>
        )}
        <Button type="primary" block className="m-cta" disabled={result.alreadyReady} onClick={markReady}>
          {result.alreadyReady ? 'รอผู้เล่นคนอื่น...' : 'พร้อมเล่นรอบต่อไป'}
        </Button>
        <span style={{ fontSize: 12, color: INK_MUTED, textAlign: 'center' }}>
          พร้อมแล้ว {result.readyCount}/{result.totalPlayers} คน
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

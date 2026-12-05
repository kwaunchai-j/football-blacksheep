import { Button, Modal } from 'antd';
import { ExclamationCircleFilled } from '@ant-design/icons';
import { useGameState, useGameActions } from '../gameContexts';
import { RankList, SectionTitle } from '../components/mobile';
import AdBanner from '../components/AdBanner';
import { HIGHLIGHT, DANGER, INK_MUTED } from '../theme';

export default function QuizFinishedScreen() {
  const { quizFinal, isHost, players, pid } = useGameState();
  const { playAgain } = useGameActions();

  if (!quizFinal) return null;

  const winner = quizFinal.scoreboard[0];
  const me = players?.find((p) => p.id === pid)?.nickname ?? null;

  const confirmBackToLobby = () => {
    Modal.confirm({
      title: 'กลับห้องรอ?',
      icon: <ExclamationCircleFilled style={{ color: DANGER }} />,
      content: 'ทุกคนในห้องจะถูกพากลับไปหน้ารอ เพื่อเริ่มเกมรอบใหม่',
      okText: 'กลับห้องรอ',
      cancelText: 'ยกเลิก',
      onOk: playAgain,
    });
  };

  return (
    <div className="m-screen">
      <section style={{ padding: 'calc(env(safe-area-inset-top) + 40px) 24px 20px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, textAlign: 'center' }}>
        <h1 style={{ margin: 0, fontSize: 28, fontWeight: 700, color: HIGHLIGHT, lineHeight: 1.2 }}>จบเกมทายคำถาม!</h1>
        {winner && (
          <p style={{ margin: 0, fontSize: 15, color: INK_MUTED }}>
            ผู้ชนะคือ <strong style={{ color: HIGHLIGHT }}>{winner.nickname}</strong> ด้วย {winner.points} แต้ม
          </p>
        )}
      </section>

      <div className="m-body">
        <SectionTitle>ตารางคะแนนสุดท้าย</SectionTitle>
        <RankList rows={quizFinal.scoreboard} unit="แต้ม" highlightName={me} />
        {/* แบนเนอร์หลังจบเกม · ไม่วาดถ้ายังไม่ตั้ง AdSense */}
        <AdBanner slot="result" />
      </div>

      <footer className="m-footer">
        {isHost ? (
          <Button type="primary" block className="m-cta" onClick={confirmBackToLobby}>
            กลับห้องรอ เล่นรอบใหม่
          </Button>
        ) : (
          <span style={{ fontSize: 15, color: INK_MUTED, textAlign: 'center', padding: '14px 0' }}>รอหัวห้องกดกลับห้องรอ...</span>
        )}
      </footer>
    </div>
  );
}

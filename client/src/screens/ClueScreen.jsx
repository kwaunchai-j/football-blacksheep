import { useState } from 'react';
import { Input, Button } from 'antd';
import { StepForwardOutlined } from '@ant-design/icons';
import { useGameState, useGameActions } from '../gameContexts';
import ReportPlayerButton from '../components/ReportPlayerButton';
import CountdownRing from '../components/CountdownRing';
import PlayerAvatar from '../components/PlayerAvatar';
import { SectionTitle, SendIcon } from '../components/mobile';
import { ACCENT, BORDER, INK_MUTED, INK_SUBTLE } from '../theme';

export default function ClueScreen() {
  const { clue, turnTimeoutMs, pid } = useGameState();
  const { submitClue, skipTurn } = useGameActions();
  const [value, setValue] = useState('');

  if (!clue) return null;

  const handleSubmit = () => {
    const trimmed = value.trim();
    if (!trimmed) return;
    submitClue(trimmed);
    setValue('');
  };

  return (
    <div className="m-screen">
      <header className="m-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <span style={{ fontSize: 12, color: INK_MUTED }}>รอบใบ้ · หมวด {clue.category}</span>
          <span style={{ fontSize: 20, fontWeight: 600 }}>
            {clue.roundNumber} <span style={{ color: INK_MUTED, fontWeight: 400 }}>/ {clue.roundsRequired}</span>
          </span>
        </div>
        <div style={{ display: 'flex', gap: 4 }} role="img" aria-label={`รอบใบ้ที่ ${clue.roundNumber} จาก ${clue.roundsRequired}`}>
          {Array.from({ length: clue.roundsRequired }, (_, i) => (
            <span key={i} style={{ width: 28, height: 6, borderRadius: 3, background: i < clue.roundNumber ? ACCENT : BORDER }} />
          ))}
        </div>
      </header>

      <section className="m-card" style={{ margin: '12px 20px 0', padding: 20, display: 'flex', alignItems: 'center', gap: 16, borderRadius: 22 }}>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span style={{ fontSize: 13, color: INK_MUTED }}>คำของคุณ</span>
          <span style={{ fontSize: 32, fontWeight: 700, lineHeight: 1.2, overflowWrap: 'anywhere' }}>{clue.yourWord}</span>
          <span style={{ fontSize: 12, color: INK_SUBTLE }}>
            อย่าพูดคำนี้ตรงๆ · ถ้าคุณเป็นแกะดำ ให้ฟังคนอื่นแล้วเดาให้เนียน
          </span>
        </div>
        <CountdownRing deadline={clue.deadline} totalMs={turnTimeoutMs} size={72} />
      </section>

      <div className="m-body" style={{ paddingTop: 22 }}>
        <SectionTitle>คำใบ้รอบนี้</SectionTitle>
        <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 8 }}>
          {clue.clues.map((c, i) => (
            <li
              key={i}
              style={{
                display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', borderRadius: 14,
                background: 'var(--surface)', border: '1px solid var(--surface)',
              }}
            >
              <PlayerAvatar name={c.nickname} size={36} />
              <span style={{ fontSize: 14, color: INK_MUTED, width: 72, flexShrink: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {c.nickname}
              </span>
              <span style={{ fontSize: 16, fontWeight: 500, flex: 1, minWidth: 0, overflowWrap: 'anywhere', color: c.skipped ? INK_SUBTLE : undefined }}>
                {c.skipped ? '(ข้ามตา)' : c.clue}
              </span>
              {/* คำใบ้ที่เห็นถูกเซ็นเซอร์ที่ server แล้ว (***) — ปุ่มรายงานส่งค่าดิบให้ทีมงานดู ไม่ใช่ให้ผู้เล่นคนอื่น */}
              {c.id !== pid && !c.skipped && <ReportPlayerButton playerId={c.id} nickname={c.nickname} />}
            </li>
          ))}
          {!clue.isYourTurn && (
            <li
              style={{
                display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', borderRadius: 14,
                border: '1px solid var(--border)', color: INK_SUBTLE, fontSize: 15,
              }}
            >
              รอ {clue.currentTurnNickname} พูดคำใบ้…
            </li>
          )}
        </ul>
      </div>

      <footer className="m-footer" style={{ gap: 10 }}>
        {clue.isYourTurn ? (
          <>
            <p className="pulse-ring" style={{ margin: 0, fontSize: 15, fontWeight: 600, color: ACCENT, alignSelf: 'flex-start', borderRadius: 999 }}>
              ถึงตาคุณแล้ว! พิมพ์คำใบ้ของคุณ
            </p>
            <div className="m-input-row">
              <Input
                aria-label="คำใบ้"
                placeholder="พิมพ์คำใบ้..."
                maxLength={60}
                value={value}
                onChange={(e) => setValue(e.target.value)}
                onPressEnter={handleSubmit}
                autoFocus
              />
              <Button type="primary" className="m-send" aria-label="ส่งคำใบ้" disabled={!value.trim()} onClick={handleSubmit} icon={<SendIcon />} />
            </div>
            <Button block className="m-ghost" icon={<StepForwardOutlined />} onClick={skipTurn}>
              ข้ามตานี้
            </Button>
          </>
        ) : (
          <p style={{ margin: 0, fontSize: 15, color: INK_MUTED, textAlign: 'center' }}>รอ {clue.currentTurnNickname} พูดคำใบ้...</p>
        )}
      </footer>
    </div>
  );
}

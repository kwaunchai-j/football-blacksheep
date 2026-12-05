import { useState } from 'react';
import { Input, Button, Select } from 'antd';
import { BulbOutlined } from '@ant-design/icons';
import { useGameState, useGameActions } from '../gameContexts';
import CountdownRing from '../components/CountdownRing';
import { SectionTitle, SendIcon } from '../components/mobile';
import { ACCENT, SUCCESS, DANGER, HIGHLIGHT, INK_MUTED, INK_SUBTLE } from '../theme';

const ANSWER_OPTIONS = [
  { label: 'ใช่', value: 'yes', color: SUCCESS },
  { label: 'ไม่ใช่', value: 'no', color: DANGER },
  { label: 'ไม่แน่ใจ', value: 'unsure', color: HIGHLIGHT },
];

const ANSWER_LABEL = { yes: 'ใช่', no: 'ไม่ใช่', unsure: 'ไม่แน่ใจ' };

export default function WhoamiTurnScreen() {
  const { whoami, pid } = useGameState();
  const { askQuestion, answerQuestion, submitGuess } = useGameActions();
  const [questionText, setQuestionText] = useState('');
  const [guessMode, setGuessMode] = useState(false);
  const [guessValue, setGuessValue] = useState(null);

  if (!whoami) return null;

  const isMyAnswerToGive = whoami.pendingQuestion && whoami.pendingQuestion.targetId === pid;
  const isMyTurn = whoami.currentTurnId === pid && !whoami.pendingQuestion;
  const hasFinished = whoami.finishedPids.includes(pid);

  const handleAsk = () => {
    const trimmed = questionText.trim();
    if (!trimmed) return;
    askQuestion(whoami.nextTargetId, trimmed);
    setQuestionText('');
  };

  const handleGuessSubmit = () => {
    if (guessValue == null) return;
    submitGuess(guessValue);
    setGuessMode(false);
    setGuessValue(null);
  };

  const status = (text) => (
    <p style={{ margin: 0, fontSize: 15, color: INK_MUTED, textAlign: 'center', padding: '6px 0' }}>{text}</p>
  );

  let action;
  if (isMyAnswerToGive) {
    action = (
      <>
        <p className="pulse-ring" style={{ margin: 0, fontSize: 15, fontWeight: 600, color: ACCENT, alignSelf: 'flex-start', borderRadius: 999 }}>
          {whoami.pendingQuestion.askerNickname} ถามคุณ
        </p>
        <p style={{ margin: 0, fontSize: 20, fontWeight: 600, lineHeight: 1.4 }}>&ldquo;{whoami.pendingQuestion.question}&rdquo;</p>
        <span style={{ fontSize: 12, color: INK_MUTED }}>
          ถามถึงตัวตนของ {whoami.pendingQuestion.askerNickname} ที่คุณเห็นอยู่ ตอบตามจริงได้เลย
        </span>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
          {ANSWER_OPTIONS.map((opt) => (
            <Button
              key={opt.value}
              block
              className="m-secondary"
              onClick={() => answerQuestion(opt.value)}
              style={{ borderColor: opt.color, color: opt.color }}
            >
              {opt.label}
            </Button>
          ))}
        </div>
      </>
    );
  } else if (hasFinished) {
    action = status('คุณทายตัวตนตัวเองถูกแล้ว รอเพื่อนคนอื่นเล่นต่อ...');
  } else if (isMyTurn && guessMode) {
    action = (
      <>
        <p style={{ margin: 0, fontSize: 15, fontWeight: 600, color: ACCENT }}>คุณคือใคร?</p>
        <Select
          showSearch
          size="large"
          aria-label="ตัวตนที่คิดว่าใช่"
          placeholder="ค้นหา/เลือกตัวตนที่คิดว่าใช่"
          style={{ width: '100%' }}
          value={guessValue}
          onChange={setGuessValue}
          optionFilterProp="label"
          options={whoami.entityChoices.map((e) => ({ value: e.id, label: e.nameTh }))}
        />
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 10 }}>
          <Button block className="m-secondary" onClick={() => { setGuessMode(false); setGuessValue(null); }}>
            ยกเลิก
          </Button>
          <Button type="primary" block className="m-secondary" disabled={guessValue == null} onClick={handleGuessSubmit}>
            ยืนยันคำตอบ
          </Button>
        </div>
      </>
    );
  } else if (isMyTurn) {
    action = (
      <>
        <p className="pulse-ring" style={{ margin: 0, fontSize: 15, fontWeight: 600, color: ACCENT, alignSelf: 'flex-start', borderRadius: 999 }}>
          ถึงตาคุณ · ถาม {whoami.nextTargetNickname}
        </p>
        <div className="m-input-row">
          <Input
            aria-label="คำถาม"
            placeholder={`ถาม ${whoami.nextTargetNickname}...`}
            maxLength={120}
            value={questionText}
            onChange={(e) => setQuestionText(e.target.value)}
            onPressEnter={handleAsk}
            autoFocus
          />
          <Button type="primary" className="m-send" aria-label="ส่งคำถาม" disabled={!questionText.trim()} onClick={handleAsk} icon={<SendIcon />} />
        </div>
        <Button block className="m-secondary" icon={<BulbOutlined />} onClick={() => setGuessMode(true)}>
          ทายเลยว่าฉันคือใคร
        </Button>
      </>
    );
  } else {
    action = status(`รอ ${whoami.currentTurnNickname} ถามหรือทาย...`);
  }

  return (
    <div className="m-screen">
      <header className="m-header" style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
        <div
          aria-hidden="true"
          style={{
            width: 64, height: 64, borderRadius: 18, flexShrink: 0, display: 'grid', placeItems: 'center',
            background: 'var(--surface)', border: `2px dashed ${ACCENT}`, color: ACCENT, fontSize: 30, fontWeight: 700,
          }}
        >
          ?
        </div>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
          <span style={{ fontSize: 22, fontWeight: 700, lineHeight: 1.2 }}>คุณคือใคร?</span>
          <span style={{ fontSize: 13, color: INK_MUTED }}>
            ตาที่ {whoami.turnsTaken + 1} / {whoami.maxTurns} · ถามคำถามที่ตอบได้ ใช่ / ไม่ใช่
          </span>
        </div>
        <CountdownRing deadline={whoami.deadline} totalMs={whoami.turnTimeoutMs} size={48} />
      </header>

      <section style={{ padding: '16px 0 0', display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ padding: '0 20px' }}>
          <SectionTitle>ตัวตนของเพื่อนๆ (ของคุณถูกซ่อนไว้)</SectionTitle>
        </div>
        <div style={{ display: 'flex', gap: 8, padding: '0 20px', overflowX: 'auto' }}>
          {whoami.others.map((o) => {
            const finished = whoami.finishedPids.includes(o.pid);
            return (
              <div
                key={o.pid}
                style={{
                  flex: '0 0 104px', width: 104, padding: 10, borderRadius: 16, background: 'var(--surface)',
                  border: `1px solid ${finished ? SUCCESS : 'var(--border)'}`, display: 'flex', flexDirection: 'column', gap: 4,
                }}
              >
                <span style={{ fontSize: 12, color: INK_MUTED, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{o.nickname}</span>
                <span style={{ fontSize: 15, fontWeight: 600, lineHeight: 1.25 }}>{o.entity ? o.entity.nameTh : '?'}</span>
                {finished && <span style={{ fontSize: 11, color: SUCCESS }}>ทายถูกแล้ว</span>}
              </div>
            );
          })}
        </div>
      </section>

      <div className="m-body" style={{ paddingTop: 22 }}>
        <SectionTitle>ประวัติคำถาม</SectionTitle>
        {whoami.questionLog.length === 0 ? (
          <span style={{ fontSize: 14, color: INK_SUBTLE }}>ยังไม่มีคำถาม</span>
        ) : (
          <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 8 }}>
            {whoami.questionLog.map((q, i) => {
              const known = ANSWER_LABEL[q.answer];
              const tint = q.answer === 'yes' ? SUCCESS : q.answer === 'no' ? DANGER : q.answer === 'unsure' ? HIGHLIGHT : INK_SUBTLE;
              return (
                <li key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 14, background: 'var(--surface)' }}>
                  <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <span style={{ fontSize: 12, color: INK_MUTED }}>{q.askerNickname} ถาม {q.targetNickname}</span>
                    <span style={{ fontSize: 15, overflowWrap: 'anywhere' }}>{q.question}</span>
                  </div>
                  <span style={{ flexShrink: 0, padding: '4px 10px', borderRadius: 14, fontSize: 13, fontWeight: 600, background: 'var(--surface-alt)', color: tint }}>
                    {known || q.answer}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <footer className="m-footer" style={{ gap: 10 }}>{action}</footer>
    </div>
  );
}

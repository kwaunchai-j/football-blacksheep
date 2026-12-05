import { useCallback, useEffect, useRef, useState } from 'react';
import { createTiltDetector, screenUpness } from '../headsup';
import { ACCENT, INK_MUTED, SUCCESS } from '../theme';

// หน้าเล่น: ถือมือถือแนวนอนแปะหน้าผาก ให้เพื่อนใบ้ · ก้มหัว = ถูก · เงยหัว = ผ่าน (หรือแตะปุ่มซ้าย/ขวา)
// เด็คมาจาก server ครั้งเดียวตอนเริ่ม — ไม่มีการยิง API ระหว่างเล่น จึงไม่มีอะไรกระตุกกลางเกม
//
// ผลต่อใบอยู่ใน ref (ไม่ใช่ state) เพราะ handler ของเซ็นเซอร์/ตัวจับเวลาผูกครั้งเดียว ถ้าอ่านจาก state จะเห็นค่าเก่าค้าง
const COUNTDOWN_SECONDS = 3;
const FLASH_MS = 650;

export default function HeadsPlay({ deck, seconds, motion, onFinish }) {
  const [now, setNow] = useState(() => Date.now());
  const [startAt] = useState(() => Date.now() + COUNTDOWN_SECONDS * 1000);
  const [index, setIndex] = useState(0);
  const [tally, setTally] = useState({ correct: 0, passed: 0 });
  const [flash, setFlash] = useState(null); // 'hit' | 'pass' | null
  const resultsRef = useRef([]); // [{ name, correct }]
  const indexRef = useRef(0);
  const finishedRef = useRef(false);
  const flashTimerRef = useRef(null);

  const playing = now >= startAt;
  const deadline = startAt + seconds * 1000;
  const remainingMs = Math.max(0, deadline - now);
  const countdown = Math.max(0, Math.ceil((startAt - now) / 1000));

  const finish = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    onFinish(resultsRef.current);
  }, [onFinish]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(t);
  }, []);

  // หมดเวลา → ไปหน้าสรุป · ใบที่ค้างอยู่บนหน้าจอตอนหมดเวลาไม่นับ (ยังไม่ได้ตัดสิน)
  useEffect(() => {
    if (playing && remainingMs <= 0) finish();
  }, [playing, remainingMs, finish]);

  useEffect(() => () => clearTimeout(flashTimerRef.current), []);

  // กันหน้าจอดับระหว่างเล่น — ขอไม่ได้ก็ข้าม (บางเบราว์เซอร์ไม่มี) เกมยังเล่นได้
  useEffect(() => {
    let lock = null;
    let released = false;
    navigator.wakeLock?.request('screen').then(
      (l) => {
        if (released) l.release().catch(() => {});
        else lock = l;
      },
      () => {}
    );
    return () => {
      released = true;
      lock?.release().catch(() => {});
    };
  }, []);

  const judge = useCallback(
    (correct) => {
      if (finishedRef.current) return;
      const card = deck[indexRef.current];
      if (!card) return;
      resultsRef.current = [...resultsRef.current, { name: card.nameTh, correct }];
      indexRef.current += 1;
      setIndex(indexRef.current);
      setTally((t) => (correct ? { ...t, correct: t.correct + 1 } : { ...t, passed: t.passed + 1 }));
      setFlash(correct ? 'hit' : 'pass');
      if (correct) navigator.vibrate?.(60);
      clearTimeout(flashTimerRef.current);
      flashTimerRef.current = setTimeout(() => setFlash(null), FLASH_MS);
      if (indexRef.current >= deck.length) finish(); // เด็คหมดก่อนเวลา
    },
    [deck, finish]
  );

  // เซ็นเซอร์เอียง — ฟังเฉพาะตอนเริ่มเล่นจริง (ไม่ใช่ช่วงนับถอยหลัง) และเมื่อได้รับอนุญาต
  useEffect(() => {
    if (!motion || !playing) return undefined;
    const detector = createTiltDetector({ onHit: () => judge(true), onPass: () => judge(false) });
    const onOrientation = (e) => detector.feed(screenUpness(e.beta, e.gamma));
    window.addEventListener('deviceorientation', onOrientation);
    return () => window.removeEventListener('deviceorientation', onOrientation);
  }, [motion, playing, judge]);

  const card = deck[index];
  const mm = Math.floor(Math.ceil(remainingMs / 1000) / 60);
  const ss = String(Math.ceil(remainingMs / 1000) % 60).padStart(2, '0');
  const low = playing && remainingMs <= 10000;

  const sideButton = (kind) => {
    const hit = kind === 'hit';
    return (
      <button
        type="button"
        className="heads-side"
        aria-label={hit ? 'ถูก' : 'ผ่าน'}
        disabled={!playing}
        onClick={() => judge(hit)}
        style={{ color: hit ? SUCCESS : INK_MUTED }}
      >
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          {hit ? <path d="M12 4v15M6 13l6 6 6-6" /> : <path d="M12 20V5M6 11l6-6 6 6" />}
        </svg>
        {hit ? 'ถูก' : 'ผ่าน'}
      </button>
    );
  };

  return (
    <div className="heads-play" style={{ background: flash === 'hit' ? '#1b241b' : 'var(--bg-base)' }}>
      {sideButton('pass')}

      <div className="heads-center">
        {!playing ? (
          <>
            <span style={{ fontSize: 18, color: INK_MUTED }}>แปะมือถือที่หน้าผาก แล้วให้เพื่อนใบ้</span>
            <span style={{ fontSize: 96, fontWeight: 700, color: ACCENT, lineHeight: 1 }} aria-live="polite">{countdown}</span>
            {!motion && <span style={{ fontSize: 13, color: INK_MUTED }}>เครื่องนี้ใช้เซ็นเซอร์เอียงไม่ได้ — แตะปุ่มซ้าย (ผ่าน) / ขวา (ถูก) แทน</span>}
          </>
        ) : (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', fontSize: 16, color: INK_MUTED }}>
              <span style={{ fontWeight: 600, color: low ? '#d4685c' : 'var(--ink)' }}>{mm}:{ss}</span>
              <span>
                ถูก <strong style={{ color: SUCCESS }}>{tally.correct}</strong> · ผ่าน <strong>{tally.passed}</strong>
              </span>
            </div>
            <div className="heads-card" aria-live="polite">
              <span style={{ fontSize: 14, color: INK_MUTED }}>{card?.hint}</span>
              <span className="heads-name">{card?.nameTh}</span>
              <span style={{ minHeight: 22, fontSize: 16, fontWeight: 600, color: flash === 'hit' ? '#9cc795' : INK_MUTED }}>
                {flash === 'hit' ? 'ถูกต้อง! +1' : flash === 'pass' ? 'ผ่านไปก่อน' : ''}
              </span>
            </div>
            <button type="button" className="heads-end" onClick={finish}>
              จบรอบ · ดูสรุป ›
            </button>
          </>
        )}
      </div>

      {sideButton('hit')}
    </div>
  );
}

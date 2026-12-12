import type { HeadsCard } from '../src/game/headsup';
import { TAP_LOCK_MS, createHeadsEngine } from '../src/game/headsupEngine';

// T-2106 · TP-RM19 ข้อ 14 · 15 · 18 · 19 · 20 · 21 · 23 — กติกาในรอบ (RM-19 3.5 · 3.6) ด้วยนาฬิกาจำลอง (ไม่รอเวลาจริง)
const cards = (n: number): HeadsCard[] => Array.from({ length: n }, (_, i) => ({ id: i + 1, nameTh: `นักเตะ ${i + 1}`, hint: null }));

function setup({ n = 10, seconds = 60 }: { n?: number; seconds?: number } = {}) {
  let t = 1_000_000;
  const engine = createHeadsEngine({ cards: cards(n), seconds, now: () => t });
  const advance = (ms: number) => void (t += ms);
  // ตั้งเครื่องตรงให้ตัวตรวจเอียงพร้อม (armed) แล้วค่อยทดสอบ
  const arm = () => engine.feedTilt(0);
  return { engine, advance, arm, now: () => t };
}

describe('headsup engine — answers (RM-19 3.5)', () => {
  it('tilt down = hit, tilt up = pass; a pass costs nothing (8 hits + 3 passes → score 8)', () => {
    const { engine, advance, arm } = setup({ n: 20 });
    for (let i = 0; i < 11; i++) {
      advance(1000);
      arm();
      engine.feedTilt(i < 8 ? -0.9 : 0.9);
    }
    expect(engine.get()).toMatchObject({ hits: 8, passes: 3, index: 11 });
    expect(engine.get().judged.filter((j) => j.result === 'hit')).toHaveLength(8);
  });

  it('buttons work alongside tilt; a tap answers the current card and the card advances at once', () => {
    const { engine, advance } = setup();
    advance(TAP_LOCK_MS);
    expect(engine.answer(0, 'hit', 'tap')).toBe(true);
    expect(engine.get()).toMatchObject({ index: 1, hits: 1, card: { id: 2 } });
  });

  it('one answer per card: tilt then tap on the same card counts once (and the reverse)', () => {
    const a = setup();
    a.arm();
    a.engine.feedTilt(-0.9); // เอียงตอบใบที่ 0
    expect(a.engine.answer(0, 'hit', 'tap')).toBe(false); // เลขการ์ดเก่า = ทิ้ง
    expect(a.engine.get()).toMatchObject({ index: 1, hits: 1 });

    const b = setup();
    b.advance(TAP_LOCK_MS);
    expect(b.engine.answer(0, 'pass', 'tap')).toBe(true);
    b.arm();
    b.engine.feedTilt(-0.9); // ตอบใบที่ 1 (ใบใหม่) — ไม่ใช่การนับซ้อนของใบที่ 0
    expect(b.engine.get()).toMatchObject({ index: 2, hits: 1, passes: 1 });
  });

  it('a stale answer bound to an old card number is dropped', () => {
    const { engine, advance } = setup();
    advance(TAP_LOCK_MS);
    engine.answer(0, 'hit', 'tap');
    advance(TAP_LOCK_MS);
    expect(engine.answer(0, 'pass', 'tap')).toBe(false);
    expect(engine.get()).toMatchObject({ index: 1, hits: 1, passes: 0 });
  });

  it('two quick taps count once; the tap lock is 300 ms after every card change (before and after)', () => {
    const { engine, advance } = setup();
    advance(TAP_LOCK_MS);
    expect(engine.answer(0, 'hit', 'tap')).toBe(true);
    expect(engine.answer(1, 'hit', 'tap')).toBe(false); // แตะซ้ำทันที
    advance(TAP_LOCK_MS - 1);
    expect(engine.answer(1, 'hit', 'tap')).toBe(false); // 299 ms ยังไม่รับ
    advance(1);
    expect(engine.answer(1, 'hit', 'tap')).toBe(true); // ครบ 300 ms
    expect(engine.get().hits).toBe(2);
  });

  it('the lock applies to taps only — tilt is not delayed by it', () => {
    const { engine, advance, arm } = setup();
    advance(TAP_LOCK_MS);
    engine.answer(0, 'hit', 'tap'); // แตะแล้วปลดตัวตรวจ
    arm(); // ตั้งตรงใหม่
    engine.feedTilt(0.9); // ทันทีหลังเปลี่ยนใบ (ยังไม่ครบ 300 ms) — การเอียงยังนับ
    expect(engine.get()).toMatchObject({ index: 2, hits: 1, passes: 1 });
  });

  it('after a tap the tilt detector is disarmed: a phone still tilted does not answer the next card until it is upright again', () => {
    const { engine, advance, arm } = setup();
    arm();
    expect(engine.get().armed).toBe(true);
    advance(TAP_LOCK_MS);
    engine.answer(0, 'hit', 'tap');
    expect(engine.get().armed).toBe(false);
    engine.feedTilt(-0.9); // เครื่องยังคว่ำ
    engine.feedTilt(-0.95);
    expect(engine.get()).toMatchObject({ index: 1, hits: 1 }); // ใบถัดไปไม่ถูกนับ
    engine.feedTilt(0); // ตั้งตรง
    expect(engine.get().armed).toBe(true);
    engine.feedTilt(0.9);
    expect(engine.get()).toMatchObject({ index: 2, passes: 1 });
  });

  it('a rejected tap (inside the lock) does not disarm the detector', () => {
    const { engine, advance, arm } = setup();
    advance(TAP_LOCK_MS);
    engine.answer(0, 'hit', 'tap');
    arm();
    engine.answer(1, 'hit', 'tap'); // ถูกทิ้ง (300 ms)
    expect(engine.get().armed).toBe(true);
  });

  it('the first card is not skipped by a phone that starts tilted: it must see an upright phone first', () => {
    const { engine } = setup();
    engine.feedTilt(0.9);
    engine.feedTilt(-0.9);
    expect(engine.get()).toMatchObject({ index: 0, hits: 0, passes: 0 });
  });
});

describe('headsup engine — answer flash (user decision 2026-12-12)', () => {
  const FLASH = 650;
  function withFlash() {
    let t = 1_000_000;
    const engine = createHeadsEngine({ cards: cards(10), seconds: 60, now: () => t, flashMs: FLASH });
    return { engine, advance: (ms: number) => void (t += ms) };
  }

  it('tilt is ignored while the flash hides the next name; it counts again once the name is visible and the phone was upright', () => {
    const { engine, advance } = withFlash();
    engine.feedTilt(0);
    engine.feedTilt(-0.9); // ก้ม = ถูก (ใบที่ 0)
    expect(engine.get()).toMatchObject({ index: 1, hits: 1 });
    advance(100);
    engine.feedTilt(0); // ยังอยู่ในแฟลช
    engine.feedTilt(0.9);
    expect(engine.get()).toMatchObject({ index: 1, passes: 0 });
    advance(FLASH);
    engine.feedTilt(0); // ตั้งตรงหลังแฟลช → พร้อม
    engine.feedTilt(0.9);
    expect(engine.get()).toMatchObject({ index: 2, passes: 1 });
  });

  it('taps are ignored for the whole flash too (not only the first 300 ms), then accepted', () => {
    const { engine, advance } = withFlash();
    advance(300);
    expect(engine.answer(0, 'hit', 'tap')).toBe(true);
    advance(400); // 400 ms หลังเปลี่ยนใบ: พ้น 300 แต่ยังอยู่ในแฟลช
    expect(engine.answer(1, 'hit', 'tap')).toBe(false);
    advance(FLASH - 400);
    expect(engine.answer(1, 'hit', 'tap')).toBe(true);
  });
});

describe('headsup engine — end of round', () => {
  it('time-up ends the round, accepts nothing, and the card still on screen does not count', () => {
    const { engine, advance, arm } = setup({ seconds: 30 });
    advance(TAP_LOCK_MS);
    engine.answer(0, 'hit', 'tap');
    advance(30_000 - TAP_LOCK_MS); // ถึง deadline พอดี
    arm();
    engine.feedTilt(-0.9);
    expect(engine.get()).toMatchObject({ status: 'ended', endReason: 'time', hits: 1, card: null });
    expect(engine.get().judged).toHaveLength(1); // ใบที่ค้างไม่นับ
    expect(engine.answer(engine.get().index, 'hit', 'tap')).toBe(false);
    engine.feedTilt(0);
    engine.feedTilt(0.9);
    expect(engine.get().passes).toBe(0);
  });

  it('an answer arriving after the deadline (before any tick) is rejected', () => {
    const { engine, advance } = setup({ seconds: 30 });
    advance(30_001);
    expect(engine.answer(0, 'hit', 'tap')).toBe(false);
    expect(engine.get()).toMatchObject({ status: 'ended', endReason: 'time', hits: 0 });
  });

  it('tick() ends the round at the deadline and notifies subscribers', () => {
    const { engine, advance } = setup({ seconds: 30 });
    const listener = jest.fn();
    engine.subscribe(listener);
    advance(29_999);
    engine.tick();
    expect(engine.get().status).toBe('playing');
    advance(1);
    engine.tick();
    expect(engine.get().status).toBe('ended');
    expect(listener).toHaveBeenCalled();
  });

  it('running out of cards ends the round before the time is up (reason: cards)', () => {
    const { engine, advance } = setup({ n: 2 });
    advance(TAP_LOCK_MS);
    engine.answer(0, 'hit', 'tap');
    advance(TAP_LOCK_MS);
    engine.answer(1, 'pass', 'tap');
    expect(engine.get()).toMatchObject({ status: 'ended', endReason: 'cards', hits: 1, passes: 1, card: null });
    expect(engine.get().judged.map((j) => j.result)).toEqual(['hit', 'pass']);
  });
});

describe('headsup engine — pause when the app is not active (RM-19 3.6 · UX-58)', () => {
  it('pausing stops the clock: play 20 s, pause 5 minutes, resume → 40 s left (of 60)', () => {
    const { engine, advance } = setup({ seconds: 60 });
    advance(20_000);
    engine.pause();
    expect(engine.get()).toMatchObject({ status: 'paused', remainingMs: 40_000 });
    advance(5 * 60_000);
    engine.tick();
    expect(engine.get().status).toBe('paused'); // เวลาไม่ลดระหว่างอยู่นอกแอป
    engine.resume();
    expect(engine.get().status).toBe('playing');
    expect(engine.get().deadline - 1_000_000 - 20_000 - 5 * 60_000).toBe(40_000);
    advance(39_999);
    engine.tick();
    expect(engine.get().status).toBe('playing');
    advance(1);
    engine.tick();
    expect(engine.get()).toMatchObject({ status: 'ended', endReason: 'time' });
  });

  it('answers made while paused do not count (tap and tilt)', () => {
    const { engine, advance, arm } = setup();
    arm();
    advance(1000);
    engine.pause();
    expect(engine.answer(0, 'hit', 'tap')).toBe(false);
    engine.feedTilt(0);
    engine.feedTilt(-0.9);
    expect(engine.get()).toMatchObject({ index: 0, hits: 0 });
  });

  it('after resuming, tilt counts only once the phone has been held upright again; taps wait 300 ms', () => {
    const { engine, advance, arm } = setup();
    arm();
    advance(1000);
    engine.pause();
    engine.resume();
    expect(engine.get().armed).toBe(false);
    engine.feedTilt(-0.9); // ยังไม่ตั้งตรง
    expect(engine.get().hits).toBe(0);
    expect(engine.answer(0, 'hit', 'tap')).toBe(false); // 300 ms หลังเล่นต่อ
    arm();
    engine.feedTilt(-0.9);
    expect(engine.get().hits).toBe(1);
  });

  it('pausing right at the deadline ends the round instead of pausing it', () => {
    const { engine, advance } = setup({ seconds: 30 });
    advance(30_000);
    engine.pause();
    expect(engine.get().status).toBe('ended');
  });

  it('pause/resume on an ended round is a no-op', () => {
    const { engine, advance } = setup({ seconds: 30 });
    advance(31_000);
    engine.tick();
    engine.pause();
    engine.resume();
    expect(engine.get().status).toBe('ended');
  });
});

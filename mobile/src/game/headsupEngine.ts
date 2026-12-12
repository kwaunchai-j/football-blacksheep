// กติกาในรอบของ "ทายนักเตะบนหัว" (RM-19 3.5 · 3.6 · UX-53 · UX-58) — ตรรกะล้วน ไม่มี React/เซ็นเซอร์/เวลาจริงในตัว (ฉีด `now` เข้ามา) เพื่อทดสอบด้วยนาฬิกาจำลองได้
// ไม่ใช่ตัวตัดสินรางวัล: server เป็นผู้ตัดสินว่า "เล่นจบ" จาก deckToken (MA-13) — ที่นี่แค่นับถูก/ข้ามเพื่อแสดงผล และไม่ส่งคะแนนให้ใคร
//
// กติกาที่ตรึงไว้:
// - ทุกใบรับคำตอบได้ครั้งเดียว จากปุ่มแตะหรือการเอียง — ทั้งสองทางเรียก `answer` ตัวเดียวที่ผูกกับเลขลำดับการ์ด (คำตอบที่มากับเลขเก่า = ทิ้ง) · ตอบแล้วการ์ดเลื่อนทันที
// - ตอบด้วยปุ่มแตะ = ปลดตัวตรวจการเอียง (disarm) — ต้องตั้งเครื่องตรงก่อนการเอียงจะนับใบถัดไป
// - ปุ่มแตะไม่รับ 300 ms หลังการ์ดเปลี่ยน (หลังเริ่มรอบและหลังเล่นต่อจากพักก็นับเป็นการเปลี่ยน)
// - ระหว่างแฟลชหลังตอบ (`flashMs`) ชื่อใบถัดไปยังไม่ขึ้นจอ → ทั้งปุ่มแตะและการเอียงไม่รับ: ตอบได้เฉพาะการ์ดที่เห็นชื่อแล้ว (ผู้ใช้ตัดสิน 2026-12-12)
// - หมดเวลา/การ์ดหมดชุด = จบ ไม่รับอะไรอีก · ใบที่ค้างบนจอตอนจบไม่นับ · ข้ามไม่หักแต้ม (คะแนน = จำนวนถูก)
// - พัก (AppState ไม่ active): เวลาหยุด ไม่รับคำตอบ · เล่นต่อ = นับต่อจากเวลาที่เหลือ + ปลดตัวตรวจการเอียง
import { createTiltDetector, type HeadsCard } from './headsup';

export const TAP_LOCK_MS = 300;
/** แฟลช ถูก/ข้าม หลังตอบ (ms) — ค่าเดียวกับที่จอใช้ซ่อนชื่อใบถัดไป · 650 ตามเว็บเดิม */
export const ANSWER_FLASH_MS = 650;

export type CardResult = 'hit' | 'pass';
export type AnswerSource = 'tap' | 'tilt';
export type EndReason = 'time' | 'cards';
export type JudgedCard = { card: HeadsCard; result: CardResult };

export type EngineState = {
  status: 'playing' | 'paused' | 'ended';
  endReason: EndReason | null;
  /** เลขลำดับการ์ดปัจจุบัน (0-based) — จอส่งเลขนี้กลับมากับปุ่มแตะ */
  index: number;
  /** การ์ดที่อยู่บนจอ — null เมื่อจบ */
  card: HeadsCard | null;
  judged: readonly JudgedCard[];
  hits: number;
  passes: number;
  totalMs: number;
  /** เวลา (ms epoch) ที่หมด — ใช้ได้เมื่อ status = 'playing' */
  deadline: number;
  /** เวลาที่เหลือตอนพัก — ใช้ได้เมื่อ status = 'paused' */
  remainingMs: number;
  /** เวลา (ms epoch) ที่ปุ่มแตะเริ่มรับได้ */
  tapOpenAt: number;
  /** เวลา (ms epoch) ที่ชื่อการ์ดใบนี้ขึ้นจอ (พ้นแฟลช) — ก่อนนี้ทั้งแตะและเอียงไม่รับ */
  visibleAt: number;
  /** ตัวตรวจการเอียงพร้อมนับแล้วหรือยัง (false = ต้องตั้งเครื่องตรงก่อน) */
  armed: boolean;
  /** นับครั้งที่ตอบ — จอใช้เป็น key ของแฟลช ถูก/ข้าม */
  answerSeq: number;
  lastResult: CardResult | null;
};

export type HeadsEngine = {
  get(): EngineState;
  subscribe(listener: () => void): () => void;
  /** คืน true ถ้านับ · false ถ้าทิ้ง (เลขการ์ดเก่า · ปุ่มยังไม่รับ · พัก · จบแล้ว) */
  answer(cardIndex: number, result: CardResult, source: AnswerSource): boolean;
  feedTilt(upness: number | null | undefined): void;
  pause(): void;
  resume(): void;
  /** เรียกเป็นระยะ (เช่น ทุก 100 ms) — ถึงเวลาแล้วจบรอบ */
  tick(): void;
};

export function createHeadsEngine({ cards, seconds, now = Date.now, flashMs = 0 }: { cards: readonly HeadsCard[]; seconds: number; now?: () => number; flashMs?: number }): HeadsEngine {
  const totalMs = seconds * 1000;
  const start = now();
  let state: EngineState = {
    status: cards.length > 0 ? 'playing' : 'ended',
    endReason: cards.length > 0 ? null : 'cards',
    index: 0,
    card: cards[0] ?? null,
    judged: [],
    hits: 0,
    passes: 0,
    totalMs,
    deadline: start + totalMs,
    remainingMs: totalMs,
    tapOpenAt: start + TAP_LOCK_MS,
    visibleAt: start,
    armed: false,
    answerSeq: 0,
    lastResult: null,
  };
  const listeners = new Set<() => void>();
  const set = (patch: Partial<EngineState>) => {
    state = { ...state, ...patch };
    for (const l of [...listeners]) l();
  };

  const detector = createTiltDetector({
    onHit: () => void answer(state.index, 'hit', 'tilt'),
    onPass: () => void answer(state.index, 'pass', 'tilt'),
  });
  const syncArmed = () => {
    const armed = detector.isArmed();
    if (armed !== state.armed) set({ armed });
  };

  function tick() {
    if (state.status === 'playing' && now() >= state.deadline) {
      detector.disarm();
      // ใบที่ค้างอยู่ไม่นับ (B-907) — ไม่เพิ่มลง judged
      set({ status: 'ended', endReason: 'time', card: null, remainingMs: 0, armed: false });
    }
  }

  function answer(cardIndex: number, result: CardResult, source: AnswerSource): boolean {
    tick(); // หมดเวลาแล้วต้องไม่รับ แม้ interval ยังไม่ทันเดิน
    if (state.status !== 'playing' || state.card === null) return false;
    if (cardIndex !== state.index) return false;
    const t = now();
    if (t < state.visibleAt) return false; // ชื่อใบนี้ยังไม่ขึ้นจอ (แฟลชของใบก่อน)
    if (source === 'tap' && t < state.tapOpenAt) return false;
    if (source === 'tap') detector.disarm();

    const judged = [...state.judged, { card: state.card, result }];
    const nextIndex = state.index + 1;
    const nextCard = cards[nextIndex] ?? null;
    const common = {
      judged,
      hits: state.hits + (result === 'hit' ? 1 : 0),
      passes: state.passes + (result === 'pass' ? 1 : 0),
      answerSeq: state.answerSeq + 1,
      lastResult: result,
      armed: detector.isArmed(),
    };
    if (nextCard === null) {
      detector.disarm();
      set({ ...common, index: nextIndex, card: null, status: 'ended', endReason: 'cards', remainingMs: Math.max(0, state.deadline - t), armed: false });
    } else {
      set({ ...common, index: nextIndex, card: nextCard, tapOpenAt: t + TAP_LOCK_MS, visibleAt: t + flashMs });
    }
    return true;
  }

  return {
    get: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    answer,
    feedTilt(upness) {
      tick();
      if (state.status !== 'playing') return;
      if (now() < state.visibleAt) return; // ระหว่างแฟลช การเอียงไม่รับ
      detector.feed(upness);
      syncArmed();
    },
    pause() {
      tick();
      if (state.status !== 'playing') return;
      detector.disarm();
      set({ status: 'paused', remainingMs: Math.max(0, state.deadline - now()), armed: false });
    },
    resume() {
      if (state.status !== 'paused') return;
      const t = now();
      detector.disarm();
      set({ status: 'playing', deadline: t + state.remainingMs, tapOpenAt: t + TAP_LOCK_MS, visibleAt: t, armed: false });
    },
    tick,
  };
}

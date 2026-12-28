// คนที่ผู้เล่นบล็อกไว้ในห้อง (F-18 · design.md BL-4) — ส่วนของ state ที่ store ใช้ + กติกาซ่อนชื่อ (ฟังก์ชันล้วน)
//
// server ส่ง `blockedPlayers { pids }` เฉพาะ socket ของเรา **หลัง** event ที่มีชื่อ (roomJoined · playerListUpdate · rejoined)
// จึงมีช่วงที่รู้ชื่อแล้วแต่ยังไม่รู้ว่าต้องซ่อนไหม — ระหว่างนั้นห้ามวาดชื่อ (`pendingSeats`)
// แต่ละชุดใน pendingSeats คู่กับ `blockedPlayers` หนึ่งครั้ง (server ส่งตามลำดับ) · ไม่มาภายใน BLOCK_WAIT_MS (server รุ่นเก่า) = เลิกรอ ห้องต้องไม่ค้าง
export const HIDDEN_NAME = 'ผู้เล่นที่คุณบล็อก';
/** รอ `blockedPlayers` นานสุดเท่านี้ก่อนแสดงชื่อ — ปกติ server ส่งตามมาในเสี้ยววินาที */
export const BLOCK_WAIT_MS = 3000;

export type BlockState = {
  blockedPids: string[];
  /** ชื่อของคนที่บล็อก (รวมคนที่ออกจากห้องไปแล้ว แต่ยังอยู่ในตารางคะแนน) */
  blockedNames: string[];
  pendingSeats: string[][];
  /** true = รอครบเวลาแล้วไม่มีคำตอบ — คนที่เข้ามาทีหลังไม่ต้องรอ จนกว่า server จะส่งมาอีก */
  blockWaitGaveUp: boolean;
};

export const NO_BLOCKS: BlockState = { blockedPids: [], blockedNames: [], pendingSeats: [], blockWaitGaveUp: false };

type Seat = { id: string; nickname: string };

/** คนใหม่ในห้อง = ชุดที่ต้องรอคำตอบ · always = ลงชุดแม้ว่าง (ตอนเข้าห้อง server ส่งคำตอบหนึ่งครั้งเสมอ) */
export function awaitSeats(state: BlockState, seats: Seat[], known: ReadonlySet<string>, self: string | null, always = false): string[][] {
  if (state.blockWaitGaveUp) return state.pendingSeats;
  const fresh = seats.map((s) => s.id).filter((id) => id !== self && !known.has(id));
  return fresh.length > 0 || always ? [...state.pendingSeats, fresh] : state.pendingSeats;
}

/**
 * `seats` = คนในห้อง + คนที่ออกไปแล้วแต่ยังมีคำใบ้ค้างอยู่ (server ส่ง pid ของเขามาด้วย)
 * `nicknames` (ถ้า server ส่ง) = ชื่อของทุกที่นั่งใน pids รวมคนที่ออกแล้ว — รายการครบ จึงแทนที่ของเดิมทั้งชุด
 */
export function applyBlocked(state: BlockState, seats: Seat[], pids: string[], nicknames?: string[]): BlockState {
  const present = new Set(seats.map((s) => s.nickname));
  const blockedPids = new Set(pids);
  const seated = seats.filter((s) => blockedPids.has(s.id)).map((s) => s.nickname);
  return {
    blockedPids: pids,
    blockedNames: [...new Set([...(nicknames ?? state.blockedNames.filter((n) => !present.has(n))), ...seated])],
    pendingSeats: state.pendingSeats.slice(1).map((batch) => batch.filter((id) => !blockedPids.has(id))),
    blockWaitGaveUp: false,
  };
}

export const isAwaiting = (state: BlockState) => state.pendingSeats.some((batch) => batch.length > 0);

export type NameStatus = { status: 'visible' | 'pending' } | { status: 'blocked'; label: string };

/**
 * ผู้เล่นคนนี้ต้องแสดงอย่างไร — ระบุด้วย pid ถ้ามี ไม่งั้นด้วยชื่อ (ชื่อในห้องไม่ซ้ำกัน)
 * ซ่อนตั้งแต่ 2 คนขึ้นไปต่อเลข (1) (2) ตามลำดับในห้อง เพื่อให้แยกกันออกตอนโหวต (UX-67)
 */
export function nameStatus(state: BlockState & { players: Seat[]; pid: string | null }, pid: string | null | undefined, nickname: string): NameStatus {
  const id = pid ?? state.players.find((p) => p.nickname === nickname)?.id;
  if (id && id === state.pid) return { status: 'visible' };
  const isBlocked = (seatId: string | undefined, name: string) => (seatId !== undefined && state.blockedPids.includes(seatId)) || state.blockedNames.includes(name);
  if (isBlocked(id, nickname)) {
    const present = state.players.filter((p) => isBlocked(p.id, p.nickname)).map((p) => p.nickname);
    const hidden = [...present, ...state.blockedNames.filter((n) => !state.players.some((p) => p.nickname === n))];
    const index = hidden.indexOf(nickname);
    return { status: 'blocked', label: hidden.length > 1 && index >= 0 ? `${HIDDEN_NAME} (${index + 1})` : HIDDEN_NAME };
  }
  if (id && state.pendingSeats.some((batch) => batch.includes(id))) return { status: 'pending' };
  return { status: 'visible' };
}

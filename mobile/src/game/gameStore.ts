// สถานะห้อง/เกมฝั่งแอป (T-2101 · MA-6 · MA-13) — ย้ายพฤติกรรมของ client/src/GameContext.jsx มาเป็น store ธรรมดา (ไม่ใช่ React) ผูกกับ `services.socket`
//
// **ไม่มี logic ตัดสินเกม/เหรียญที่นี่ (MA-13)** — สถานะทุกอย่างมาจาก event ของ server เท่านั้น · สิ่งที่คำนวณเองมีแค่ "เวลาหมดอายุของนาฬิกานับถอยหลัง" (deadline = เวลาที่ได้รับ event + timeout ที่ server บอก)
// ซึ่งเป็นแค่ UI · ชื่อ event ตรงกับ server/src/realtime/events.js
//
// ชื่อในห้องเป็นของ server (PN-12): สมาชิก = public_name · guest = guest<เลข> · แอปไม่ส่ง nickname ไปกับ createRoom/joinRoom
// จอจริงของเฟสเล่นเกม (clue/voting/result/question/quiz-*/whoami-*) เป็นของชุดถัดไป — ที่นี่เก็บ payload ของแต่ละเฟสไว้ให้ครบและ route ตามสถานะแล้ว
import type { AvatarInfo } from '../api/auth';
import type { SessionStore } from '../auth/session';
import type { SocketManager } from '../realtime/socket';
import { applyBlocked, awaitSeats, BLOCK_WAIT_MS, isAwaiting, NO_BLOCKS, nameStatus, type BlockState } from './blockState';
import { CREATE_ROOM_OPTIONS } from './roomOptions';
import type { RoomSessionStore } from './roomSession';

export type GameMode = 'blacksheep' | 'quiz' | 'whoami';
export type Screen =
  | 'home'
  | 'queue'
  | 'lobby'
  | 'clue'
  | 'voting'
  | 'result'
  | 'question'
  | 'quizReveal'
  | 'quizFinished'
  | 'whoamiTurn'
  | 'whoamiReveal';

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 12;
export const ROOM_CODE_LENGTH = 5;
/** กดเริ่มเกมแล้วไม่มีอะไรเกิดภายในเวลานี้ → ซิงก์สถานะจริงจาก server เอง (B-1304) */
export const START_ROUND_GUARD_MS = 5000;
/** สร้าง/เข้าห้องแล้ว server เงียบเกินเวลานี้ → เลิกรอและบอกผู้เล่น (ไม่ค้างปุ่มหมุนตลอด) */
export const REQUEST_TIMEOUT_MS = 10000;
/** กด "ลองใหม่" บนจอที่ข้อมูลหายรัว ๆ = ขอสถานะห้องครั้งเดียวในช่วงนี้ */
export const RESYNC_HOLD_MS = 2000;

export type RoomPlayer = { id: string; nickname: string; isHost: boolean; connected: boolean; avatar: AvatarInfo };
export type QueueStatus = { waiting: number; needed: number; position: number; entryCoins: number };
export type NoticeKind = 'error' | 'warning' | 'info' | 'success';
export type Notice = { id: number; kind: NoticeKind; text: string };

// payload ของแต่ละเฟสมาจาก server ตรง ๆ (server/src/realtime/payloads.js) — ชุดจอเล่นเกมจะกำหนดรูปที่ใช้จริงเอง
export type Payload = Record<string, any>;

/** คำใบ้ของผู้เล่นหนึ่งคน (server เซ็นเซอร์ค่าดิบแล้ว — MD-2) · skipped = ข้ามตา */
export type ClueEntry = { id: string; nickname: string; clue: string; skipped: boolean };
/** แถวคะแนนสะสมในห้อง (ชื่อเป็น public_name/guest<เลข> ที่ server กำหนด) */
export type ScoreRow = { nickname: string; points: number; avatar?: AvatarInfo };

export type ClueState = {
  category: string;
  yourWord: string;
  /** ลำดับตาใบ้ (ชื่อ) — มากับ gameStarted เท่านั้น · หลัง rejoin เป็น null (server ไม่ส่งใน rejoined) */
  turnOrder: string[] | null;
  clues: ClueEntry[];
  currentTurnNickname: string;
  currentTurnId: string;
  isYourTurn: boolean;
  roundNumber: number;
  roundsRequired: number;
  deadline: number;
};
export type VotingState = {
  clues: ClueEntry[];
  players: RoomPlayer[];
  votesIn: number;
  totalPlayers: number;
  hasVoted: boolean;
  /** เวลาโหวต (review.md #130) — มีทั้งคู่เมื่อ server ส่ง `voteTimeoutMs` · ไม่มี = ไม่แสดงตัวนับ · หมดเวลาแอปไม่ส่งอะไร server สรุปเอง */
  deadline?: number;
  voteTimeoutMs?: number;
};
export type ReadyState = {
  readyCount: number;
  totalPlayers: number;
  alreadyReady: boolean;
  deadline: number;
  readyTimeoutMs: number;
  /** กดพร้อมจากเครื่องนี้และ server ยังไม่ปฏิเสธ — ถ้าถูกปฏิเสธต้องปลดปุ่ม (review.md #142) */
  sentHere?: boolean;
};
export type QuizState = {
  questionIndex: number;
  totalQuestions: number;
  question: string;
  choices: Record<string, string>;
  category: string;
  timeoutMs: number;
  deadline: number;
  myAnswer: string | null;
  answersIn: number;
  totalPlayers: number;
};

export type RoundState = {
  clue: ClueState | null;
  voting: VotingState | null;
  votedFor: string | null;
  result: (Payload & ReadyState) | null;
  quiz: QuizState | null;
  quizReveal: Payload | null;
  /** คะแนนของเกมนี้ + ผู้ชนะที่ server ตัดสิน (เสมอ = หลายแถว · ไม่มีใครได้แต้ม = []) · server เก่าไม่ส่ง winners = undefined */
  quizFinal: { scoreboard: ScoreRow[]; winners?: ScoreRow[] } | null;
  whoami: Payload | null;
  whoamiReveal: (Payload & ReadyState) | null;
};

export type GameState = RoundState & BlockState & {
  /** pid ที่กดบล็อกแล้วรอ server ตอบ */
  blocking: string | null;
  /** id ของเครื่องนี้ในห้อง (MA-6) — null จนกว่าจะอ่านจากที่เก็บเสร็จ */
  pid: string | null;
  connected: boolean;
  screen: Screen;
  code: string | null;
  mode: GameMode | null;
  difficulty: string;
  /** จำนวนรอบใบ้ที่หัวห้องตั้ง · null = ไม่รู้ (เปิดแอปใหม่กลางรอบโดยไม่มีค่าที่เก็บไว้) → ห้องรอไม่แสดง */
  clueRoundsSetting: number | null;
  /** เวลาต่อตาใบ้ที่ server บอกตอนเริ่มรอบ (ใช้คำนวณ deadline ของตาถัดไป) */
  turnTimeoutMs: number;
  isHost: boolean;
  players: RoomPlayer[];
  /** เพดานคนของห้องตามที่ server บอก (ห้องที่สร้างจากเว็บสูงกว่า 12) */
  maxPlayers: number;
  myNickname: string | null;
  queue: QueueStatus | null;
  /** กำลังรอ server ตอบการสร้าง/เข้าห้อง */
  pending: 'create' | 'join' | null;
  notice: Notice | null;
  /**
   * กรอบ beta ที่ server เพิ่งแจกครั้งแรก (event `betaFrameGranted` · T-2723 · UX-59) — **ถือไว้จนจอผลเกมนำไปแสดง** ไม่ว่า event จะมาก่อนหรือหลังจอผล
   * ไม่อยู่ใน CLEARED_ROUND (ROUND_RESULT / QUIZ_FINISHED ต้องไม่ล้าง) · หมดอายุเมื่อเกมถัดไป/กลับห้องรอ/ออกห้อง/ห้องใหม่ · ไม่ได้ event = null = ไม่มีแถบ
   */
  betaGrant: { frameCode: string } | null;
};

const CLEARED_ROUND: RoundState = {
  clue: null,
  voting: null,
  votedFor: null,
  result: null,
  quiz: null,
  quizReveal: null,
  quizFinal: null,
  whoami: null,
  whoamiReveal: null,
};

export const initialGameState: GameState = {
  ...CLEARED_ROUND,
  ...NO_BLOCKS,
  blocking: null,
  pid: null,
  connected: false,
  screen: 'home',
  code: null,
  mode: null,
  difficulty: 'standard',
  clueRoundsSetting: null,
  turnTimeoutMs: 30000,
  isHost: false,
  players: [],
  maxPlayers: MAX_PLAYERS,
  myNickname: null,
  queue: null,
  pending: null,
  notice: null,
  betaGrant: null,
};

/** จอผลของเกมห้องที่แสดงแถบได้ (UX-59: `result` ของแกะดำ · `quiz-finished` ของทายคำถาม) */
export const BETA_BANNER_SCREENS: readonly Screen[] = ['result', 'quizFinished'];

// ---------- reducer ----------

type Action =
  | { type: 'SET_PID'; pid: string }
  | { type: 'SET_CONNECTED'; connected: boolean }
  | { type: 'SET_NICKNAME'; nickname: string }
  | { type: 'PENDING'; pending: 'create' | 'join' | null }
  | { type: 'NOTICE'; notice: Notice | null }
  | { type: 'BETA_FRAME_GRANTED'; frameCode: string }
  | { type: 'ROOM_ENTERED'; data: Payload }
  | { type: 'PLAYER_LIST_UPDATE'; players: RoomPlayer[] }
  | { type: 'BACK_TO_LOBBY'; players: RoomPlayer[] }
  | { type: 'ROUND_ABORTED' }
  | { type: 'REJOINED'; data: Payload; at: number }
  | { type: 'RESET' }
  | { type: 'BLOCKING'; pid: string | null }
  | { type: 'BLOCKED_PLAYERS'; pids: string[]; nicknames?: string[] }
  | { type: 'BLOCKED_ONE'; pid: string }
  | { type: 'BLOCK_WAIT_EXPIRED' }
  | { type: 'QUEUE_JOINED' }
  | { type: 'QUEUE_UPDATE'; status: QueueStatus }
  | { type: 'QUEUE_LEFT' }
  | { type: 'GAME_STARTED'; data: Payload; at: number }
  | { type: 'CLUE_SUBMITTED'; data: Payload; at: number }
  | { type: 'CLUE_PHASE_COMPLETE'; data: Payload; at: number }
  | { type: 'VOTE_PROGRESS'; data: Payload }
  | { type: 'VOTE_CAST_LOCAL'; targetId: string }
  | { type: 'VOTING_INCONCLUSIVE'; data: Payload; at: number }
  | { type: 'ROUND_RESULT'; data: Payload; at: number }
  | { type: 'READY_PROGRESS'; readyCount: number; totalPlayers: number }
  | { type: 'READY_LOCAL' }
  | { type: 'SEND_REJECTED' }
  | { type: 'VOTE_RETURNED' }
  | { type: 'SET_CLUE_ROUNDS'; rounds: number }
  | { type: 'QUIZ_QUESTION'; data: Payload; at: number }
  | { type: 'ANSWER_PROGRESS'; answersIn: number; totalPlayers: number }
  | { type: 'ANSWER_LOCAL'; choice: string }
  | { type: 'QUIZ_REVEAL'; data: Payload }
  | { type: 'QUIZ_FINISHED'; scoreboard: ScoreRow[]; winners?: ScoreRow[] }
  | { type: 'WHOAMI_STARTED'; data: Payload; at: number }
  | { type: 'WHOAMI_TURN_UPDATE'; data: Payload; at: number }
  | { type: 'WHOAMI_REVEAL'; data: Payload; at: number };

function clueTurn(data: Payload, at: number, turnTimeoutMs: number, pid: string | null): Partial<ClueState> {
  return {
    clues: data.clues,
    currentTurnNickname: data.currentTurnNickname,
    currentTurnId: data.currentTurnId,
    isYourTurn: data.currentTurnId === pid,
    roundNumber: data.clueRoundNumber,
    roundsRequired: data.clueRoundsRequired,
    deadline: at + turnTimeoutMs,
  };
}

const whoamiBase = (d: Payload) => ({
  currentTurnId: d.currentTurnId,
  currentTurnNickname: d.currentTurnNickname,
  nextTargetId: d.nextTargetId,
  nextTargetNickname: d.nextTargetNickname,
  pendingQuestion: d.pendingQuestion,
  questionLog: d.questionLog,
  finishedPids: d.finishedPids,
  turnsTaken: d.turnsTaken,
});

const ready = (d: Payload, at: number, total: number): ReadyState => ({
  readyCount: d.readyCount ?? 0,
  totalPlayers: d.totalPlayers ?? total,
  alreadyReady: d.alreadyReady ?? false,
  deadline: at + remaining(d, d.readyTimeoutMs ?? 0),
  readyTimeoutMs: d.readyTimeoutMs ?? 0,
});

// เวลาที่เหลือของช่วงปัจจุบัน (review.md #135) — `remainingMs` มากับ `rejoined` เท่านั้น · ไม่มี = ใช้เวลาเต็ม (server เก่า/เฟสเพิ่งเริ่ม)
// ค่าเต็มยังเป็นความยาวของวงนับ จึงไม่ให้ deadline ยาวกว่าค่าเต็ม
const remaining = (d: Payload, fullMs: number): number =>
  typeof d.remainingMs === 'number' && d.remainingMs >= 0 ? Math.min(d.remainingMs, fullMs) : fullMs;

const rows = (value: unknown): ScoreRow[] | undefined => (Array.isArray(value) ? (value as ScoreRow[]) : undefined);

// โหวตไม่ได้ข้อสรุปครบตามจำนวนในรอบเดียว = แกะดำชนะ (requirement GR-6) — บอกว่าเหลือโอกาสโหวตอีกกี่ครั้ง
// ไม่มีฟิลด์ (server รุ่นก่อน) หรือค่าใช้ไม่ได้ = ข้อความเดิม
export const INCONCLUSIVE_MESSAGE = 'โหวตไม่ชี้ขาด ไปให้คำใบ้กันต่ออีกรอบ';
export function inconclusiveNotice(data: Payload): string {
  const { inconclusiveCount: count, inconclusiveLimit: limit } = data;
  if (typeof count !== 'number' || typeof limit !== 'number' || limit <= count) return INCONCLUSIVE_MESSAGE;
  return `${INCONCLUSIVE_MESSAGE} · โหวตได้อีก ${limit - count} ครั้ง ถ้าไม่ได้ข้อสรุปครบ ${limit} ครั้ง แกะดำชนะ`;
}

// ส่วนของจอใบ้ที่ไม่เปลี่ยนตามตา — เก็บระหว่างโหวต · ข้อมูลของตาถัดไปมากับ votingInconclusive
// ไม่ส่งมา (server รุ่นเก่า) = null แล้วจอใบ้ไม่แสดงแถบลำดับตา
const turnOrderOf = (d: Payload): string[] | null => (Array.isArray(d.turnOrder) ? d.turnOrder : null);

function clueBeforeVote(d: Payload): ClueState | null {
  if (typeof d.category !== 'string' || typeof d.yourWord !== 'string') return null;
  return {
    category: d.category,
    yourWord: d.yourWord,
    turnOrder: turnOrderOf(d),
    clues: d.clues,
    currentTurnNickname: '',
    currentTurnId: '',
    isYourTurn: false,
    roundNumber: 0,
    roundsRequired: d.clueRoundsRequired ?? 0,
    deadline: 0,
  };
}

const voteClock = (d: Payload, at: number): Pick<VotingState, 'deadline' | 'voteTimeoutMs'> =>
  typeof d.voteTimeoutMs === 'number' && d.voteTimeoutMs > 0
    ? { voteTimeoutMs: d.voteTimeoutMs, deadline: at + remaining(d, d.voteTimeoutMs) }
    : {};

// ไม่ส่งมา (server รุ่นเก่า) = เพดานเดิม
const roomCap = (d: Payload): number => (typeof d.maxPlayers === 'number' ? d.maxPlayers : MAX_PLAYERS);

// ห้องเปลี่ยนเฟส → จอที่ตรงกับ status ที่ server ส่งมาตอน rejoin (rejoinPayload ใน server/src/realtime/payloads.js)
function rejoined(state: GameState, data: Payload, at: number): GameState {
  const base: GameState = {
    ...state,
    code: data.code,
    mode: data.mode,
    difficulty: data.difficulty || 'standard',
    // ช่วงใบ้/โหวต server ส่งจำนวนรอบของรอบนี้ (ถูกเพิ่มหลังโหวตไม่ชี้ขาด) ไม่ใช่ค่าที่หัวห้องตั้ง — คงค่าที่รู้อยู่
    clueRoundsSetting: data.status === 'clue' || data.status === 'voting' ? state.clueRoundsSetting : (data.clueRoundsRequired ?? state.clueRoundsSetting),
    isHost: data.isHost,
    players: data.players,
    maxPlayers: roomCap(data),
    queue: null,
    pending: null,
    blocking: null,
    pendingSeats: awaitNew(state, data.players),
  };
  switch (data.status) {
    case 'lobby':
      return { ...base, ...CLEARED_ROUND, screen: 'lobby' };
    case 'clue':
      return {
        ...base,
        ...CLEARED_ROUND,
        screen: 'clue',
        turnTimeoutMs: data.turnTimeoutMs,
        clue: {
          category: data.category,
          yourWord: data.yourWord,
          turnOrder: turnOrderOf(data),
          ...clueTurn(data, at, data.turnTimeoutMs, state.pid),
          deadline: at + remaining(data, data.turnTimeoutMs),
          isYourTurn: data.isYourTurn,
        } as ClueState,
      };
    case 'voting':
      return {
        ...base,
        ...CLEARED_ROUND,
        screen: 'voting',
        turnTimeoutMs: data.turnTimeoutMs ?? state.turnTimeoutMs,
        // โหวตไม่ชี้ขาดแล้วกลับไปใบ้ต่อ ต้องมีคำของเรา (review.md #140) — server เก่าไม่ส่ง = null แล้วจอใบ้ขอสถานะห้องเอง
        clue: clueBeforeVote(data),
        votedFor: data.hasVoted ? 'unknown' : null,
        voting: {
          clues: data.clues,
          players: data.players,
          votesIn: data.votesIn,
          totalPlayers: data.totalPlayers,
          hasVoted: data.hasVoted,
          ...voteClock(data, at),
        },
      };
    case 'reveal':
      return data.result
        ? { ...base, ...CLEARED_ROUND, screen: 'result', result: { ...data.result, ...ready(data, at, data.players.length) } }
        : { ...base, ...CLEARED_ROUND, screen: 'lobby' };
    case 'question':
      return {
        ...base,
        ...CLEARED_ROUND,
        screen: 'question',
        quiz: {
          questionIndex: data.questionIndex,
          totalQuestions: data.totalQuestions,
          question: data.question,
          choices: data.choices,
          category: data.category,
          timeoutMs: data.timeoutMs,
          deadline: at + remaining(data, data.timeoutMs),
          myAnswer: data.hasAnswered ? 'unknown' : null,
          answersIn: 0,
          totalPlayers: data.players.length,
        },
      };
    case 'question_reveal':
      return { ...base, ...CLEARED_ROUND, screen: 'quizReveal', quizReveal: data.reveal };
    case 'quiz_over':
      return { ...base, ...CLEARED_ROUND, screen: 'quizFinished', quizFinal: { scoreboard: data.scoreboard, winners: rows(data.winners) } };
    case 'whoami_turn':
      return {
        ...base,
        ...CLEARED_ROUND,
        screen: 'whoamiTurn',
        whoami: {
          others: data.others,
          entityChoices: data.entityChoices,
          ...whoamiBase(data),
          maxTurns: data.maxTurns,
          turnTimeoutMs: data.turnTimeoutMs,
          deadline: at + remaining(data, data.turnTimeoutMs),
          turnSeq: 1,
        },
      };
    case 'whoami_reveal':
      return { ...base, ...CLEARED_ROUND, screen: 'whoamiReveal', whoamiReveal: { ...data.result, ...ready(data, at, data.players.length) } };
    default:
      // 'starting' หรือสถานะที่แอปไม่รู้จัก — อยู่ห้องรอไว้ก่อน แล้วรอ event ถัดไปของ server
      return { ...base, ...CLEARED_ROUND, screen: 'lobby' };
  }
}

// คนที่เพิ่งเห็นในรายชื่อต้องรอ `blockedPlayers` ก่อนวาดชื่อ
const awaitNew = (state: GameState, players: RoomPlayer[], always = false) =>
  awaitSeats(state, players, new Set(state.players.map((p) => p.id)), state.pid, always);

export function reduce(state: GameState, action: Action): GameState {
  switch (action.type) {
    case 'BLOCKING':
      return state.blocking === action.pid ? state : { ...state, blocking: action.pid };
    case 'BLOCKED_PLAYERS': {
      // คนที่ออกไปแล้วยังมีคำใบ้ (พร้อมชื่อ) ค้างอยู่ — ใช้จับคู่ pid กับชื่อ ให้ตารางคะแนนซ่อนตามไปด้วย
      const clues = [...(state.clue?.clues ?? []), ...(state.voting?.clues ?? [])];
      const gone = clues.filter((c) => !state.players.some((p) => p.id === c.id));
      return { ...state, ...applyBlocked(state, [...state.players, ...gone], action.pids, action.nicknames) };
    }
    // server ยืนยันการบล็อกแล้ว — ซ่อนทันที ไม่รอรายการชุดใหม่
    case 'BLOCKED_ONE': {
      const name = state.players.find((p) => p.id === action.pid)?.nickname;
      return {
        ...state,
        blocking: null,
        blockedPids: state.blockedPids.includes(action.pid) ? state.blockedPids : [...state.blockedPids, action.pid],
        blockedNames: name && !state.blockedNames.includes(name) ? [...state.blockedNames, name] : state.blockedNames,
      };
    }
    case 'BLOCK_WAIT_EXPIRED':
      return { ...state, pendingSeats: [], blockWaitGaveUp: true };
    case 'SET_PID':
      return { ...state, pid: action.pid };
    case 'SET_CONNECTED':
      return { ...state, connected: action.connected };
    case 'SET_NICKNAME':
      return { ...state, myNickname: action.nickname };
    case 'SET_CLUE_ROUNDS':
      return { ...state, clueRoundsSetting: action.rounds };
    // คนที่เราโหวตออกจากห้อง server คืนสิทธิ์ (review.md #141) · เวลาโหวตเดินต่อ
    case 'VOTE_RETURNED':
      return state.voting ? { ...state, votedFor: null, voting: { ...state.voting, hasVoted: false } } : state;
    case 'PENDING':
      return { ...state, pending: action.pending };
    case 'NOTICE':
      return { ...state, notice: action.notice };
    case 'BETA_FRAME_GRANTED':
      return { ...state, betaGrant: { frameCode: action.frameCode } };

    // roomCreated / roomJoined / matchFound ใช้รูปเดียวกัน (matchFound พาเข้าห้องเอง แล้วเกมเริ่มตามมา)
    case 'ROOM_ENTERED':
      return {
        ...state,
        ...CLEARED_ROUND,
        ...NO_BLOCKS,
        blocking: null,
        pendingSeats: awaitSeats(NO_BLOCKS, action.data.players, new Set(), state.pid, true),
        betaGrant: null,
        screen: 'lobby',
        pending: null,
        queue: null,
        code: action.data.code,
        mode: action.data.mode,
        difficulty: action.data.difficulty || 'standard',
        clueRoundsSetting: action.data.clueRoundsRequired ?? state.clueRoundsSetting,
        isHost: Boolean(action.data.isHost),
        players: action.data.players,
        maxPlayers: roomCap(action.data),
        myNickname: action.data.nickname ?? state.myNickname,
      };

    case 'PLAYER_LIST_UPDATE': {
      const me = action.players.find((p) => p.id === state.pid);
      // คนที่ออกจากห้องไปแล้วหายจากรายชื่อโหวตทันที (review.md #142) · คนที่หลุดชั่วคราวยังอยู่ในรายชื่อที่ server ส่ง จึงยังโหวตได้
      const seated = new Set(action.players.map((p) => p.id));
      const voting = state.voting ? { ...state.voting, players: state.voting.players.filter((p) => seated.has(p.id)) } : null;
      return { ...state, voting, players: action.players, pendingSeats: awaitNew(state, action.players), isHost: me ? me.isHost : state.isHost };
    }
    case 'BACK_TO_LOBBY': {
      const me = action.players.find((p) => p.id === state.pid);
      return { ...state, ...CLEARED_ROUND, betaGrant: null, screen: 'lobby', players: action.players, pendingSeats: awaitNew(state, action.players), isHost: me ? me.isHost : state.isHost };
    }
    case 'ROUND_ABORTED':
      return { ...state, ...CLEARED_ROUND, betaGrant: null, screen: 'lobby' };
    case 'REJOINED': {
      const next = rejoined(state, action.data, action.at);
      // ต่อใหม่ไม่แสดงซ้ำ: ถือกรอบไว้เฉพาะเมื่อยังอยู่จอผลเดิม (เดิมก็ยังเป็นแถบเดียวกัน) · ไปจอไหนอื่น = ทิ้ง
      const keep = next.screen === state.screen && BETA_BANNER_SCREENS.includes(next.screen);
      return keep ? next : { ...next, betaGrant: null };
    }
    // ออกจากห้อง / rejoin ล้มเหลว / ออกจากระบบ — ล้างทุกอย่างที่เป็นของห้อง (ลืมตัวใดตัวหนึ่ง = จอของห้องเก่าค้างข้ามห้อง)
    case 'RESET':
      return {
        ...initialGameState,
        pid: state.pid,
        connected: state.connected,
        notice: state.notice,
      };

    case 'QUEUE_JOINED':
      return { ...state, screen: 'queue', queue: null }; // ตัวเลขรอ/ต้องการเป็นของ server — ยังไม่มี queueUpdate ก็ไม่เดา
    case 'QUEUE_UPDATE':
      return state.screen === 'queue' ? { ...state, queue: action.status } : state;
    case 'QUEUE_LEFT':
      return { ...state, queue: null, screen: state.screen === 'queue' ? 'home' : state.screen };

    case 'GAME_STARTED': {
      const d = action.data;
      return {
        ...state,
        ...CLEARED_ROUND,
        betaGrant: null,
        screen: 'clue',
        turnTimeoutMs: d.turnTimeoutMs,
        clue: {
          category: d.category,
          yourWord: d.yourWord,
          turnOrder: turnOrderOf(d),
          ...clueTurn({ ...d, clues: [] }, action.at, d.turnTimeoutMs, state.pid),
          isYourTurn: d.isYourTurn,
        } as ClueState,
      };
    }
    case 'CLUE_SUBMITTED': {
      if (!state.clue) return state;
      return { ...state, clue: { ...state.clue, ...clueTurn(action.data, action.at, state.turnTimeoutMs, state.pid) } as ClueState };
    }
    case 'CLUE_PHASE_COMPLETE':
      return {
        ...state,
        screen: 'voting',
        votedFor: null,
        voting: {
          clues: action.data.clues,
          players: action.data.players,
          votesIn: 0,
          totalPlayers: action.data.players.length,
          hasVoted: false,
          ...voteClock(action.data, action.at),
        },
      };
    case 'VOTE_PROGRESS':
      return state.voting ? { ...state, voting: { ...state.voting, votesIn: action.data.votesIn, totalPlayers: action.data.totalPlayers } } : state;
    case 'VOTE_CAST_LOCAL':
      return { ...state, votedFor: action.targetId, voting: state.voting ? { ...state.voting, hasVoted: true } : state.voting };
    case 'VOTING_INCONCLUSIVE':
      return {
        ...state,
        screen: 'clue',
        votedFor: null,
        voting: null,
        clue: state.clue
          ? ({ ...state.clue, ...clueTurn(action.data, action.at, state.turnTimeoutMs, state.pid) } as ClueState)
          : state.clue,
      };
    case 'ROUND_RESULT':
      return { ...state, screen: 'result', result: { ...action.data, ...ready({ readyTimeoutMs: action.data.readyTimeoutMs }, action.at, state.players.length) } };
    case 'READY_PROGRESS':
      if (state.result) return { ...state, result: { ...state.result, readyCount: action.readyCount, totalPlayers: action.totalPlayers } };
      if (state.whoamiReveal) return { ...state, whoamiReveal: { ...state.whoamiReveal, readyCount: action.readyCount, totalPlayers: action.totalPlayers } };
      return state;
    case 'READY_LOCAL':
      if (state.result) return { ...state, result: { ...state.result, alreadyReady: true, sentHere: true } };
      if (state.whoamiReveal) return { ...state, whoamiReveal: { ...state.whoamiReveal, alreadyReady: true, sentHere: true } };
      return state;

    // server ปฏิเสธคำสั่ง (gameError) → ปลดสิ่งที่จอล็อกไว้ล่วงหน้า (review.md #142) · 'unknown' = สถานะที่ server บอกตอนกลับเข้าห้อง ไม่ปลด
    case 'SEND_REJECTED': {
      if (state.screen === 'voting' && state.voting && state.votedFor && state.votedFor !== 'unknown') {
        return { ...state, votedFor: null, voting: { ...state.voting, hasVoted: false } };
      }
      if (state.screen === 'question' && state.quiz?.myAnswer && state.quiz.myAnswer !== 'unknown') {
        return { ...state, quiz: { ...state.quiz, myAnswer: null } };
      }
      const unready = <T extends ReadyState>(r: T): T => ({ ...r, alreadyReady: false, sentHere: false });
      if (state.screen === 'result' && state.result?.sentHere) return { ...state, result: unready(state.result) };
      if (state.screen === 'whoamiReveal' && state.whoamiReveal?.sentHere) return { ...state, whoamiReveal: unready(state.whoamiReveal) };
      return state;
    }

    case 'QUIZ_QUESTION': {
      const d = action.data;
      return {
        ...state,
        betaGrant: null,
        screen: 'question',
        quizReveal: null,
        quiz: {
          questionIndex: d.questionIndex,
          totalQuestions: d.totalQuestions,
          question: d.question,
          choices: d.choices,
          category: d.category,
          timeoutMs: d.timeoutMs,
          deadline: action.at + d.timeoutMs,
          myAnswer: null,
          answersIn: 0,
          totalPlayers: state.players.length,
        },
      };
    }
    case 'ANSWER_PROGRESS':
      return state.quiz ? { ...state, quiz: { ...state.quiz, answersIn: action.answersIn, totalPlayers: action.totalPlayers } } : state;
    case 'ANSWER_LOCAL':
      return state.quiz ? { ...state, quiz: { ...state.quiz, myAnswer: action.choice } } : state;
    case 'QUIZ_REVEAL':
      return { ...state, screen: 'quizReveal', quizReveal: action.data };
    case 'QUIZ_FINISHED':
      return { ...state, screen: 'quizFinished', quizFinal: { scoreboard: action.scoreboard, winners: action.winners } };

    case 'WHOAMI_STARTED': {
      const d = action.data;
      return {
        ...state,
        betaGrant: null,
        screen: 'whoamiTurn',
        whoamiReveal: null,
        whoami: {
          others: d.others,
          entityChoices: d.entityChoices,
          ...whoamiBase(d),
          maxTurns: d.maxTurns,
          turnTimeoutMs: d.turnTimeoutMs,
          deadline: action.at + d.turnTimeoutMs,
          turnSeq: 1,
        },
      };
    }
    case 'WHOAMI_TURN_UPDATE':
      return state.whoami
        ? {
            ...state,
            // turnSeq: นับทุกครั้งที่ server ประกาศตาใหม่ — จอใช้แยก "ตานี้" ออกจาก "ตาก่อนหน้า" (deadline อาจซ้ำกันได้ถ้ามาในมิลลิวินาทีเดียวกัน)
            whoami: { ...state.whoami, ...whoamiBase(action.data), deadline: action.at + action.data.turnTimeoutMs, turnSeq: (state.whoami.turnSeq ?? 0) + 1 },
          }
        : state;
    case 'WHOAMI_REVEAL':
      return {
        ...state,
        screen: 'whoamiReveal',
        whoami: null,
        whoamiReveal: { ...action.data, ...ready({ readyTimeoutMs: action.data.readyTimeoutMs }, action.at, state.players.length) },
      };
  }
}

// ---------- store ----------

export type GameActions = {
  /** สร้างห้อง — ไม่ส่ง nickname (PN-12) · ไม่มีตัวเลือก Hard ในรุ่นนี้ */
  createRoom(mode: GameMode, clueRounds?: number): void;
  joinRoom(code: string): void;
  leaveRoom(): void;
  startRound(): void;
  /** เข้าคิวสุ่มมาตรฐาน (ฟรีใน beta) */
  joinQueue(): void;
  leaveQueue(): void;
  /** รายงานผู้เล่นในห้องเดียวกัน — ส่งเฉพาะ pid ของผู้ถูกรายงาน (MD-11) */
  reportPlayer(reportedId: string): void;
  /** บล็อกผู้เล่นในห้องเดียวกัน — ส่งเฉพาะ pid (BL-1) */
  blockPlayer(targetId: string): void;
  /** ข้อความบนแถบแจ้งเตือนจากจอที่ไม่ได้คุยกับ socket (ลบบัญชี · รายการที่บล็อก · ลิงก์นโยบาย) */
  notify(kind: NoticeKind, text: string): void;
  dismissNotice(): void;
  // ---- ของจอเล่นเกม (ชุดถัดไป) — ส่ง event ตรง ๆ ตามที่ client เดิมส่ง ----
  submitClue(clue: string): void;
  skipTurn(): void;
  submitVote(targetId: string): void;
  submitAnswer(choice: string): void;
  markReady(): void;
  playAgain(): void;
  askQuestion(targetId: string, question: string): void;
  answerQuestion(answer: unknown): void;
  submitGuess(entityId: unknown): void;
  /** ขอสถานะห้องจาก server ใหม่ (จอที่ข้อมูลหาย · review.md #140) — manual = ผู้ใช้กดเอง จึงบอกเมื่อยังไม่ได้เชื่อมต่อ */
  resync(manual?: boolean): void;
};

export type GameStore = {
  get(): GameState;
  subscribe(listener: () => void): () => void;
  actions: GameActions;
  /** ผูก listener ของ socket + ต่อ socket + ผูก session (ออกจากระบบ/เปลี่ยนบัญชี = ล้างห้อง) · คืนฟังก์ชันเลิกผูก */
  start(): () => void;
};

export const BLOCK_FAILED_MESSAGE = 'บล็อกไม่สำเร็จ กรุณาลองใหม่';
export const NOT_CONNECTED_MESSAGE = 'ยังไม่ได้เชื่อมต่อเซิร์ฟเวอร์ กรุณารอสักครู่แล้วลองใหม่';
export const NO_RESPONSE_MESSAGE = 'เซิร์ฟเวอร์ไม่ตอบ กรุณาลองใหม่';
export const ROOM_CODE_PATTERN = /^[A-Z0-9]{5}$/;

export function normalizeRoomCode(raw: string): string {
  return raw.replace(/\s+/g, '').toUpperCase();
}

export function createGameStore({
  socket,
  getPid,
  roomSession,
  session,
  now = Date.now,
  onBetaFrameGranted,
}: {
  socket: SocketManager;
  getPid: () => Promise<string>;
  roomSession: RoomSessionStore;
  session: SessionStore;
  now?: () => number;
  /** server เพิ่งแจกกรอบ beta — ให้ผู้เรียกดึงโปรไฟล์ใหม่ (หน้าแรก/โปรไฟล์เห็นกรอบทันที · review.md #132) */
  onBetaFrameGranted?: () => void;
}): GameStore {
  let state = initialGameState;
  const listeners = new Set<() => void>();
  let noticeSeq = 0;
  let startGuard: ReturnType<typeof setTimeout> | null = null;
  let pendingTimer: ReturnType<typeof setTimeout> | null = null;
  /** rejoin ที่แอปขอเองเพื่อเติมข้อมูล — ไม่ขึ้น "กลับเข้าเกมแล้ว" ทับข้อความของเกม */
  let quietRejoin = false;

  // รอ `blockedPlayers` ของชุดหัวแถวไม่เกิน BLOCK_WAIT_MS — ชุดหัวแถวเปลี่ยน = เริ่มนับใหม่
  let blockWait: ReturnType<typeof setTimeout> | null = null;
  let blockWaitFor: string[] | null = null;
  function watchBlockWait() {
    const head = isAwaiting(state) ? (state.pendingSeats.find((batch) => batch.length > 0) ?? null) : null;
    if (head === blockWaitFor) return;
    if (blockWait) clearTimeout(blockWait);
    blockWaitFor = head;
    blockWait = head ? setTimeout(() => dispatch({ type: 'BLOCK_WAIT_EXPIRED' }), BLOCK_WAIT_MS) : null;
  }

  let blockTimer: ReturnType<typeof setTimeout> | null = null;
  /** เลิกรอคำตอบของการบล็อก (สำเร็จ · ถูกปฏิเสธ · หลุด · ออกห้อง) */
  function endBlocking() {
    if (blockTimer) clearTimeout(blockTimer);
    blockTimer = null;
    dispatch({ type: 'BLOCKING', pid: null });
  }

  function dispatch(action: Action) {
    const next = reduce(state, action);
    if (next === state) return;
    state = next;
    watchBlockWait();
    for (const l of [...listeners]) l();
  }

  const notify = (kind: NoticeKind, text: string) => dispatch({ type: 'NOTICE', notice: { id: ++noticeSeq, kind, text } });

  function clearStartGuard() {
    if (startGuard) clearTimeout(startGuard);
    startGuard = null;
  }
  function setPending(pending: 'create' | 'join' | null) {
    if (pendingTimer) clearTimeout(pendingTimer);
    pendingTimer = null;
    dispatch({ type: 'PENDING', pending });
    if (pending) {
      pendingTimer = setTimeout(() => {
        pendingTimer = null;
        dispatch({ type: 'PENDING', pending: null });
        notify('error', NO_RESPONSE_MESSAGE);
      }, REQUEST_TIMEOUT_MS);
    }
  }

  // คำสั่งที่ส่งแล้วและยังรอ server — กดซ้ำเร็ว ๆ (รวมปุ่มในกล่องยืนยันที่กำลังจางหาย) ไม่ส่งซ้ำ (review.md #133 · #134)
  // ปลดเมื่อ server ตอบ/ปฏิเสธ · socket หลุด · ออกจากห้อง หรือครบเวลา (คำตอบหายระหว่างทาง) จึงกดใหม่ได้เสมอ
  const inFlight = new Map<string, ReturnType<typeof setTimeout>>();
  function release(prefix = '') {
    for (const [key, timer] of inFlight) {
      if (!key.startsWith(prefix)) continue;
      clearTimeout(timer);
      inFlight.delete(key);
    }
  }
  function sendOnce(key: string, event: string, payload?: unknown, holdMs = REQUEST_TIMEOUT_MS): boolean {
    if (inFlight.has(key)) return false;
    if (!sendOrWarn(event, payload)) return false;
    inFlight.set(key, setTimeout(() => inFlight.delete(key), holdMs));
    return true;
  }
  /** เฟสเกมเดินแล้ว = คำสั่งที่ค้างของเฟสก่อนจบหน้าที่แล้ว */
  const advance = (action: Action) => {
    release();
    dispatch(action);
  };

  async function sendRejoin() {
    const saved = await roomSession.load();
    if (!saved) return;
    const pid = await getPid();
    dispatch({ type: 'SET_NICKNAME', nickname: saved.nickname });
    if (saved.clueRounds) dispatch({ type: 'SET_CLUE_ROUNDS', rounds: saved.clueRounds });
    socket.emit('rejoinRoom', { code: saved.code, pid, rejoinToken: saved.rejoinToken });
  }

  function leaveLocal() {
    clearStartGuard();
    release();
    quietRejoin = false;
    endBlocking();
    setPending(null);
    void roomSession.clear();
    dispatch({ type: 'RESET' });
  }

  function enterRoom(data: Payload) {
    clearStartGuard();
    release();
    setPending(null);
    void roomSession.save({ code: data.code, nickname: data.nickname, rejoinToken: data.rejoinToken, clueRounds: data.clueRoundsRequired });
    dispatch({ type: 'ROOM_ENTERED', data });
  }

  // ชื่อในข้อความแจ้งเตือน — คนที่บล็อกหรือยังไม่รู้ว่าบล็อกไว้ไหมไม่ถูกเอ่ยชื่อ (UX-67)
  const noticeName = (nickname: string): string => {
    const who = nameStatus(state, null, nickname);
    return who.status === 'visible' ? nickname : who.status === 'blocked' ? who.label : 'ผู้เล่นคนหนึ่ง';
  };

  const handlers: Record<string, (payload: Payload) => void> = {
    connect: () => {
      dispatch({ type: 'SET_CONNECTED', connected: true });
      void sendRejoin();
    },
    disconnect: () => {
      dispatch({ type: 'SET_CONNECTED', connected: false });
      release();
      quietRejoin = false;
      endBlocking();
      // คิวไม่รอดการหลุด — server ถอดออกจากคิวเงียบ ๆ (MM-3) · แอปต้องไม่ค้างหน้ารอคิวทั้งที่ไม่ได้อยู่ในคิวแล้ว
      if (state.screen === 'queue') dispatch({ type: 'QUEUE_LEFT' });
    },
    roomCreated: enterRoom,
    roomJoined: enterRoom,
    // จับคู่ได้ = server พาเข้าห้องและเริ่มเกมเอง (payload เหมือน roomJoined) · ไม่มีการหักเหรียญในรุ่นนี้ จึงไม่อ่าน entryCoins/balance
    matchFound: enterRoom,
    matchFailed: ({ message }) => {
      dispatch({ type: 'QUEUE_LEFT' }); // ไม่เข้าคิวใหม่ให้เอง (MM-12)
      notify('warning', message || 'จับคู่ไม่สำเร็จ');
    },
    queueUpdate: (status) => dispatch({ type: 'QUEUE_UPDATE', status: status as unknown as QueueStatus }),
    queueLeft: () => dispatch({ type: 'QUEUE_LEFT' }),
    rejoined: (data) => {
      clearStartGuard();
      advance({ type: 'REJOINED', data, at: now() });
      if (!quietRejoin) notify('success', 'เชื่อมต่อสำเร็จ กลับเข้าเกมแล้ว');
      quietRejoin = false;
    },
    rejoinFailed: ({ message }) => {
      leaveLocal();
      notify('error', message || 'ไม่สามารถกลับเข้าห้องได้');
    },
    gameError: ({ message }) => {
      clearStartGuard();
      // gameError ไม่บอกว่าของคำสั่งไหน — ถ้ามีคำสั่งอื่นค้างอยู่ ถือว่าเป็นของคำสั่งนั้น ไม่ปลดโหวต/คำตอบ/พร้อม
      if (inFlight.size === 0) dispatch({ type: 'SEND_REJECTED' });
      release();
      endBlocking();
      setPending(null);
      notify('error', message || 'เกิดข้อผิดพลาด');
      // ถูกปฏิเสธตอนเข้าคิว — กลับหน้าแรก ไม่ค้างหน้ารอคิว (B-710)
      if (state.screen === 'queue') dispatch({ type: 'QUEUE_LEFT' });
    },
    playerListUpdate: ({ players }) => dispatch({ type: 'PLAYER_LIST_UPDATE', players: players as RoomPlayer[] }),
    playerDisconnected: ({ nickname }) => notify('warning', `${noticeName(nickname)} หลุดการเชื่อมต่อ กำลังรอกลับมา...`),
    blockedPlayers: ({ pids, nicknames }) =>
      dispatch({
        type: 'BLOCKED_PLAYERS',
        pids: Array.isArray(pids) ? (pids as string[]) : [],
        nicknames: Array.isArray(nicknames) ? (nicknames as string[]) : undefined,
      }),
    playerBlocked: ({ targetId }) => {
      const name = state.players.find((p) => p.id === targetId)?.nickname;
      release('blockPlayer:');
      endBlocking();
      dispatch({ type: 'BLOCKED_ONE', pid: targetId });
      notify('success', name ? `บล็อก ${name} แล้ว · ยกเลิกได้ที่โปรไฟล์` : 'บล็อกแล้ว · ยกเลิกได้ที่โปรไฟล์');
    },
    // ผลของการกดรายงาน — ข้อความมาจาก server (ไม่สัญญาว่าจะลงโทษ · R-13) ไม่ใส่ตัวเลข/หน่วยเพดานเอง (UQ-27)
    playerReported: ({ message }) => {
      release('reportPlayer:');
      notify('success', message || 'ส่งรายงานแล้ว');
    },
    roundAborted: ({ message }) => {
      clearStartGuard();
      notify('warning', message || 'รอบนี้ถูกยกเลิก');
      advance({ type: 'ROUND_ABORTED' });
    },
    backToLobby: ({ players }) => advance({ type: 'BACK_TO_LOBBY', players: players as RoomPlayer[] }),
    readyProgress: ({ readyCount, totalPlayers }) => dispatch({ type: 'READY_PROGRESS', readyCount, totalPlayers }),

    // ---- แกะดำ ----
    gameStarted: (data) => {
      clearStartGuard();
      advance({ type: 'GAME_STARTED', data, at: now() });
    },
    clueSubmitted: (data) => advance({ type: 'CLUE_SUBMITTED', data, at: now() }),
    clueTimedOut: ({ skippedNickname, voluntary }) =>
      notify('info', voluntary ? `${noticeName(skippedNickname)} ข้ามตาตัวเอง` : `${noticeName(skippedNickname)} หมดเวลาใบ้ ข้ามไปคนถัดไป`),
    cluePhaseComplete: (data) => advance({ type: 'CLUE_PHASE_COMPLETE', data, at: now() }),
    voteProgress: (data) => dispatch({ type: 'VOTE_PROGRESS', data }),
    // ส่งเฉพาะคนที่ได้สิทธิ์คืน · มาหลังออกจากจอโหวตแล้ว = ไม่มีผล (ไม่ขึ้นข้อความด้วย)
    voteReturned: ({ message }) => {
      if (state.screen !== 'voting' || !state.voting) return;
      dispatch({ type: 'VOTE_RETURNED' });
      if (message) notify('info', message);
    },
    votingInconclusive: (data) => {
      notify('info', inconclusiveNotice(data));
      advance({ type: 'VOTING_INCONCLUSIVE', data, at: now() });
    },
    roundResult: (data) => dispatch({ type: 'ROUND_RESULT', data, at: now() }),
    // แจ้งกรอบ beta ครั้งแรก (T-2722 → T-2723 · RM-17) — ส่งเฉพาะ user:<id> หลัง COMMIT · ถือไว้ใน store จนจอผลแสดง (มาก่อน/หลัง roundResult/quizFinished ก็ได้)
    betaFrameGranted: (data) => {
      const frameCode = data && typeof data.frameCode === 'string' ? data.frameCode.trim() : '';
      if (!frameCode) return;
      dispatch({ type: 'BETA_FRAME_GRANTED', frameCode });
      onBetaFrameGranted?.();
    },

    // ---- ทายคำถาม ----
    quizQuestion: (data) => {
      clearStartGuard();
      advance({ type: 'QUIZ_QUESTION', data, at: now() });
    },
    answerProgress: ({ answersIn, totalPlayers }) => dispatch({ type: 'ANSWER_PROGRESS', answersIn, totalPlayers }),
    quizQuestionReveal: (data) => dispatch({ type: 'QUIZ_REVEAL', data }),
    quizFinished: ({ scoreboard, winners }) => dispatch({ type: 'QUIZ_FINISHED', scoreboard: scoreboard as ScoreRow[], winners: rows(winners) }),

    // ---- ใครคือใคร ----
    whoamiRoundStarted: (data) => {
      clearStartGuard();
      advance({ type: 'WHOAMI_STARTED', data, at: now() });
    },
    whoamiTurnUpdate: (data) => advance({ type: 'WHOAMI_TURN_UPDATE', data, at: now() }),
    whoamiReveal: (data) => advance({ type: 'WHOAMI_REVEAL', data, at: now() }),
  };

  // ส่ง event ได้เมื่อ socket ต่ออยู่เท่านั้น — ไม่คิวไว้ (event เก่าที่ไปถึงทีหลังตอนต่อใหม่ทำให้สร้างห้องซ้อน/เข้าคิวโดยไม่รู้ตัว)
  function sendOrWarn(event: string, payload?: unknown): boolean {
    if (!socket.isConnected()) {
      notify('error', NOT_CONNECTED_MESSAGE);
      return false;
    }
    if (payload === undefined) socket.emit(event);
    else socket.emit(event, payload);
    return true;
  }
  const emitQuiet = (event: string, ...args: unknown[]) => void socket.emit(event, ...args);

  const actions: GameActions = {
    createRoom(mode, clueRounds) {
      if (state.pending) return;
      if (!socket.isConnected()) return notify('error', NOT_CONNECTED_MESSAGE);
      setPending('create');
      void getPid().then((pid) => {
        if (state.pending !== 'create') return; // หมดเวลา/ถูกยกเลิกระหว่างอ่าน pid
        socket.emit('createRoom', { pid, mode, clueRounds: mode === 'blacksheep' ? clueRounds : undefined, difficulty: 'standard', ...CREATE_ROOM_OPTIONS });
      });
    },
    joinRoom(rawCode) {
      if (state.pending) return;
      const code = normalizeRoomCode(rawCode);
      if (!ROOM_CODE_PATTERN.test(code)) return notify('error', `รหัสห้องต้องมี ${ROOM_CODE_LENGTH} ตัวอักษร`);
      if (!socket.isConnected()) return notify('error', NOT_CONNECTED_MESSAGE);
      setPending('join');
      void getPid().then((pid) => {
        if (state.pending !== 'join') return;
        socket.emit('joinRoom', { code, pid });
      });
    },
    leaveRoom() {
      emitQuiet('leaveRoom');
      leaveLocal();
    },
    startRound() {
      if (!sendOnce('startRound', 'startRound', undefined, START_ROUND_GUARD_MS)) return;
      clearStartGuard();
      // เผื่อ event ตอบกลับหลุดระหว่างทาง — ไม่มีอะไรเกิดภายในเวลานี้ให้ซิงก์สถานะจริงจาก server เอง (B-1304)
      startGuard = setTimeout(() => {
        startGuard = null;
        if (state.screen === 'lobby' && state.code) void sendRejoin();
      }, START_ROUND_GUARD_MS);
    },
    joinQueue() {
      if (state.screen === 'queue') return;
      if (!socket.isConnected()) return notify('error', NOT_CONNECTED_MESSAGE);
      dispatch({ type: 'QUEUE_JOINED' }); // เปลี่ยนจอทันที ถ้า server ปฏิเสธจะได้ gameError แล้วกลับหน้าแรก (B-710)
      void getPid().then((pid) => {
        if (state.screen !== 'queue') return;
        socket.emit('joinQueue', { pid, queue: 'standard' });
      });
    },
    leaveQueue() {
      emitQuiet('leaveQueue');
      dispatch({ type: 'QUEUE_LEFT' });
    },
    reportPlayer(reportedId) {
      sendOnce(`reportPlayer:${reportedId}`, 'reportPlayer', { reportedId });
    },
    blockPlayer(targetId) {
      if (state.blocking || !sendOnce(`blockPlayer:${targetId}`, 'blockPlayer', { targetId })) return;
      dispatch({ type: 'BLOCKING', pid: targetId });
      blockTimer = setTimeout(() => {
        endBlocking();
        release('blockPlayer:');
        notify('error', BLOCK_FAILED_MESSAGE);
      }, REQUEST_TIMEOUT_MS);
    },
    notify,
    dismissNotice: () => dispatch({ type: 'NOTICE', notice: null }),

    submitClue: (clue) => void sendOnce('submitClue', 'submitClue', clue),
    skipTurn: () => void sendOnce('skipTurn', 'skipTurn'),
    // โหวต/ตอบ/กดพร้อม ล็อกด้วยสถานะใน store เอง — แตะสองครั้งก่อนจอวาดใหม่ก็ส่งครั้งเดียว
    submitVote(targetId) {
      if (state.voting?.hasVoted || !sendOrWarn('submitVote', targetId)) return;
      dispatch({ type: 'VOTE_CAST_LOCAL', targetId });
    },
    submitAnswer(choice) {
      if (state.quiz?.myAnswer || !sendOrWarn('submitAnswer', choice)) return;
      dispatch({ type: 'ANSWER_LOCAL', choice });
    },
    markReady() {
      if (state.result?.alreadyReady || state.whoamiReveal?.alreadyReady || !sendOrWarn('readyForNextRound')) return;
      dispatch({ type: 'READY_LOCAL' });
    },
    playAgain: () => void sendOnce('playAgain', 'playAgain'),
    askQuestion: (targetId, question) => void sendOnce('whoamiAskQuestion', 'whoamiAskQuestion', { targetId, question }),
    answerQuestion: (answer) => void sendOnce('whoamiAnswerQuestion', 'whoamiAnswerQuestion', answer),
    submitGuess: (entityId) => void sendOnce('whoamiSubmitGuess', 'whoamiSubmitGuess', entityId),
    resync(manual = false) {
      if (!socket.isConnected()) {
        // ต่อใหม่ติดเมื่อไร handler 'connect' ส่ง rejoinRoom ให้เอง
        if (manual) notify('error', NOT_CONNECTED_MESSAGE);
        return;
      }
      if (inFlight.has('resync')) return;
      inFlight.set('resync', setTimeout(() => inFlight.delete('resync'), RESYNC_HOLD_MS));
      quietRejoin = true;
      void sendRejoin();
    },
  };

  return {
    get: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    actions,
    start() {
      const offs = Object.entries(handlers).map(([event, handler]) => socket.on(event, handler as never));
      let live = true;
      void getPid().then((pid) => live && dispatch({ type: 'SET_PID', pid }));

      // ออกจากระบบ/token ถูกล้าง/เปลี่ยนบัญชี → ห้องเดิมไม่ใช่ของตัวตนนี้อีกแล้ว (ล้าง rejoinToken ด้วย)
      let lastToken = session.getToken();
      const offSession = session.subscribe((s) => {
        const token = s?.token ?? null;
        if (token === lastToken) return;
        const hadToken = lastToken !== null;
        lastToken = token;
        if (hadToken) leaveLocal();
      });

      socket.connect();
      if (socket.isConnected()) handlers.connect({});

      return () => {
        live = false;
        offs.forEach((off) => off());
        offSession();
        clearStartGuard();
        release();
        if (pendingTimer) clearTimeout(pendingTimer);
        pendingTimer = null;
      };
    },
  };
}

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
export type VotingState = { clues: ClueEntry[]; players: RoomPlayer[]; votesIn: number; totalPlayers: number; hasVoted: boolean };
export type ReadyState = { readyCount: number; totalPlayers: number; alreadyReady: boolean; deadline: number; readyTimeoutMs: number };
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
  quizFinal: { scoreboard: ScoreRow[] } | null;
  whoami: Payload | null;
  whoamiReveal: (Payload & ReadyState) | null;
};

export type GameState = RoundState & {
  /** id ของเครื่องนี้ในห้อง (MA-6) — null จนกว่าจะอ่านจากที่เก็บเสร็จ */
  pid: string | null;
  connected: boolean;
  screen: Screen;
  code: string | null;
  mode: GameMode | null;
  difficulty: string;
  clueRoundsSetting: number;
  /** เวลาต่อตาใบ้ที่ server บอกตอนเริ่มรอบ (ใช้คำนวณ deadline ของตาถัดไป) */
  turnTimeoutMs: number;
  isHost: boolean;
  players: RoomPlayer[];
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
  pid: null,
  connected: false,
  screen: 'home',
  code: null,
  mode: null,
  difficulty: 'standard',
  clueRoundsSetting: 3,
  turnTimeoutMs: 30000,
  isHost: false,
  players: [],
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
  | { type: 'QUEUE_JOINED' }
  | { type: 'QUEUE_UPDATE'; status: QueueStatus }
  | { type: 'QUEUE_LEFT' }
  | { type: 'GAME_STARTED'; data: Payload; at: number }
  | { type: 'CLUE_SUBMITTED'; data: Payload; at: number }
  | { type: 'CLUE_PHASE_COMPLETE'; data: Payload }
  | { type: 'VOTE_PROGRESS'; data: Payload }
  | { type: 'VOTE_CAST_LOCAL'; targetId: string }
  | { type: 'VOTING_INCONCLUSIVE'; data: Payload; at: number }
  | { type: 'ROUND_RESULT'; data: Payload; at: number }
  | { type: 'READY_PROGRESS'; readyCount: number; totalPlayers: number }
  | { type: 'READY_LOCAL' }
  | { type: 'QUIZ_QUESTION'; data: Payload; at: number }
  | { type: 'ANSWER_PROGRESS'; answersIn: number; totalPlayers: number }
  | { type: 'ANSWER_LOCAL'; choice: string }
  | { type: 'QUIZ_REVEAL'; data: Payload }
  | { type: 'QUIZ_FINISHED'; scoreboard: ScoreRow[] }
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
  deadline: at + (d.readyTimeoutMs ?? 0),
  readyTimeoutMs: d.readyTimeoutMs ?? 0,
});

// ห้องเปลี่ยนเฟส → จอที่ตรงกับ status ที่ server ส่งมาตอน rejoin (rejoinPayload ใน server/src/realtime/payloads.js)
function rejoined(state: GameState, data: Payload, at: number): GameState {
  const base: GameState = {
    ...state,
    code: data.code,
    mode: data.mode,
    difficulty: data.difficulty || 'standard',
    clueRoundsSetting: data.clueRoundsRequired ?? state.clueRoundsSetting,
    isHost: data.isHost,
    players: data.players,
    queue: null,
    pending: null,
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
          turnOrder: null,
          ...clueTurn(data, at, data.turnTimeoutMs, state.pid),
          isYourTurn: data.isYourTurn,
        } as ClueState,
      };
    case 'voting':
      return {
        ...base,
        ...CLEARED_ROUND,
        screen: 'voting',
        votedFor: data.hasVoted ? 'unknown' : null,
        voting: { clues: data.clues, players: data.players, votesIn: data.votesIn, totalPlayers: data.totalPlayers, hasVoted: data.hasVoted },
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
          deadline: at + data.timeoutMs,
          myAnswer: data.hasAnswered ? 'unknown' : null,
          answersIn: 0,
          totalPlayers: data.players.length,
        },
      };
    case 'question_reveal':
      return { ...base, ...CLEARED_ROUND, screen: 'quizReveal', quizReveal: data.reveal };
    case 'quiz_over':
      return { ...base, ...CLEARED_ROUND, screen: 'quizFinished', quizFinal: { scoreboard: data.scoreboard } };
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
          deadline: at + data.turnTimeoutMs,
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

export function reduce(state: GameState, action: Action): GameState {
  switch (action.type) {
    case 'SET_PID':
      return { ...state, pid: action.pid };
    case 'SET_CONNECTED':
      return { ...state, connected: action.connected };
    case 'SET_NICKNAME':
      return { ...state, myNickname: action.nickname };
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
        myNickname: action.data.nickname ?? state.myNickname,
      };

    case 'PLAYER_LIST_UPDATE': {
      const me = action.players.find((p) => p.id === state.pid);
      return { ...state, players: action.players, isHost: me ? me.isHost : state.isHost };
    }
    case 'BACK_TO_LOBBY': {
      const me = action.players.find((p) => p.id === state.pid);
      return { ...state, ...CLEARED_ROUND, betaGrant: null, screen: 'lobby', players: action.players, isHost: me ? me.isHost : state.isHost };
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
          turnOrder: Array.isArray(d.turnOrder) ? d.turnOrder : null,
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
        voting: { clues: action.data.clues, players: action.data.players, votesIn: 0, totalPlayers: action.data.players.length, hasVoted: false },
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
      if (state.result) return { ...state, result: { ...state.result, alreadyReady: true } };
      if (state.whoamiReveal) return { ...state, whoamiReveal: { ...state.whoamiReveal, alreadyReady: true } };
      return state;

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
      return { ...state, screen: 'quizFinished', quizFinal: { scoreboard: action.scoreboard } };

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
};

export type GameStore = {
  get(): GameState;
  subscribe(listener: () => void): () => void;
  actions: GameActions;
  /** ผูก listener ของ socket + ต่อ socket + ผูก session (ออกจากระบบ/เปลี่ยนบัญชี = ล้างห้อง) · คืนฟังก์ชันเลิกผูก */
  start(): () => void;
};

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
}: {
  socket: SocketManager;
  getPid: () => Promise<string>;
  roomSession: RoomSessionStore;
  session: SessionStore;
  now?: () => number;
}): GameStore {
  let state = initialGameState;
  const listeners = new Set<() => void>();
  let noticeSeq = 0;
  let startGuard: ReturnType<typeof setTimeout> | null = null;
  let pendingTimer: ReturnType<typeof setTimeout> | null = null;

  function dispatch(action: Action) {
    const next = reduce(state, action);
    if (next === state) return;
    state = next;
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

  async function sendRejoin() {
    const saved = await roomSession.load();
    if (!saved) return;
    const pid = await getPid();
    dispatch({ type: 'SET_NICKNAME', nickname: saved.nickname });
    socket.emit('rejoinRoom', { code: saved.code, pid, rejoinToken: saved.rejoinToken });
  }

  function leaveLocal() {
    clearStartGuard();
    setPending(null);
    void roomSession.clear();
    dispatch({ type: 'RESET' });
  }

  function enterRoom(data: Payload) {
    clearStartGuard();
    setPending(null);
    void roomSession.save({ code: data.code, nickname: data.nickname, rejoinToken: data.rejoinToken });
    dispatch({ type: 'ROOM_ENTERED', data });
  }

  const handlers: Record<string, (payload: Payload) => void> = {
    connect: () => {
      dispatch({ type: 'SET_CONNECTED', connected: true });
      void sendRejoin();
    },
    disconnect: () => {
      dispatch({ type: 'SET_CONNECTED', connected: false });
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
      dispatch({ type: 'REJOINED', data, at: now() });
      notify('success', 'เชื่อมต่อสำเร็จ กลับเข้าเกมแล้ว');
    },
    rejoinFailed: ({ message }) => {
      leaveLocal();
      notify('error', message || 'ไม่สามารถกลับเข้าห้องได้');
    },
    gameError: ({ message }) => {
      clearStartGuard();
      setPending(null);
      notify('error', message || 'เกิดข้อผิดพลาด');
      // ถูกปฏิเสธตอนเข้าคิว — กลับหน้าแรก ไม่ค้างหน้ารอคิว (B-710)
      if (state.screen === 'queue') dispatch({ type: 'QUEUE_LEFT' });
    },
    playerListUpdate: ({ players }) => dispatch({ type: 'PLAYER_LIST_UPDATE', players: players as RoomPlayer[] }),
    playerDisconnected: ({ nickname }) => notify('warning', `${nickname} หลุดการเชื่อมต่อ กำลังรอกลับมา...`),
    // ผลของการกดรายงาน — ข้อความมาจาก server (ไม่สัญญาว่าจะลงโทษ · R-13) ไม่ใส่ตัวเลข/หน่วยเพดานเอง (UQ-27)
    playerReported: ({ message }) => notify('success', message || 'ส่งรายงานแล้ว'),
    roundAborted: ({ message }) => {
      clearStartGuard();
      notify('warning', message || 'รอบนี้ถูกยกเลิก');
      dispatch({ type: 'ROUND_ABORTED' });
    },
    backToLobby: ({ players }) => dispatch({ type: 'BACK_TO_LOBBY', players: players as RoomPlayer[] }),
    readyProgress: ({ readyCount, totalPlayers }) => dispatch({ type: 'READY_PROGRESS', readyCount, totalPlayers }),

    // ---- แกะดำ ----
    gameStarted: (data) => {
      clearStartGuard();
      dispatch({ type: 'GAME_STARTED', data, at: now() });
    },
    clueSubmitted: (data) => dispatch({ type: 'CLUE_SUBMITTED', data, at: now() }),
    clueTimedOut: ({ skippedNickname, voluntary }) =>
      notify('info', voluntary ? `${skippedNickname} ข้ามตาตัวเอง` : `${skippedNickname} หมดเวลาใบ้ ข้ามไปคนถัดไป`),
    cluePhaseComplete: (data) => dispatch({ type: 'CLUE_PHASE_COMPLETE', data }),
    voteProgress: (data) => dispatch({ type: 'VOTE_PROGRESS', data }),
    votingInconclusive: (data) => {
      notify('info', 'โหวตไม่ชี้ขาด ไปให้คำใบ้กันต่ออีกรอบ');
      dispatch({ type: 'VOTING_INCONCLUSIVE', data, at: now() });
    },
    roundResult: (data) => dispatch({ type: 'ROUND_RESULT', data, at: now() }),
    // แจ้งกรอบ beta ครั้งแรก (T-2722 → T-2723 · RM-17) — ส่งเฉพาะ user:<id> หลัง COMMIT · ถือไว้ใน store จนจอผลแสดง (มาก่อน/หลัง roundResult/quizFinished ก็ได้)
    betaFrameGranted: (data) => {
      const frameCode = data && typeof data.frameCode === 'string' ? data.frameCode.trim() : '';
      if (frameCode) dispatch({ type: 'BETA_FRAME_GRANTED', frameCode });
    },

    // ---- ทายคำถาม ----
    quizQuestion: (data) => {
      clearStartGuard();
      dispatch({ type: 'QUIZ_QUESTION', data, at: now() });
    },
    answerProgress: ({ answersIn, totalPlayers }) => dispatch({ type: 'ANSWER_PROGRESS', answersIn, totalPlayers }),
    quizQuestionReveal: (data) => dispatch({ type: 'QUIZ_REVEAL', data }),
    quizFinished: ({ scoreboard }) => dispatch({ type: 'QUIZ_FINISHED', scoreboard: scoreboard as ScoreRow[] }),

    // ---- ใครคือใคร ----
    whoamiRoundStarted: (data) => {
      clearStartGuard();
      dispatch({ type: 'WHOAMI_STARTED', data, at: now() });
    },
    whoamiTurnUpdate: (data) => dispatch({ type: 'WHOAMI_TURN_UPDATE', data, at: now() }),
    whoamiReveal: (data) => dispatch({ type: 'WHOAMI_REVEAL', data, at: now() }),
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
        socket.emit('createRoom', { pid, mode, clueRounds: mode === 'blacksheep' ? clueRounds : undefined, difficulty: 'standard' });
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
      if (!sendOrWarn('startRound')) return;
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
      sendOrWarn('reportPlayer', { reportedId });
    },
    dismissNotice: () => dispatch({ type: 'NOTICE', notice: null }),

    submitClue: (clue) => void sendOrWarn('submitClue', clue),
    skipTurn: () => void sendOrWarn('skipTurn'),
    submitVote(targetId) {
      if (!sendOrWarn('submitVote', targetId)) return;
      dispatch({ type: 'VOTE_CAST_LOCAL', targetId });
    },
    submitAnswer(choice) {
      if (!sendOrWarn('submitAnswer', choice)) return;
      dispatch({ type: 'ANSWER_LOCAL', choice });
    },
    markReady() {
      if (!sendOrWarn('readyForNextRound')) return;
      dispatch({ type: 'READY_LOCAL' });
    },
    playAgain: () => void sendOrWarn('playAgain'),
    askQuestion: (targetId, question) => void sendOrWarn('whoamiAskQuestion', { targetId, question }),
    answerQuestion: (answer) => void sendOrWarn('whoamiAnswerQuestion', answer),
    submitGuess: (entityId) => void sendOrWarn('whoamiSubmitGuess', entityId),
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
        if (pendingTimer) clearTimeout(pendingTimer);
        pendingTimer = null;
      };
    },
  };
}

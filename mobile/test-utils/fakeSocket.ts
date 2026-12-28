// SocketManager ปลอมสำหรับเทสต์ห้อง/เกม — บันทึกสิ่งที่แอปส่ง และยิง event ของ server เข้าไปได้ (ไม่แตะ socket.io)
import type { SocketManager } from '../src/realtime/socket';

type Fn = (...args: never[]) => void;

export function createFakeSocket({ connected = true }: { connected?: boolean } = {}) {
  const handlers = new Map<string, Set<Fn>>();
  const emitted: { event: string; args: unknown[] }[] = [];
  let up = connected;
  // server ส่ง `blockedPlayers` ตามหลังทุก event ที่มีรายชื่อผู้เล่น (F-18) — ปลอมแบบเดียวกัน · ตั้ง autoBlocked = false เพื่อจำลอง server รุ่นเก่า/คำตอบที่มาช้า
  const blocks = { auto: true, pids: [] as string[] };
  const WITH_SEATS = ['roomCreated', 'roomJoined', 'matchFound', 'playerListUpdate', 'rejoined'];

  const socket: SocketManager = {
    connect: jest.fn(() => null),
    disconnect: jest.fn(),
    on(event, handler) {
      let set = handlers.get(event);
      if (!set) handlers.set(event, (set = new Set()));
      set.add(handler);
      return () => void set.delete(handler);
    },
    emit(event, ...args) {
      emitted.push({ event, args });
      return true;
    },
    isConnected: () => up,
    getSocket: () => null,
  };

  const dispatch = (event: string, payload?: unknown) => {
    for (const h of [...(handlers.get(event) ?? [])]) (h as (p?: unknown) => void)(payload);
  };
  const fire = (event: string, payload?: unknown) => {
    dispatch(event, payload);
    if (blocks.auto && WITH_SEATS.includes(event)) dispatch('blockedPlayers', { pids: blocks.pids });
  };

  return {
    socket,
    emitted,
    /** ที่ส่งไปของ event นี้ (args ตัวแรกของแต่ละครั้ง) */
    sent: (event: string) => emitted.filter((e) => e.event === event).map((e) => e.args[0]),
    count: (event: string) => emitted.filter((e) => e.event === event).length,
    fire,
    blocks,
    listenerCount: (event: string) => handlers.get(event)?.size ?? 0,
    /** socket ต่อ (หรือต่อใหม่) ติด → ยิง 'connect' */
    connect() {
      up = true;
      fire('connect');
    },
    drop(reason = 'transport close') {
      up = false;
      fire('disconnect', reason);
    },
  };
}

export type FakeSocket = ReturnType<typeof createFakeSocket>;

export const PLAYERS = {
  me: { id: 'ME', nickname: 'สมชาย', isHost: true, connected: true, avatar: { kind: 'letter', ref: null, frameCode: 'beta_tester' } },
  a: { id: 'P2', nickname: 'guest101', isHost: false, connected: true, avatar: null },
  b: { id: 'P3', nickname: 'มานี', isHost: false, connected: true, avatar: { kind: 'preset', ref: '🦊', frameCode: null } },
} as const;

export const roomPayload = (over: Record<string, unknown> = {}) => ({
  code: 'AB12C',
  nickname: 'สมชาย',
  players: [PLAYERS.me],
  isHost: true,
  mode: 'blacksheep',
  difficulty: 'standard',
  clueRoundsRequired: 3,
  rejoinToken: 'RT-1',
  ...over,
});

// ---- payload ของ server ในเฟสเล่นเกม (รูปตรงกับ server/src/realtime/payloads.js · flows/*.js) ----
export const gameStartedPayload = (over: Record<string, unknown> = {}) => ({
  category: 'นักเตะ',
  yourWord: 'เมสซี่',
  turnOrder: ['สมชาย', 'guest101', 'มานี'],
  currentTurnNickname: 'สมชาย',
  currentTurnId: 'ME',
  isYourTurn: true,
  clueRoundNumber: 1,
  clueRoundsRequired: 3,
  turnTimeoutMs: 30000,
  ...over,
});

export const clueTurnPayload = (over: Record<string, unknown> = {}) => ({
  clues: [{ id: 'ME', nickname: 'สมชาย', clue: 'อาร์เจนตินา', skipped: false }],
  currentTurnNickname: 'guest101',
  currentTurnId: 'P2',
  clueRoundNumber: 1,
  clueRoundsRequired: 3,
  ...over,
});

export const votingClues = [
  { id: 'ME', nickname: 'สมชาย', clue: 'อาร์เจนตินา', skipped: false },
  { id: 'P2', nickname: 'guest101', clue: '***', skipped: false },
  { id: 'P3', nickname: 'มานี', clue: '(ข้าม)', skipped: true },
  { id: 'P2', nickname: 'guest101', clue: 'ไมอามี', skipped: false },
];

export const roundResultPayload = (over: Record<string, unknown> = {}) => ({
  outcome: 'villagers_win',
  eliminatedNickname: 'guest101',
  blacksheepNickname: 'guest101',
  majorityWord: 'เมสซี่',
  blacksheepWord: 'โรนัลโด้',
  category: 'นักเตะ',
  pointsAwarded: [{ nickname: 'สมชาย', points: 1 }],
  scoreboard: [
    { nickname: 'สมชาย', avatar: PLAYERS.me.avatar, points: 3 },
    { nickname: 'มานี', avatar: PLAYERS.b.avatar, points: 1 },
    { nickname: 'guest101', avatar: null, points: 0 },
  ],
  readyTimeoutMs: 30000,
  ...over,
});

export const quizQuestionPayload = (over: Record<string, unknown> = {}) => ({
  questionIndex: 0,
  totalQuestions: 2,
  question: 'ใครยิงประตูมากที่สุดในโลกคัพ?',
  choices: { a: 'เมสซี่', b: 'โรนัลโด้', c: 'คลอเซ่', d: 'เปเล่' },
  category: 'ฟุตบอลโลก',
  timeoutMs: 15000,
  ...over,
});

export const quizRevealPayload = (over: Record<string, unknown> = {}) => ({
  questionIndex: 0,
  totalQuestions: 2,
  question: 'ใครยิงประตูมากที่สุดในโลกคัพ?',
  choices: { a: 'เมสซี่', b: 'โรนัลโด้', c: 'คลอเซ่', d: 'เปเล่' },
  correctChoice: 'c',
  category: 'ฟุตบอลโลก',
  results: [
    { pid: 'ME', nickname: 'สมชาย', choice: 'a', correct: false, points: 0 },
    { pid: 'P2', nickname: 'guest101', choice: 'c', correct: true, points: 720 },
    { pid: 'P3', nickname: 'มานี', choice: 'c', correct: true, points: 910 },
  ],
  scoreboard: [
    { nickname: 'มานี', avatar: PLAYERS.b.avatar, points: 910 },
    { nickname: 'guest101', avatar: null, points: 720 },
    { nickname: 'สมชาย', avatar: PLAYERS.me.avatar, points: 0 },
  ],
  ...over,
});

export const ENTITIES = [
  { id: 11, nameTh: 'เมสซี่', category: 'player' },
  { id: 12, nameTh: 'โรนัลโด้', category: 'player' },
  { id: 13, nameTh: 'เปป กวาร์ดิโอล่า', category: 'coach' },
];

export const whoamiStartedPayload = (over: Record<string, unknown> = {}) => ({
  others: [
    { pid: 'P2', nickname: 'guest101', avatar: null, entity: ENTITIES[0] },
    { pid: 'P3', nickname: 'มานี', avatar: PLAYERS.b.avatar, entity: ENTITIES[1] },
  ],
  entityChoices: ENTITIES,
  currentTurnId: 'ME',
  currentTurnNickname: 'สมชาย',
  nextTargetId: 'P2',
  nextTargetNickname: 'guest101',
  pendingQuestion: null,
  questionLog: [],
  finishedPids: [],
  turnsTaken: 0,
  maxTurns: 12,
  turnTimeoutMs: 30000,
  ...over,
});

export const whoamiTurnUpdatePayload = (over: Record<string, unknown> = {}) => {
  const { others: _others, entityChoices: _choices, ...turn } = whoamiStartedPayload();
  return { ...turn, meta: { type: 'question' }, ...over };
};

export const whoamiRevealPayload = (over: Record<string, unknown> = {}) => ({
  reveals: [
    { pid: 'ME', nickname: 'สมชาย', avatar: PLAYERS.me.avatar, entity: ENTITIES[2], guessedCorrectly: false },
    { pid: 'P2', nickname: 'guest101', avatar: null, entity: ENTITIES[0], guessedCorrectly: true },
    { pid: 'P3', nickname: 'มานี', avatar: PLAYERS.b.avatar, entity: ENTITIES[1], guessedCorrectly: false },
  ],
  scoreboard: [
    { nickname: 'guest101', avatar: null, points: 5 },
    { nickname: 'สมชาย', avatar: PLAYERS.me.avatar, points: 0 },
    { nickname: 'มานี', avatar: PLAYERS.b.avatar, points: 0 },
  ],
  readyTimeoutMs: 30000,
  ...over,
});

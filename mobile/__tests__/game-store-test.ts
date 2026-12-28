import { createSessionStore } from '../src/auth/session';
import { createMemoryStore } from '../src/auth/storage';
import { NOT_CONNECTED_MESSAGE, NO_RESPONSE_MESSAGE, REQUEST_TIMEOUT_MS, START_ROUND_GUARD_MS, createGameStore, normalizeRoomCode } from '../src/game/gameStore';
import { createRoomSessionStore } from '../src/game/roomSession';
import { PLAYERS, createFakeSocket, roomPayload } from '../test-utils/fakeSocket';
import { flush } from '../test-utils/harness';

// T-2101 · MA-6 · MA-13: store ของห้อง/เกมบน socket ปลอม — ทุกสถานะมาจาก event ของ server เท่านั้น
function setup({ connected = true, token = 'T' as string | null } = {}) {
  const fake = createFakeSocket({ connected });
  const local = createMemoryStore();
  const secure = createMemoryStore();
  const session = createSessionStore({ secure, local });
  const roomSession = createRoomSessionStore(local);
  const store = createGameStore({ socket: fake.socket, getPid: async () => 'ME', roomSession, session, now: () => 1_000 });
  return { fake, local, session, roomSession, store, token };
}

const stops: (() => void)[] = [];
afterEach(() => {
  while (stops.length) stops.pop()?.();
});

async function boot(opts?: Parameters<typeof setup>[0]) {
  const s = setup(opts);
  if (s.token) await s.session.save(s.token, 'guest');
  const stop = s.store.start();
  stops.push(stop);
  await flush();
  return { ...s, stop };
}

describe('game store — rooms (T-2101 · PN-12 · RC-1)', () => {
  it('wires listeners for the server events and connects the one app socket', async () => {
    const { fake, stop } = await boot();
    expect(fake.socket.connect).toHaveBeenCalled();
    for (const e of ['roomCreated', 'roomJoined', 'rejoined', 'rejoinFailed', 'playerListUpdate', 'gameError', 'playerReported', 'matchFound', 'queueUpdate', 'gameStarted', 'roundResult', 'quizQuestion', 'whoamiRoundStarted', 'whoamiReveal']) {
      expect(fake.listenerCount(e)).toBe(1);
    }
    stop();
    expect(fake.listenerCount('roomCreated')).toBe(0); // เลิกฟังครบ
  });

  it('createRoom sends pid + mode + clueRounds and NEVER a nickname; no Hard difficulty', async () => {
    const { fake, store } = await boot();
    store.actions.createRoom('blacksheep', 5);
    await flush();
    expect(fake.sent('createRoom')).toEqual([{ pid: 'ME', mode: 'blacksheep', clueRounds: 5, difficulty: 'standard' }]);
    expect(JSON.stringify(fake.sent('createRoom'))).not.toMatch(/nickname/);
    expect(store.get().pending).toBe('create');
  });

  it('clueRounds is only sent for blacksheep', async () => {
    const { fake, store } = await boot();
    store.actions.createRoom('quiz', 5);
    await flush();
    expect(fake.sent('createRoom')[0]).toMatchObject({ mode: 'quiz', clueRounds: undefined });
  });

  it('roomCreated → lobby as host, nickname from the server, rejoin token saved', async () => {
    const { fake, store, roomSession } = await boot();
    store.actions.createRoom('quiz');
    await flush();
    fake.fire('roomCreated', roomPayload({ mode: 'quiz' }));
    await flush();
    expect(store.get()).toMatchObject({ screen: 'lobby', code: 'AB12C', mode: 'quiz', isHost: true, myNickname: 'สมชาย', pending: null });
    expect(await roomSession.load()).toEqual({ code: 'AB12C', nickname: 'สมชาย', rejoinToken: 'RT-1', clueRounds: 3 });
  });

  it('joinRoom upper-cases and trims the 5-char code; bad codes never reach the server', async () => {
    const { fake, store } = await boot();
    store.actions.joinRoom('AB1');
    expect(store.get().notice?.text).toMatch(/5 ตัวอักษร/);
    expect(store.get().pending).toBeNull();
    store.actions.joinRoom(' ab 1 2c ');
    await flush();
    expect(fake.sent('joinRoom')).toEqual([{ code: 'AB12C', pid: 'ME' }]);
    expect(normalizeRoomCode(' a b\n')).toBe('AB');
  });

  it('roomJoined → lobby as non-host; playerListUpdate follows the server host flag', async () => {
    const { fake, store } = await boot();
    store.actions.joinRoom('AB12C');
    await flush();
    fake.fire('roomJoined', roomPayload({ isHost: false, players: [PLAYERS.a, { ...PLAYERS.me, id: 'ME', isHost: false }] }));
    expect(store.get()).toMatchObject({ screen: 'lobby', isHost: false });
    fake.fire('playerListUpdate', { players: [{ ...PLAYERS.a, isHost: false }, { ...PLAYERS.me, id: 'ME', isHost: true }] });
    expect(store.get().isHost).toBe(true);
    expect(store.get().players).toHaveLength(2);
  });

  it('a server rejection (gameError) clears the busy state and shows the server text', async () => {
    const { fake, store } = await boot();
    store.actions.joinRoom('ZZZZZ');
    await flush();
    expect(store.get().pending).toBe('join');
    fake.fire('gameError', { message: 'ไม่พบห้องนี้' });
    expect(store.get()).toMatchObject({ pending: null, screen: 'home' });
    expect(store.get().notice).toMatchObject({ kind: 'error', text: 'ไม่พบห้องนี้' });
  });

  it('no answer from the server → gives up after the timeout instead of spinning forever', async () => {
    jest.useFakeTimers();
    try {
      const { store } = await boot();
      store.actions.createRoom('quiz');
      await jest.advanceTimersByTimeAsync(0);
      expect(store.get().pending).toBe('create');
      await jest.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS + 1);
      expect(store.get().pending).toBeNull();
      expect(store.get().notice?.text).toBe(NO_RESPONSE_MESSAGE);
    } finally {
      jest.useRealTimers();
    }
  });

  it('does not send (and does not queue) while the socket is down', async () => {
    const { fake, store } = await boot({ connected: false });
    store.actions.createRoom('quiz');
    store.actions.joinRoom('AB12C');
    store.actions.joinQueue();
    store.actions.reportPlayer('P2');
    await flush();
    expect(fake.emitted.filter((e) => e.event !== 'rejoinRoom')).toEqual([]);
    expect(store.get().notice?.text).toBe(NOT_CONNECTED_MESSAGE);
    expect(store.get().screen).toBe('home');
  });

  it('leaveRoom emits leaveRoom, clears the saved room and everything of the room', async () => {
    const { fake, store, roomSession } = await boot();
    fake.fire('roomCreated', roomPayload());
    await flush();
    fake.fire('gameStarted', { category: 'c', yourWord: 'w', turnOrder: [], currentTurnNickname: 'a', currentTurnId: 'ME', isYourTurn: true, clueRoundNumber: 1, clueRoundsRequired: 3, turnTimeoutMs: 30000 });
    store.actions.leaveRoom();
    await flush();
    expect(fake.count('leaveRoom')).toBe(1);
    expect(store.get()).toMatchObject({ screen: 'home', code: null, mode: null, players: [], isHost: false, clue: null });
    expect(await roomSession.load()).toBeNull();
  });

  it('startRound emits once; if nothing happens in 5s it resyncs with rejoinRoom (B-1304)', async () => {
    jest.useFakeTimers();
    try {
      const { fake, store } = await boot();
      fake.fire('roomCreated', roomPayload());
      await jest.advanceTimersByTimeAsync(0);
      store.actions.startRound();
      expect(fake.count('startRound')).toBe(1);
      await jest.advanceTimersByTimeAsync(START_ROUND_GUARD_MS + 1);
      expect(fake.sent('rejoinRoom').at(-1)).toEqual({ code: 'AB12C', pid: 'ME', rejoinToken: 'RT-1' });
    } finally {
      jest.useRealTimers();
    }
  });

  it('startRound guard is cancelled once the game starts', async () => {
    jest.useFakeTimers();
    try {
      const { fake, store } = await boot();
      fake.fire('roomCreated', roomPayload());
      await jest.advanceTimersByTimeAsync(0);
      const before = fake.count('rejoinRoom');
      store.actions.startRound();
      fake.fire('quizQuestion', { questionIndex: 0, totalQuestions: 5, question: 'q', choices: { a: '1', b: '2', c: '3', d: '4' }, category: 'x', timeoutMs: 15000 });
      await jest.advanceTimersByTimeAsync(START_ROUND_GUARD_MS * 2);
      expect(fake.count('rejoinRoom')).toBe(before);
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('game store — reconnect grace and rejoin (MA-6 · B-1301…B-1303)', () => {
  it('on (re)connect with a saved room it sends rejoinRoom with the pid and rejoin token', async () => {
    const { fake, store, roomSession } = await boot({ connected: false });
    await roomSession.save({ code: 'AB12C', nickname: 'สมชาย', rejoinToken: 'RT-9' });
    fake.connect();
    await flush();
    expect(fake.sent('rejoinRoom')).toEqual([{ code: 'AB12C', pid: 'ME', rejoinToken: 'RT-9' }]);
    expect(store.get().connected).toBe(true);
    expect(store.get().myNickname).toBe('สมชาย');
  });

  it('nothing saved → no rejoin', async () => {
    const { fake } = await boot({ connected: false });
    fake.connect();
    await flush();
    expect(fake.count('rejoinRoom')).toBe(0);
  });

  it('a corrupt saved room is ignored', async () => {
    const { fake, local } = await boot({ connected: false });
    await local.setItem('futdiva.room', '{"code":"AB12C"');
    fake.connect();
    await flush();
    expect(fake.count('rejoinRoom')).toBe(0);
  });

  it('rejoined puts the player on the screen that matches the server status', async () => {
    const { fake, store } = await boot();
    const base = { code: 'AB12C', mode: 'blacksheep', isHost: false, players: [PLAYERS.a], difficulty: 'standard', clueRoundsRequired: 3 };
    fake.fire('rejoined', { ...base, status: 'lobby' });
    expect(store.get().screen).toBe('lobby');
    expect(store.get().notice).toMatchObject({ kind: 'success' });

    fake.fire('rejoined', { ...base, status: 'clue', category: 'c', yourWord: 'w', clues: [], currentTurnNickname: 'a', currentTurnId: 'P2', clueRoundNumber: 1, clueRoundsRequired: 3, isYourTurn: false, turnTimeoutMs: 30000 });
    expect(store.get()).toMatchObject({ screen: 'clue', clue: { yourWord: 'w', isYourTurn: false, deadline: 31_000 } });

    fake.fire('rejoined', { ...base, status: 'voting', clues: [], hasVoted: true, votesIn: 1, totalPlayers: 3 });
    expect(store.get()).toMatchObject({ screen: 'voting', votedFor: 'unknown', clue: null });

    fake.fire('rejoined', { ...base, status: 'reveal', result: { winner: 'x' }, readyCount: 1, totalPlayers: 3, readyTimeoutMs: 30000, alreadyReady: true });
    expect(store.get()).toMatchObject({ screen: 'result', result: { winner: 'x', alreadyReady: true, readyCount: 1 }, voting: null });

    fake.fire('rejoined', { ...base, status: 'question', questionIndex: 1, totalQuestions: 5, question: 'q', choices: {}, category: 'k', timeoutMs: 15000, hasAnswered: false });
    expect(store.get()).toMatchObject({ screen: 'question', quiz: { questionIndex: 1, myAnswer: null } });

    fake.fire('rejoined', { ...base, status: 'question_reveal', reveal: { correct: 'a' } });
    expect(store.get()).toMatchObject({ screen: 'quizReveal', quizReveal: { correct: 'a' }, quiz: null });

    fake.fire('rejoined', { ...base, status: 'quiz_over', scoreboard: [] });
    expect(store.get().screen).toBe('quizFinished');

    fake.fire('rejoined', { ...base, status: 'whoami_turn', others: [], entityChoices: [], currentTurnId: 'P2', currentTurnNickname: 'a', nextTargetId: 'ME', nextTargetNickname: 'x', pendingQuestion: null, questionLog: [], finishedPids: [], turnsTaken: 0, maxTurns: 10, turnTimeoutMs: 20000 });
    expect(store.get()).toMatchObject({ screen: 'whoamiTurn', whoami: { deadline: 21_000 } });

    fake.fire('rejoined', { ...base, status: 'whoami_reveal', result: { r: 1 }, readyCount: 0, totalPlayers: 3, readyTimeoutMs: 30000, alreadyReady: false });
    expect(store.get().screen).toBe('whoamiReveal');

    fake.fire('rejoined', { ...base, status: 'lobby' });
    expect(store.get()).toMatchObject({ screen: 'lobby', whoamiReveal: null, result: null });
  });

  it('rejoinFailed → clears the saved room, shows the server text, goes home', async () => {
    const { fake, store, roomSession } = await boot();
    fake.fire('roomCreated', roomPayload());
    await flush();
    fake.fire('rejoinFailed', { message: 'ไม่พบห้องหรือเซสชันหมดอายุ กรุณาเข้าห้องใหม่' });
    await flush();
    expect(store.get()).toMatchObject({ screen: 'home', code: null });
    expect(store.get().notice).toMatchObject({ kind: 'error', text: 'ไม่พบห้องหรือเซสชันหมดอายุ กรุณาเข้าห้องใหม่' });
    expect(await roomSession.load()).toBeNull();
  });

  // T-2720 · RM-18 · TP-RM18 ข้อ 8 — โหมด "ใครคือใคร" ปิดที่ server: แสดงข้อความของ server แล้วอยู่/กลับหน้าแรก ไม่ค้างตัวหมุน
  it('createRoom / joinRoom answered with "โหมดนี้ยังไม่เปิด" → shows that text and stays home, nothing left spinning', async () => {
    const { fake, store } = await boot();
    store.actions.createRoom('whoami');
    await flush();
    fake.fire('gameError', { message: 'โหมดนี้ยังไม่เปิด' });
    expect(store.get()).toMatchObject({ screen: 'home', pending: null, code: null });
    expect(store.get().notice).toMatchObject({ kind: 'error', text: 'โหมดนี้ยังไม่เปิด' });

    store.actions.joinRoom('AB12C');
    await flush();
    fake.fire('gameError', { message: 'โหมดนี้ยังไม่เปิด' });
    expect(store.get()).toMatchObject({ screen: 'home', pending: null });
  });

  it('rejoinFailed with "โหมดนี้ยังไม่เปิด" (a saved whoami room after the mode was closed) → forgets the room, shows the text, goes home', async () => {
    const { fake, store, roomSession } = await boot();
    fake.fire('roomCreated', roomPayload({ mode: 'whoami' }));
    await flush();
    expect(store.get().screen).toBe('lobby');
    fake.fire('rejoinFailed', { message: 'โหมดนี้ยังไม่เปิด' });
    await flush();
    expect(store.get()).toMatchObject({ screen: 'home', code: null, mode: null });
    expect(store.get().notice).toMatchObject({ kind: 'error', text: 'โหมดนี้ยังไม่เปิด' });
    expect(await roomSession.load()).toBeNull();
  });

  it('a dropped connection is shown as not connected; playerDisconnected warns', async () => {
    const { fake, store } = await boot();
    fake.drop();
    expect(store.get().connected).toBe(false);
    fake.fire('playerDisconnected', { nickname: 'มานี' });
    expect(store.get().notice).toMatchObject({ kind: 'warning', text: 'มานี หลุดการเชื่อมต่อ กำลังรอกลับมา...' });
  });

  it('signing out (token cleared) drops the room and its rejoin token; a new login does not inherit it', async () => {
    const { fake, store, session, roomSession } = await boot();
    fake.fire('roomCreated', roomPayload());
    await flush();
    expect(await roomSession.load()).not.toBeNull();
    await session.clear();
    await flush();
    expect(store.get()).toMatchObject({ screen: 'home', code: null });
    expect(await roomSession.load()).toBeNull();
  });
});

describe('game store — server state → screen (the flow is wired for batch 3)', () => {
  it('blacksheep: gameStarted → clue → cluePhaseComplete → voting → roundResult → backToLobby', async () => {
    const { fake, store } = await boot();
    fake.fire('roomCreated', roomPayload());
    fake.fire('gameStarted', { category: 'ตำแหน่ง', yourWord: 'กองหน้า', turnOrder: ['a'], currentTurnNickname: 'สมชาย', currentTurnId: 'ME', isYourTurn: true, clueRoundNumber: 1, clueRoundsRequired: 3, turnTimeoutMs: 30000 });
    expect(store.get()).toMatchObject({ screen: 'clue', turnTimeoutMs: 30000, clue: { yourWord: 'กองหน้า', isYourTurn: true, deadline: 31_000 } });

    fake.fire('clueSubmitted', { clues: [{ n: 1 }], currentTurnNickname: 'มานี', currentTurnId: 'P3', clueRoundNumber: 1, clueRoundsRequired: 3 });
    expect(store.get().clue).toMatchObject({ isYourTurn: false, currentTurnId: 'P3', clues: [{ n: 1 }] });

    fake.fire('cluePhaseComplete', { clues: [], players: [PLAYERS.me, PLAYERS.a] });
    expect(store.get()).toMatchObject({ screen: 'voting', voting: { totalPlayers: 2, hasVoted: false } });
    fake.fire('voteProgress', { votesIn: 1, totalPlayers: 2 });
    expect(store.get().voting).toMatchObject({ votesIn: 1 });

    fake.fire('votingInconclusive', { clues: [], currentTurnNickname: 'a', currentTurnId: 'P2', clueRoundNumber: 4, clueRoundsRequired: 5 });
    expect(store.get()).toMatchObject({ screen: 'clue', voting: null, clue: { roundNumber: 4, roundsRequired: 5 } });

    fake.fire('roundResult', { winner: 'x', readyTimeoutMs: 30000 });
    expect(store.get()).toMatchObject({ screen: 'result', result: { winner: 'x', readyCount: 0, alreadyReady: false, deadline: 31_000 } });
    fake.fire('readyProgress', { readyCount: 2, totalPlayers: 3 });
    expect(store.get().result).toMatchObject({ readyCount: 2, totalPlayers: 3 });

    fake.fire('backToLobby', { players: [{ ...PLAYERS.me, isHost: true }] });
    expect(store.get()).toMatchObject({ screen: 'lobby', result: null, clue: null, voting: null });
  });

  it('quiz and whoami phases; roundAborted returns everyone to the lobby and clears every mode state', async () => {
    const { fake, store } = await boot();
    fake.fire('roomJoined', roomPayload({ mode: 'quiz', isHost: false }));
    fake.fire('quizQuestion', { questionIndex: 0, totalQuestions: 5, question: 'q', choices: { a: '1', b: '2', c: '3', d: '4' }, category: 'x', timeoutMs: 15000 });
    expect(store.get()).toMatchObject({ screen: 'question', quiz: { deadline: 16_000, myAnswer: null } });
    fake.fire('answerProgress', { answersIn: 1, totalPlayers: 3 });
    expect(store.get().quiz?.answersIn).toBe(1);
    fake.fire('quizQuestionReveal', { correct: 'b' });
    expect(store.get()).toMatchObject({ screen: 'quizReveal', quizReveal: { correct: 'b' } });
    fake.fire('quizFinished', { scoreboard: [{ id: 'ME' }] });
    expect(store.get()).toMatchObject({ screen: 'quizFinished', quizFinal: { scoreboard: [{ id: 'ME' }] } });

    fake.fire('whoamiRoundStarted', { others: [], entityChoices: [], currentTurnId: 'P2', currentTurnNickname: 'a', nextTargetId: 'ME', nextTargetNickname: 'x', pendingQuestion: null, questionLog: [], finishedPids: [], turnsTaken: 0, maxTurns: 9, turnTimeoutMs: 20000 });
    expect(store.get().screen).toBe('whoamiTurn');
    fake.fire('whoamiTurnUpdate', { currentTurnId: 'ME', currentTurnNickname: 'x', nextTargetId: 'P2', nextTargetNickname: 'a', pendingQuestion: null, questionLog: [1], finishedPids: [], turnsTaken: 1, turnTimeoutMs: 20000 });
    expect(store.get().whoami).toMatchObject({ currentTurnId: 'ME', turnsTaken: 1, maxTurns: 9 });
    fake.fire('whoamiReveal', { results: [], readyTimeoutMs: 30000 });
    expect(store.get()).toMatchObject({ screen: 'whoamiReveal', whoami: null });

    fake.fire('roundAborted', { message: 'ผู้เล่นเหลือไม่พอ' });
    expect(store.get()).toMatchObject({ screen: 'lobby', whoamiReveal: null, quiz: null, quizFinal: null, quizReveal: null });
    expect(store.get().notice).toMatchObject({ kind: 'warning', text: 'ผู้เล่นเหลือไม่พอ' });
  });

  it('gameplay actions emit the same events as the old client and update optimistic flags', async () => {
    const { fake, store } = await boot();
    fake.fire('roomJoined', roomPayload({ mode: 'quiz', isHost: false }));
    fake.fire('quizQuestion', { questionIndex: 0, totalQuestions: 5, question: 'q', choices: {}, category: 'x', timeoutMs: 15000 });
    const a = store.actions;
    a.submitClue('ยิงไกล');
    a.skipTurn();
    a.submitVote('P2');
    a.submitAnswer('b');
    a.playAgain();
    a.askQuestion('P2', 'เล่นอังกฤษไหม');
    a.answerQuestion('yes');
    a.submitGuess(7);
    expect(fake.sent('submitClue')).toEqual(['ยิงไกล']);
    expect(fake.count('skipTurn')).toBe(1);
    expect(fake.sent('submitVote')).toEqual(['P2']);
    expect(fake.sent('submitAnswer')).toEqual(['b']);
    expect(fake.count('playAgain')).toBe(1);
    expect(fake.sent('whoamiAskQuestion')).toEqual([{ targetId: 'P2', question: 'เล่นอังกฤษไหม' }]);
    expect(fake.sent('whoamiAnswerQuestion')).toEqual(['yes']);
    expect(fake.sent('whoamiSubmitGuess')).toEqual([7]);
    expect(store.get().quiz?.myAnswer).toBe('b');
  });
});

describe('game store — free queue (T-2107 · MM-2 · MM-3)', () => {
  it('joinQueue switches to the queue screen at once and sends { pid, queue: "standard" }', async () => {
    const { fake, store } = await boot();
    store.actions.joinQueue();
    expect(store.get()).toMatchObject({ screen: 'queue', queue: null });
    await flush();
    expect(fake.sent('joinQueue')).toEqual([{ pid: 'ME', queue: 'standard' }]);
  });

  it('queueUpdate shows the server numbers only; leaving emits leaveQueue and returns home', async () => {
    const { fake, store } = await boot();
    store.actions.joinQueue();
    await flush();
    fake.fire('queueUpdate', { waiting: 2, needed: 3, position: 2, entryCoins: 0 });
    expect(store.get().queue).toEqual({ waiting: 2, needed: 3, position: 2, entryCoins: 0 });
    store.actions.leaveQueue();
    expect(fake.count('leaveQueue')).toBe(1);
    expect(store.get()).toMatchObject({ screen: 'home', queue: null });
  });

  it('server rejection while queued → back home with the server text (B-710)', async () => {
    const { fake, store } = await boot();
    store.actions.joinQueue();
    await flush();
    fake.fire('gameError', { message: 'ออกจากห้องปัจจุบันก่อนเข้าคิว' });
    expect(store.get().screen).toBe('home');
    expect(store.get().notice?.text).toBe('ออกจากห้องปัจจุบันก่อนเข้าคิว');
  });

  it('matchFound brings the player into the room (saved for rejoin); the game then starts on its own', async () => {
    const { fake, store, roomSession } = await boot();
    store.actions.joinQueue();
    await flush();
    fake.fire('matchFound', { ...roomPayload({ isHost: false }), matchmade: true, entryCoins: 0, balance: null });
    await flush();
    expect(store.get()).toMatchObject({ screen: 'lobby', queue: null, code: 'AB12C' });
    expect(await roomSession.load()).toMatchObject({ rejoinToken: 'RT-1' });
    fake.fire('gameStarted', { category: 'c', yourWord: 'w', turnOrder: [], currentTurnNickname: 'a', currentTurnId: 'P2', isYourTurn: false, clueRoundNumber: 1, clueRoundsRequired: 3, turnTimeoutMs: 30000 });
    expect(store.get().screen).toBe('clue');
  });

  it('matchFailed leaves the queue with a warning and does NOT re-enter the queue (MM-12)', async () => {
    const { fake, store } = await boot();
    store.actions.joinQueue();
    await flush();
    fake.fire('matchFailed', { message: 'จับคู่ไม่สำเร็จ' });
    expect(store.get()).toMatchObject({ screen: 'home', queue: null });
    expect(store.get().notice).toMatchObject({ kind: 'warning', text: 'จับคู่ไม่สำเร็จ' });
    await flush();
    expect(fake.count('joinQueue')).toBe(1);
  });

  it('losing the connection drops the queue screen (the server removes a disconnected socket from the queue)', async () => {
    const { fake, store } = await boot();
    store.actions.joinQueue();
    await flush();
    fake.drop();
    expect(store.get().screen).toBe('home');
  });
});

describe('game store — report (T-2104 · MD-11 · R-13)', () => {
  it('sends reportPlayer { reportedId } with the pid only — no name, user id or text', async () => {
    const { fake, store } = await boot();
    store.actions.reportPlayer('P2');
    expect(fake.sent('reportPlayer')).toEqual([{ reportedId: 'P2' }]);
  });

  it('shows the server confirmation and the server error text as-is (no cap number of our own)', async () => {
    const { fake, store } = await boot();
    fake.fire('playerReported', { reportedName: 'x', remaining: 2, message: 'ส่งรายงานให้ทีมงานตรวจแล้ว ขอบคุณที่ช่วยดูแลชุมชน' });
    expect(store.get().notice).toMatchObject({ kind: 'success', text: 'ส่งรายงานให้ทีมงานตรวจแล้ว ขอบคุณที่ช่วยดูแลชุมชน' });
    fake.fire('gameError', { message: 'รายงานได้สูงสุด 3 ครั้งต่อห้อง' });
    expect(store.get().notice).toMatchObject({ kind: 'error', text: 'รายงานได้สูงสุด 3 ครั้งต่อห้อง' });
    store.actions.dismissNotice();
    expect(store.get().notice).toBeNull();
  });
});

describe('game store — extra state the in-game screens use (T-2101 batch 3)', () => {
  const base = { code: 'AB12C', mode: 'blacksheep', isHost: false, players: [PLAYERS.a], difficulty: 'standard', clueRoundsRequired: 3 };

  it('keeps the turn order from gameStarted and takes the one the server sends after a rejoin (null from an older server)', async () => {
    const { fake, store } = await boot();
    fake.fire('gameStarted', { category: 'c', yourWord: 'w', turnOrder: ['a', 'b'], currentTurnNickname: 'a', currentTurnId: 'P2', isYourTurn: false, clueRoundNumber: 1, clueRoundsRequired: 3, turnTimeoutMs: 30000 });
    expect(store.get().clue?.turnOrder).toEqual(['a', 'b']);
    fake.fire('clueSubmitted', { clues: [], currentTurnNickname: 'b', currentTurnId: 'P3', clueRoundNumber: 1, clueRoundsRequired: 3 });
    expect(store.get().clue?.turnOrder).toEqual(['a', 'b']);
    const clue = { ...base, status: 'clue', category: 'c', yourWord: 'w', clues: [], currentTurnNickname: 'a', currentTurnId: 'P2', clueRoundNumber: 1, clueRoundsRequired: 3, isYourTurn: false, turnTimeoutMs: 30000 };
    fake.fire('rejoined', { ...clue, turnOrder: ['b', 'a'] });
    expect(store.get().clue?.turnOrder).toEqual(['b', 'a']);
    fake.fire('rejoined', clue);
    expect(store.get().clue?.turnOrder).toBeNull();
  });

  it('a rejoin during the vote still has the turn order when the vote goes back to clues', async () => {
    const { fake, store } = await boot();
    fake.fire('rejoined', { ...base, status: 'voting', category: 'c', yourWord: 'w', turnOrder: ['b', 'a'], clues: [], turnTimeoutMs: 30000, votesIn: 0, totalPlayers: 2, hasVoted: false, voteTimeoutMs: 60000 });
    fake.fire('votingInconclusive', { clues: [], currentTurnNickname: 'b', currentTurnId: 'P2', clueRoundNumber: 4, clueRoundsRequired: 5 });
    expect(store.get().screen).toBe('clue');
    expect(store.get().clue?.turnOrder).toEqual(['b', 'a']);
  });

  it('a rejoin into a reveal keeps the ready timeout (the countdown ring needs the total)', async () => {
    const { fake, store } = await boot();
    fake.fire('rejoined', { ...base, status: 'reveal', result: { outcome: 'villagers_win' }, readyCount: 1, totalPlayers: 3, readyTimeoutMs: 30000, alreadyReady: false });
    expect(store.get().result).toMatchObject({ readyTimeoutMs: 30000, deadline: 31_000 });
    fake.fire('rejoined', { ...base, status: 'whoami_reveal', result: { reveals: [], scoreboard: [] }, readyCount: 0, totalPlayers: 3, readyTimeoutMs: 30000, alreadyReady: false });
    expect(store.get().whoamiReveal).toMatchObject({ readyTimeoutMs: 30000 });
  });

  it('counts whoami turns (turnSeq) so a screen can tell this turn from the last one', async () => {
    const { fake, store } = await boot();
    const turn = { currentTurnId: 'P2', currentTurnNickname: 'a', nextTargetId: 'P3', nextTargetNickname: 'b', pendingQuestion: null, questionLog: [], finishedPids: [], turnsTaken: 0, maxTurns: 12, turnTimeoutMs: 30000 };
    fake.fire('whoamiRoundStarted', { others: [], entityChoices: [], ...turn });
    expect(store.get().whoami?.turnSeq).toBe(1);
    fake.fire('whoamiTurnUpdate', turn);
    fake.fire('whoamiTurnUpdate', turn);
    expect(store.get().whoami?.turnSeq).toBe(3);
  });
});

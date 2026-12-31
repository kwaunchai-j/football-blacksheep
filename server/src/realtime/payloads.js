const { blacksheepMode, quizMode } = require('../game/modes');
const { TIMER } = require('./timers');
const {
  ROOM_STATUS,
  CLUE_TURN_TIMEOUT_MS,
  VOTE_TIMEOUT_MS,
  READY_TIMEOUT_MS,
  QUIZ_QUESTION_TIMEOUT_MS,
} = require('../game/constants');

// ตัวแปลง "สถานะห้องฝั่ง server" -> "ข้อมูลที่ client ต้องใช้วาดหน้าจอ"
// ฟังก์ชันในไฟล์นี้ต้องบริสุทธิ์ (ไม่ emit, ไม่แก้ state) เพื่อให้ flow ต่างๆ เอาไปใช้ซ้ำได้ทุกที่

// ===== โหมดแกะดำ =====

function clueTurnPayload(room) {
  const turnId = blacksheepMode.currentTurnId(room);
  return {
    clues: room.clues,
    currentTurnNickname: room.nicknameOf(turnId),
    currentTurnId: turnId,
    clueRoundNumber: room.clueRoundsCompleted + 1,
    clueRoundsRequired: room.clueRoundsRequired,
  };
}

// หมวดและคำของเจ้าตัว (ส่งให้เจ้าตัวเท่านั้น) — แกะดำได้คำของแกะดำ ที่เหลือได้คำของคนหมู่มาก · ฟิลด์ชุดเดียวกันทั้งสองฝ่าย
function wordFields(room, pid) {
  return {
    category: room.entityPair.category,
    yourWord: pid === room.blacksheepId ? room.entityPair.blacksheepWord : room.entityPair.majorityWord,
  };
}

const turnOrderNames = (room) => room.turnOrder.map((id) => room.nicknameOf(id));

function gameStartedPayload(room, pid) {
  const turnId = blacksheepMode.currentTurnId(room);
  return {
    ...wordFields(room, pid),
    turnOrder: turnOrderNames(room),
    currentTurnNickname: room.nicknameOf(turnId),
    currentTurnId: turnId,
    isYourTurn: turnId === pid,
    clueRoundNumber: room.clueRoundsCompleted + 1,
    clueRoundsRequired: room.clueRoundsRequired,
    turnTimeoutMs: CLUE_TURN_TIMEOUT_MS,
  };
}

// ===== โหมดทายคำถาม =====

// ไม่ส่ง correct_choice เพราะยังไม่ถึงเวลาเฉลย
function quizQuestionPayload(room) {
  const question = quizMode.currentQuestion(room);
  return {
    questionIndex: room.quizIndex,
    totalQuestions: room.quizQuestions.length,
    question: question.question_th,
    choices: { a: question.choice_a, b: question.choice_b, c: question.choice_c, d: question.choice_d },
    category: question.category,
    timeoutMs: QUIZ_QUESTION_TIMEOUT_MS,
  };
}

// ===== โหมดใครคือใคร =====

// สิ่งที่ผู้เล่นคนนี้เห็น — ชื่อของตัวเอง (mine) เป็น null จนกว่าจะกดดูเอง ห้ามหลุดไปถึง client ก่อนนั้น
function whoamiView(room, pid) {
  return {
    others: [...room.assignments]
      .filter(([otherId]) => otherId !== pid)
      .map(([otherId, name]) => ({
        pid: otherId,
        nickname: room.nicknameOf(otherId),
        avatar: room.avatarOf(otherId),
        name,
        revealed: room.whoamiRevealed.has(otherId),
      })),
    mine: room.whoamiRevealed.has(pid) ? room.assignments.get(pid) : null,
  };
}

// ===== กลับเข้าห้อง (reconnect) =====

// ช่วงของเกมที่ client โชว์ตัวนับเวลา → ตัวจับเวลาของช่วงนั้น (ช่วงอื่นไม่ส่ง remainingMs)
const TIMER_BY_STATUS = {
  [ROOM_STATUS.CLUE]: TIMER.CLUE,
  [ROOM_STATUS.VOTING]: TIMER.VOTE,
  [ROOM_STATUS.QUESTION]: TIMER.QUIZ_QUESTION,
  [ROOM_STATUS.REVEAL]: TIMER.READY,
};

// ประกอบหน้าจอปัจจุบันของห้องให้ client ที่เพิ่งกลับมา ให้ตรงกับที่คนอื่นเห็นอยู่
// remainingMs = เวลาที่เหลือจริงของช่วงปัจจุบัน (ค่า timeoutMs/turnTimeoutMs/readyTimeoutMs ยังเป็นเวลาเต็มเหมือนเดิม · review.md #135)
function rejoinPayload(room, pid, timers) {
  const type = TIMER_BY_STATUS[room.status];
  const remainingMs = type && timers ? timers.remainingMs(type, room.code) : null;
  const state = rejoinState(room, pid);
  return remainingMs === null ? state : { ...state, remainingMs };
}

function rejoinState(room, pid) {
  const base = {
    code: room.code,
    mode: room.mode,
    isHost: pid === room.hostId,
    players: room.playerList(),
    status: room.status,
    difficulty: room.difficulty,
    clueRoundsRequired: room.initialClueRounds,
    maxPlayers: room.maxPlayers,
  };

  switch (room.status) {
    case ROOM_STATUS.CLUE:
      return {
        ...base,
        ...wordFields(room, pid),
        turnOrder: turnOrderNames(room),
        ...clueTurnPayload(room),
        isYourTurn: blacksheepMode.currentTurnId(room) === pid,
        turnTimeoutMs: CLUE_TURN_TIMEOUT_MS,
      };

    case ROOM_STATUS.VOTING:
      return {
        ...base,
        // โหวตไม่ชี้ขาดจะกลับไปให้คำใบ้ต่อโดย votingInconclusive ไม่ส่งของพวกนี้อีก — คนที่เพิ่งกลับเข้าห้องต้องได้ครบตั้งแต่ตอนนี้ (review.md #140)
        ...wordFields(room, pid),
        turnOrder: turnOrderNames(room),
        turnTimeoutMs: CLUE_TURN_TIMEOUT_MS,
        clueRoundsRequired: room.clueRoundsRequired,
        clues: room.clues,
        hasVoted: room.votes.has(pid),
        votesIn: room.votes.size,
        totalPlayers: room.turnOrder.length,
        voteTimeoutMs: VOTE_TIMEOUT_MS,
      };

    case ROOM_STATUS.REVEAL:
      return { ...base, result: room.lastResult, ...readyProgressPayload(room, pid) };

    case ROOM_STATUS.QUESTION:
      return { ...base, ...quizQuestionPayload(room), hasAnswered: room.quizAnswers.has(pid) };

    case ROOM_STATUS.QUESTION_REVEAL:
      return { ...base, reveal: room.quizLastReveal };

    case ROOM_STATUS.QUIZ_OVER:
      return { ...base, ...(room.quizFinalStandings || quizMode.finalStandings(room)) };

    case ROOM_STATUS.WHOAMI_PLAYING:
      return { ...base, ...whoamiView(room, pid) };

    default:
      return base;
  }
}

function readyProgressPayload(room, pid) {
  return {
    readyCount: room.readyPlayers.size,
    totalPlayers: room.playerCount(),
    readyTimeoutMs: READY_TIMEOUT_MS,
    alreadyReady: room.readyPlayers.has(pid),
  };
}

module.exports = {
  clueTurnPayload,
  gameStartedPayload,
  quizQuestionPayload,
  whoamiView,
  rejoinPayload,
};

const { blacksheepMode, quizMode, whoamiMode } = require('../game/modes');
const {
  ROOM_STATUS,
  CLUE_TURN_TIMEOUT_MS,
  READY_TIMEOUT_MS,
  QUIZ_QUESTION_TIMEOUT_MS,
  WHOAMI_MAX_TURNS,
  WHOAMI_TURN_TIMEOUT_MS,
} = require('../game/constants');

// ตัวแปลง "สถานะห้องฝั่ง server" -> "ข้อมูลที่ client ต้องใช้วาดหน้าจอ"
// ฟังก์ชันในไฟล์นี้ต้องบริสุทธิ์ (ไม่ emit, ไม่แก้ state) เพื่อให้ flow ต่างๆ เอาไปใช้ซ้ำได้ทุกที่

function entityView(entity) {
  return entity ? { id: entity.id, nameTh: entity.name_th, category: entity.category } : null;
}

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

// คำที่ได้ต่างกันรายบุคคล — แกะดำได้คำของแกะดำ ที่เหลือได้คำของคนหมู่มาก
function gameStartedPayload(room, pid) {
  const turnId = blacksheepMode.currentTurnId(room);
  return {
    category: room.entityPair.category,
    yourWord: pid === room.blacksheepId ? room.entityPair.blacksheepWord : room.entityPair.majorityWord,
    turnOrder: room.turnOrder.map((id) => room.nicknameOf(id)),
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

// เห็นทุกคนในห้องเหมือนกันหมด (ไม่มีข้อมูลลับ — ตัวตนของแต่ละคนถูกส่งแยกไปครั้งเดียวตอนเริ่มรอบ/reconnect เท่านั้น)
function whoamiTurnPayload(room) {
  const currentId = whoamiMode.currentTurnId(room);
  const nextTargetId = whoamiMode.nextTargetId(room);
  return {
    currentTurnId: currentId,
    currentTurnNickname: room.nicknameOf(currentId),
    nextTargetId,
    nextTargetNickname: room.nicknameOf(nextTargetId),
    pendingQuestion: room.pendingQuestion
      ? {
          askerId: room.pendingQuestion.askerId,
          askerNickname: room.nicknameOf(room.pendingQuestion.askerId),
          targetId: room.pendingQuestion.targetId,
          targetNickname: room.nicknameOf(room.pendingQuestion.targetId),
          question: room.pendingQuestion.question,
        }
      : null,
    questionLog: room.questionLog,
    finishedPids: [...room.finishedPids],
    turnsTaken: room.whoamiTurnsTaken,
    maxTurns: WHOAMI_MAX_TURNS,
    turnTimeoutMs: WHOAMI_TURN_TIMEOUT_MS,
  };
}

// ตัวตนของ "คนอื่น" เท่านั้น (ของตัวเองต้องไม่หลุดไปถึง client ของเจ้าตัว)
function whoamiSecretPayload(room, pid) {
  return {
    others: room.whoamiTurnOrder
      .filter((otherId) => otherId !== pid)
      .map((otherId) => ({
        pid: otherId,
        nickname: room.nicknameOf(otherId),
        avatar: room.avatarOf(otherId),
        entity: entityView(room.whoamiEntities.get(room.assignments.get(otherId))),
      })),
    entityChoices: [...room.whoamiEntities.values()].map(entityView),
  };
}

// ===== กลับเข้าห้อง (reconnect) =====

// ประกอบหน้าจอปัจจุบันของห้องให้ client ที่เพิ่งกลับมา ให้ตรงกับที่คนอื่นเห็นอยู่
function rejoinPayload(room, pid) {
  const base = {
    code: room.code,
    mode: room.mode,
    isHost: pid === room.hostId,
    players: room.playerList(),
    status: room.status,
    difficulty: room.difficulty,
    clueRoundsRequired: room.initialClueRounds,
  };

  switch (room.status) {
    case ROOM_STATUS.CLUE:
      return {
        ...base,
        category: room.entityPair.category,
        yourWord: pid === room.blacksheepId ? room.entityPair.blacksheepWord : room.entityPair.majorityWord,
        ...clueTurnPayload(room),
        isYourTurn: blacksheepMode.currentTurnId(room) === pid,
        turnTimeoutMs: CLUE_TURN_TIMEOUT_MS,
      };

    case ROOM_STATUS.VOTING:
      return {
        ...base,
        clues: room.clues,
        hasVoted: room.votes.has(pid),
        votesIn: room.votes.size,
        totalPlayers: room.turnOrder.length,
      };

    case ROOM_STATUS.REVEAL:
      return { ...base, result: room.lastResult, ...readyProgressPayload(room, pid) };

    case ROOM_STATUS.QUESTION:
      return { ...base, ...quizQuestionPayload(room), hasAnswered: room.quizAnswers.has(pid) };

    case ROOM_STATUS.QUESTION_REVEAL:
      return { ...base, reveal: room.quizLastReveal };

    case ROOM_STATUS.QUIZ_OVER:
      return { ...base, scoreboard: room.scoreboard() };

    case ROOM_STATUS.WHOAMI_TURN:
      return { ...base, ...whoamiSecretPayload(room, pid), ...whoamiTurnPayload(room) };

    case ROOM_STATUS.WHOAMI_REVEAL:
      return { ...base, result: room.whoamiLastResult, ...readyProgressPayload(room, pid) };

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
  whoamiTurnPayload,
  whoamiSecretPayload,
  rejoinPayload,
};

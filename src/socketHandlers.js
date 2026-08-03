const {
  GameManager,
  MIN_PLAYERS,
  CLUE_TURN_TIMEOUT_MS,
  READY_TIMEOUT_MS,
  RECONNECT_GRACE_MS,
  QUIZ_QUESTION_TIMEOUT_MS,
  WHOAMI_TURN_TIMEOUT_MS,
  WHOAMI_MAX_TURNS,
} = require('./gameManager');

const QUESTION_REVEAL_DISPLAY_MS = 4000;
const ROOM_MODES = ['blacksheep', 'quiz', 'whoami'];

const gm = new GameManager();
const clueTimers = new Map(); // roomCode -> Timeout
const readyTimers = new Map(); // roomCode -> Timeout
const disconnectTimers = new Map(); // `${roomCode}:${pid}` -> Timeout
const questionTimers = new Map(); // roomCode -> Timeout (โหมด quiz: หมดเวลาต่อข้อ)
const questionRevealTimers = new Map(); // roomCode -> Timeout (โหมด quiz: โชว์เฉลยแล้วไปข้อถัดไปอัตโนมัติ)
const whoamiTurnTimers = new Map(); // roomCode -> Timeout (โหมด whoami: หมดเวลาต่อตา ไม่ถาม/ไม่ทาย/ไม่ตอบ)

function safe(socket, fn) {
  return async (...args) => {
    try {
      await fn(...args);
    } catch (err) {
      console.error('Socket handler error:', err);
      socket.emit('gameError', { message: err.message || 'เกิดข้อผิดพลาด' });
    }
  };
}

// pid คือ session id ที่ client สุ่มเก็บไว้ใน localStorage เอง ใช้แทน socket.id
// เพื่อให้กลับเข้าที่นั่งเดิมในห้องได้หลังเน็ตหลุด/รีเฟรชหน้า (ดูฝั่ง client ใน client/src/socket.js)
function sanitizePid(pid) {
  const s = String(pid || '').trim();
  if (!s || s.length > 100) return null;
  return s;
}

function broadcastPlayers(io, room) {
  io.to(room.code).emit('playerListUpdate', { players: room.playerList() });
}

function clearClueTimer(code) {
  const timer = clueTimers.get(code);
  if (timer) {
    clearTimeout(timer);
    clueTimers.delete(code);
  }
}

function scheduleClueTimer(io, code) {
  clearClueTimer(code);
  const timer = setTimeout(() => handleClueTimeout(io, code), CLUE_TURN_TIMEOUT_MS);
  clueTimers.set(code, timer);
}

// ใช้ร่วมกันระหว่างหมดเวลาอัตโนมัติ (handleClueTimeout) และกดข้ามตาเอง (skipTurn) เพราะ broadcast เหมือนกันทุกอย่าง
// ต่างแค่ข้อความ toast (ดู voluntary flag ที่ client)
function broadcastClueSkipResult(io, code, result) {
  if (!result) return;
  const { room, roundDone, skippedNickname, voluntary } = result;
  io.to(code).emit('clueTimedOut', { skippedNickname, voluntary });
  if (roundDone) {
    io.to(code).emit('cluePhaseComplete', { clues: room.clues, players: room.playerList() });
  } else {
    io.to(code).emit('clueSubmitted', {
      clues: room.clues,
      currentTurnNickname: room.nicknameOf(room.turnOrder[room.currentTurnIndex]),
      currentTurnId: room.turnOrder[room.currentTurnIndex],
      clueRoundNumber: room.clueRoundsCompleted + 1,
      clueRoundsRequired: room.clueRoundsRequired,
    });
    scheduleClueTimer(io, code);
  }
}

async function handleClueTimeout(io, code) {
  clueTimers.delete(code);
  const result = gm.skipClueTurn(code, 'timeout');
  broadcastClueSkipResult(io, code, result);
}

function clearReadyTimer(code) {
  const timer = readyTimers.get(code);
  if (timer) {
    clearTimeout(timer);
    readyTimers.delete(code);
  }
}

function scheduleReadyTimer(io, code) {
  clearReadyTimer(code);
  const timer = setTimeout(() => handleReadyTimeout(io, code), READY_TIMEOUT_MS);
  readyTimers.set(code, timer);
}

function handleReadyTimeout(io, code) {
  readyTimers.delete(code);
  const room = gm.getRoom(code);
  if (!room || (room.status !== 'reveal' && room.status !== 'whoami_reveal')) return;
  gm.backToLobby(code);
  io.to(code).emit('roundAborted', {
    message: 'มีผู้เล่นไม่กดพร้อมทันเวลา กลับสู่ห้องรอ',
  });
  broadcastPlayers(io, room);
}

function clearQuestionTimer(code) {
  const timer = questionTimers.get(code);
  if (timer) {
    clearTimeout(timer);
    questionTimers.delete(code);
  }
}

function scheduleQuestionTimer(io, code) {
  clearQuestionTimer(code);
  const timer = setTimeout(() => handleQuestionTimeout(io, code), QUIZ_QUESTION_TIMEOUT_MS);
  questionTimers.set(code, timer);
}

async function handleQuestionTimeout(io, code) {
  questionTimers.delete(code);
  const room = gm.getRoom(code);
  if (!room || room.status !== 'question') return;
  await resolveAndBroadcastQuizQuestion(io, code);
}

function clearQuestionRevealTimer(code) {
  const timer = questionRevealTimers.get(code);
  if (timer) {
    clearTimeout(timer);
    questionRevealTimers.delete(code);
  }
}

function scheduleQuestionRevealTimer(io, code) {
  clearQuestionRevealTimer(code);
  const timer = setTimeout(() => handleQuestionRevealTimeout(io, code), QUESTION_REVEAL_DISPLAY_MS);
  questionRevealTimers.set(code, timer);
}

function handleQuestionRevealTimeout(io, code) {
  questionRevealTimers.delete(code);
  const room = gm.getRoom(code);
  if (!room || room.status !== 'question_reveal') return;
  const { finished } = gm.advanceQuizQuestion(code);
  if (finished) {
    io.to(code).emit('quizFinished', { scoreboard: room.scoreboard() });
  } else {
    broadcastQuizQuestion(io, room);
  }
}

// ส่งคำถามข้อปัจจุบันให้ทุกคนในห้อง (ไม่ส่ง correct_choice เพราะยังไม่ถึงเวลาเฉลย)
function broadcastQuizQuestion(io, room) {
  const q = gm.currentQuizQuestion(room);
  io.to(room.code).emit('quizQuestion', {
    questionIndex: room.quizIndex,
    totalQuestions: room.quizQuestions.length,
    question: q.question_th,
    choices: { a: q.choice_a, b: q.choice_b, c: q.choice_c, d: q.choice_d },
    category: q.category,
    timeoutMs: QUIZ_QUESTION_TIMEOUT_MS,
  });
  scheduleQuestionTimer(io, room.code);
}

// ปิดรับคำตอบข้อปัจจุบัน (เรียกทั้งตอนหมดเวลา และตอนทุกคนตอบครบก่อนเวลา) แล้วส่งเฉลยให้ทุกคน
async function resolveAndBroadcastQuizQuestion(io, code) {
  clearQuestionTimer(code);
  const reveal = gm.resolveQuizQuestion(code);
  io.to(code).emit('quizQuestionReveal', reveal);
  scheduleQuestionRevealTimer(io, code);
}

function clearWhoamiTurnTimer(code) {
  const timer = whoamiTurnTimers.get(code);
  if (timer) {
    clearTimeout(timer);
    whoamiTurnTimers.delete(code);
  }
}

function scheduleWhoamiTurnTimer(io, code) {
  clearWhoamiTurnTimer(code);
  const timer = setTimeout(() => handleWhoamiTurnTimeout(io, code), WHOAMI_TURN_TIMEOUT_MS);
  whoamiTurnTimers.set(code, timer);
}

async function handleWhoamiTurnTimeout(io, code) {
  whoamiTurnTimers.delete(code);
  const result = gm.skipWhoamiTurn(code);
  if (!result) return;
  const { room, finished } = result;
  if (finished) {
    await finishWhoamiRound(io, code);
  } else {
    broadcastWhoamiTurnUpdate(io, room, { type: 'timeout' });
    scheduleWhoamiTurnTimer(io, code);
  }
}

// เห็นทุกคนในห้องเหมือนกันหมด (ไม่มีข้อมูลลับ — ตัวตนของแต่ละคนถูกส่งแยกไปครั้งเดียวตอนเริ่มรอบ/reconnect เท่านั้น)
function buildWhoamiTurnPayload(room) {
  const nextTargetId = gm.getWhoamiNextTarget(room);
  return {
    currentTurnId: room.whoamiTurnOrder[room.whoamiTurnIndex],
    currentTurnNickname: room.nicknameOf(room.whoamiTurnOrder[room.whoamiTurnIndex]),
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

function broadcastWhoamiTurnUpdate(io, room, meta = {}) {
  io.to(room.code).emit('whoamiTurnUpdate', { ...buildWhoamiTurnPayload(room), meta });
}

// ส่งตัวตนของ "คนอื่น" ให้แต่ละคนแยกกัน (ไม่ส่งของตัวเอง) ตอนเริ่มรอบใหม่
function sendPersonalizedWhoamiStart(io, room) {
  const entityChoices = [...room.whoamiEntities.values()].map((e) => ({ id: e.id, nameTh: e.name_th, category: e.category }));
  for (const pid of room.whoamiTurnOrder) {
    const socketId = room.socketIdOf(pid);
    if (!socketId) continue; // หลุดการเชื่อมต่ออยู่ในช่วง grace period จะได้ข้อมูลตอน rejoin แทน
    const others = room.whoamiTurnOrder
      .filter((otherId) => otherId !== pid)
      .map((otherId) => {
        const entity = room.whoamiEntities.get(room.assignments.get(otherId));
        return {
          pid: otherId,
          nickname: room.nicknameOf(otherId),
          entity: entity ? { id: entity.id, nameTh: entity.name_th, category: entity.category } : null,
        };
      });
    io.to(socketId).emit('whoamiRoundStarted', {
      others,
      entityChoices,
      ...buildWhoamiTurnPayload(room),
    });
  }
  scheduleWhoamiTurnTimer(io, room.code);
}

async function finishWhoamiRound(io, code) {
  const result = await gm.resolveWhoamiRound(code);
  io.to(code).emit('whoamiReveal', { ...result, readyTimeoutMs: READY_TIMEOUT_MS });
  scheduleReadyTimer(io, code);
}

function clearDisconnectTimer(code, pid) {
  const key = `${code}:${pid}`;
  const timer = disconnectTimers.get(key);
  if (timer) {
    clearTimeout(timer);
    disconnectTimers.delete(key);
  }
}

function scheduleDisconnectTimer(io, code, pid) {
  clearDisconnectTimer(code, pid);
  const key = `${code}:${pid}`;
  const timer = setTimeout(() => finalizeDisconnect(io, code, pid), RECONNECT_GRACE_MS);
  disconnectTimers.set(key, timer);
}

// ใช้ร่วมกันระหว่าง finalizeDisconnect (หลุดการเชื่อมต่อเกิน grace period) และ leaveRoom (ผู้เล่นกดออกเอง)
// ทั้งสองทางเรียก gm.removePlayer มาก่อนแล้ว ฟังก์ชันนี้แค่จัดการ side effect ที่ตามมาให้เหมือนกัน
async function applyRemovalOutcome(io, code, outcome) {
  if (!outcome || !outcome.room) return;
  const {
    room,
    roundAborted,
    cluePhaseUpdate,
    cluePhaseJustEnded,
    votingNowComplete,
    readyNowComplete,
    quizQuestionNowComplete,
    whoamiTurnUpdated,
    whoamiRoundFinished,
  } = outcome;

  if (roundAborted) {
    clearClueTimer(code);
    clearReadyTimer(code);
    clearQuestionTimer(code);
    clearQuestionRevealTimer(code);
    clearWhoamiTurnTimer(code);
    io.to(room.code).emit('roundAborted', {
      message: `ผู้เล่นออกจากห้องจนเหลือน้อยกว่า ${MIN_PLAYERS} คน รอบนี้ถูกยกเลิก`,
    });
  } else if (cluePhaseUpdate) {
    io.to(room.code).emit('clueSubmitted', cluePhaseUpdate);
    scheduleClueTimer(io, code);
  } else if (cluePhaseJustEnded) {
    // ตาสุดท้ายในเฟสให้คำใบ้หลุดออกไป ข้ามไปเฟสโหวตทันที
    clearClueTimer(code);
    io.to(room.code).emit('cluePhaseComplete', { clues: room.clues, players: room.playerList() });
  }

  if (votingNowComplete) {
    io.to(room.code).emit('voteProgress', { votesIn: room.votes.size, totalPlayers: room.turnOrder.length });
    await finishRound(io, code);
  }

  if (readyNowComplete) {
    clearReadyTimer(code);
    await gm.continueToNextRound(code);
    if (room.mode === 'whoami') {
      sendPersonalizedWhoamiStart(io, room);
    } else {
      sendPersonalizedGameStart(io, room);
    }
  }

  if (quizQuestionNowComplete) {
    io.to(room.code).emit('answerProgress', { answersIn: room.quizAnswers.size, totalPlayers: room.players.size });
    await resolveAndBroadcastQuizQuestion(io, code);
  }

  if (whoamiRoundFinished) {
    clearWhoamiTurnTimer(code);
    await finishWhoamiRound(io, code);
  } else if (whoamiTurnUpdated) {
    clearWhoamiTurnTimer(code);
    broadcastWhoamiTurnUpdate(io, room, { type: 'player_left' });
    scheduleWhoamiTurnTimer(io, code);
  }

  broadcastPlayers(io, room);
}

// เรียกเมื่อผู้เล่นหลุดการเชื่อมต่อเกิน RECONNECT_GRACE_MS โดยไม่กลับมา (rejoinRoom) ทัน
// ตัดผู้เล่นออกจากห้องจริง พร้อม side effect เดียวกับตอน disconnect แบบเดิม (ก่อนมี reconnect)
async function finalizeDisconnect(io, code, pid) {
  disconnectTimers.delete(`${code}:${pid}`);
  const outcome = gm.removePlayer(code, pid);
  await applyRemovalOutcome(io, code, outcome);
}

function sendPersonalizedGameStart(io, room) {
  for (const pid of room.turnOrder) {
    const socketId = room.socketIdOf(pid);
    if (!socketId) continue; // หลุดการเชื่อมต่ออยู่ในช่วง grace period จะได้ข้อมูลตอน rejoin แทน
    const word = pid === room.blacksheepId ? room.entityPair.blacksheep_word : room.entityPair.majority_word;
    io.to(socketId).emit('gameStarted', {
      category: room.entityPair.category,
      yourWord: word,
      turnOrder: room.turnOrder.map((id) => room.nicknameOf(id)),
      currentTurnNickname: room.nicknameOf(room.turnOrder[room.currentTurnIndex]),
      currentTurnId: room.turnOrder[room.currentTurnIndex],
      isYourTurn: room.turnOrder[room.currentTurnIndex] === pid,
      clueRoundNumber: room.clueRoundsCompleted + 1,
      clueRoundsRequired: room.clueRoundsRequired,
      turnTimeoutMs: CLUE_TURN_TIMEOUT_MS,
    });
  }
  scheduleClueTimer(io, room.code);
}

async function finishRound(io, code) {
  const result = await gm.resolveRound(code);

  if (result.inconclusive) {
    io.to(code).emit('votingInconclusive', {
      voteCounts: result.voteCounts,
      clues: result.clues,
      clueRoundNumber: result.clueRoundNumber,
      clueRoundsRequired: result.clueRoundsRequired,
      currentTurnNickname: result.currentTurnNickname,
      currentTurnId: result.currentTurnId,
    });
    scheduleClueTimer(io, code);
    return;
  }

  io.to(code).emit('roundResult', {
    outcome: result.outcome,
    eliminatedNickname: result.eliminatedNickname,
    blacksheepNickname: result.blacksheepNickname,
    majorityWord: result.majorityWord,
    blacksheepWord: result.blacksheepWord,
    category: result.category,
    pointsAwarded: result.pointsAwarded,
    scoreboard: result.scoreboard,
    readyTimeoutMs: READY_TIMEOUT_MS,
  });
  scheduleReadyTimer(io, code);
}

// สร้าง payload สำหรับ client ที่ rejoin กลับมา ให้ตรงกับหน้าจอปัจจุบันของห้อง
function buildRejoinPayload(room, pid) {
  const base = {
    code: room.code,
    mode: room.mode,
    isHost: pid === room.hostId,
    players: room.playerList(),
    status: room.status,
    clueRoundsRequired: room.initialClueRounds,
  };

  if (room.status === 'clue') {
    const word = pid === room.blacksheepId ? room.entityPair.blacksheep_word : room.entityPair.majority_word;
    return {
      ...base,
      category: room.entityPair.category,
      yourWord: word,
      clues: room.clues,
      currentTurnNickname: room.nicknameOf(room.turnOrder[room.currentTurnIndex]),
      currentTurnId: room.turnOrder[room.currentTurnIndex],
      isYourTurn: room.turnOrder[room.currentTurnIndex] === pid,
      clueRoundNumber: room.clueRoundsCompleted + 1,
      clueRoundsRequired: room.clueRoundsRequired,
      turnTimeoutMs: CLUE_TURN_TIMEOUT_MS,
    };
  }

  if (room.status === 'voting') {
    return {
      ...base,
      clues: room.clues,
      hasVoted: room.votes.has(pid),
      votesIn: room.votes.size,
      totalPlayers: room.turnOrder.length,
    };
  }

  if (room.status === 'reveal') {
    return {
      ...base,
      result: room.lastResult,
      readyCount: room.readyPlayers.size,
      totalPlayers: room.players.size,
      readyTimeoutMs: READY_TIMEOUT_MS,
      alreadyReady: room.readyPlayers.has(pid),
    };
  }

  if (room.status === 'question') {
    const q = gm.currentQuizQuestion(room);
    return {
      ...base,
      questionIndex: room.quizIndex,
      totalQuestions: room.quizQuestions.length,
      question: q.question_th,
      choices: { a: q.choice_a, b: q.choice_b, c: q.choice_c, d: q.choice_d },
      category: q.category,
      timeoutMs: QUIZ_QUESTION_TIMEOUT_MS,
      hasAnswered: room.quizAnswers.has(pid),
    };
  }

  if (room.status === 'question_reveal') {
    return { ...base, reveal: room.quizLastReveal };
  }

  if (room.status === 'quiz_over') {
    return { ...base, scoreboard: room.scoreboard() };
  }

  if (room.status === 'whoami_turn') {
    const entityChoices = [...room.whoamiEntities.values()].map((e) => ({ id: e.id, nameTh: e.name_th, category: e.category }));
    const others = room.whoamiTurnOrder
      .filter((otherId) => otherId !== pid)
      .map((otherId) => {
        const entity = room.whoamiEntities.get(room.assignments.get(otherId));
        return {
          pid: otherId,
          nickname: room.nicknameOf(otherId),
          entity: entity ? { id: entity.id, nameTh: entity.name_th, category: entity.category } : null,
        };
      });
    return {
      ...base,
      others,
      entityChoices,
      ...buildWhoamiTurnPayload(room),
    };
  }

  if (room.status === 'whoami_reveal') {
    return {
      ...base,
      result: room.whoamiLastResult,
      readyCount: room.readyPlayers.size,
      totalPlayers: room.players.size,
      readyTimeoutMs: READY_TIMEOUT_MS,
      alreadyReady: room.readyPlayers.has(pid),
    };
  }

  return base;
}

module.exports = function registerSocketHandlers(io) {
  io.on('connection', (socket) => {
    socket.on(
      'createRoom',
      safe(socket, ({ nickname: nicknameRaw, pid: pidRaw, mode: modeRaw, clueRounds: clueRoundsRaw } = {}) => {
        const nickname = String(nicknameRaw || '').trim().slice(0, 20);
        const pid = sanitizePid(pidRaw);
        const mode = ROOM_MODES.includes(modeRaw) ? modeRaw : 'blacksheep';
        const clueRounds = Number.isInteger(clueRoundsRaw) ? clueRoundsRaw : undefined;
        if (!nickname) throw new Error('กรุณาใส่ชื่อเล่น');
        if (!pid) throw new Error('เซสชันไม่ถูกต้อง กรุณารีเฟรชหน้า');
        const room = gm.createRoom(pid, socket.id, nickname, mode, clueRounds);
        socket.join(room.code);
        socket.data.roomCode = room.code;
        socket.data.pid = pid;
        socket.emit('roomCreated', {
          code: room.code,
          players: room.playerList(),
          isHost: true,
          mode: room.mode,
          clueRoundsRequired: room.initialClueRounds,
        });
      })
    );

    socket.on(
      'joinRoom',
      safe(socket, ({ code, nickname, pid: pidRaw } = {}) => {
        const trimmedNickname = String(nickname || '').trim().slice(0, 20);
        const pid = sanitizePid(pidRaw);
        if (!trimmedNickname) throw new Error('กรุณาใส่ชื่อเล่น');
        if (!pid) throw new Error('เซสชันไม่ถูกต้อง กรุณารีเฟรชหน้า');
        const room = gm.joinRoom(code, pid, socket.id, trimmedNickname);
        socket.join(room.code);
        socket.data.roomCode = room.code;
        socket.data.pid = pid;
        socket.emit('roomJoined', {
          code: room.code,
          players: room.playerList(),
          isHost: pid === room.hostId,
          mode: room.mode,
          clueRoundsRequired: room.initialClueRounds,
        });
        socket.to(room.code).emit('playerListUpdate', { players: room.playerList() });
      })
    );

    socket.on('rejoinRoom', async ({ code, pid: pidRaw } = {}) => {
      const pid = sanitizePid(pidRaw);
      const roomCode = String(code || '').trim().toUpperCase();
      if (!pid || !roomCode) {
        socket.emit('rejoinFailed', { message: 'ไม่สามารถกลับเข้าห้องได้' });
        return;
      }
      try {
        const room = gm.rejoinRoom(roomCode, pid, socket.id);
        if (!room) {
          socket.emit('rejoinFailed', { message: 'ไม่พบห้องหรือเซสชันหมดอายุ กรุณาเข้าห้องใหม่' });
          return;
        }
        clearDisconnectTimer(roomCode, pid);
        socket.join(room.code);
        socket.data.roomCode = room.code;
        socket.data.pid = pid;
        socket.emit('rejoined', buildRejoinPayload(room, pid));
        io.to(room.code).emit('playerListUpdate', { players: room.playerList() });
      } catch (err) {
        socket.emit('rejoinFailed', { message: err.message || 'เกิดข้อผิดพลาดในการกลับเข้าห้อง' });
      }
    });

    socket.on(
      'startRound',
      safe(socket, async () => {
        const code = socket.data.roomCode;
        if (!code) throw new Error('คุณยังไม่ได้อยู่ในห้อง');
        const room = gm.getRoom(code);
        if (!room) throw new Error('ไม่พบห้องนี้');
        if (socket.data.pid !== room.hostId) throw new Error('เฉพาะหัวห้องเท่านั้นที่เริ่มเกมได้');
        if (room.mode === 'quiz') {
          await gm.startQuizRound(code);
          broadcastQuizQuestion(io, room);
        } else if (room.mode === 'whoami') {
          await gm.startWhoamiRound(code);
          sendPersonalizedWhoamiStart(io, room);
        } else {
          await gm.startRound(code);
          sendPersonalizedGameStart(io, room);
        }
      })
    );

    socket.on(
      'whoamiAskQuestion',
      safe(socket, ({ targetId, question } = {}) => {
        const code = socket.data.roomCode;
        if (!code) throw new Error('คุณยังไม่ได้อยู่ในห้อง');
        const room = gm.askQuestion(code, socket.data.pid, targetId, question);
        clearWhoamiTurnTimer(code);
        broadcastWhoamiTurnUpdate(io, room, { type: 'question' });
        scheduleWhoamiTurnTimer(io, code);
      })
    );

    socket.on(
      'whoamiAnswerQuestion',
      safe(socket, async (answer) => {
        const code = socket.data.roomCode;
        if (!code) throw new Error('คุณยังไม่ได้อยู่ในห้อง');
        const { room, roundFinished } = gm.answerQuestion(code, socket.data.pid, answer);
        clearWhoamiTurnTimer(code);
        if (roundFinished) {
          await finishWhoamiRound(io, code);
        } else {
          broadcastWhoamiTurnUpdate(io, room, { type: 'answer' });
          scheduleWhoamiTurnTimer(io, code);
        }
      })
    );

    socket.on(
      'whoamiSubmitGuess',
      safe(socket, async (entityId) => {
        const code = socket.data.roomCode;
        if (!code) throw new Error('คุณยังไม่ได้อยู่ในห้อง');
        const { room, correct, points, finished } = gm.submitGuess(code, socket.data.pid, entityId);
        clearWhoamiTurnTimer(code);
        if (finished) {
          await finishWhoamiRound(io, code);
        } else {
          broadcastWhoamiTurnUpdate(io, room, { type: correct ? 'guess_correct' : 'guess_wrong', pid: socket.data.pid, points });
          scheduleWhoamiTurnTimer(io, code);
        }
      })
    );

    socket.on(
      'submitAnswer',
      safe(socket, async (choice) => {
        const code = socket.data.roomCode;
        if (!code) throw new Error('คุณยังไม่ได้อยู่ในห้อง');
        const { room, allAnswered } = gm.submitQuizAnswer(code, socket.data.pid, choice);
        io.to(code).emit('answerProgress', { answersIn: room.quizAnswers.size, totalPlayers: room.players.size });
        if (allAnswered) {
          await resolveAndBroadcastQuizQuestion(io, code);
        }
      })
    );

    socket.on(
      'submitClue',
      safe(socket, (clue) => {
        const code = socket.data.roomCode;
        if (!code) throw new Error('คุณยังไม่ได้อยู่ในห้อง');
        const { room, roundDone } = gm.submitClue(code, socket.data.pid, clue);
        if (roundDone) {
          clearClueTimer(code);
          io.to(code).emit('cluePhaseComplete', { clues: room.clues, players: room.playerList() });
        } else {
          io.to(code).emit('clueSubmitted', {
            clues: room.clues,
            currentTurnNickname: room.nicknameOf(room.turnOrder[room.currentTurnIndex]),
            currentTurnId: room.turnOrder[room.currentTurnIndex],
            clueRoundNumber: room.clueRoundsCompleted + 1,
            clueRoundsRequired: room.clueRoundsRequired,
          });
          scheduleClueTimer(io, code);
        }
      })
    );

    socket.on(
      'skipTurn',
      safe(socket, () => {
        const code = socket.data.roomCode;
        if (!code) throw new Error('คุณยังไม่ได้อยู่ในห้อง');
        const room = gm.getRoom(code);
        if (!room) throw new Error('ไม่พบห้องนี้');
        if (room.status !== 'clue') throw new Error('ยังไม่ถึงรอบให้คำใบ้');
        if (room.turnOrder[room.currentTurnIndex] !== socket.data.pid) throw new Error('ยังไม่ถึงตาคุณ');
        clearClueTimer(code);
        const result = gm.skipClueTurn(code, 'voluntary');
        broadcastClueSkipResult(io, code, result);
      })
    );

    socket.on(
      'submitVote',
      safe(socket, async (targetId) => {
        const code = socket.data.roomCode;
        if (!code) throw new Error('คุณยังไม่ได้อยู่ในห้อง');
        if (targetId === socket.data.pid) throw new Error('โหวตตัวเองไม่ได้');
        const { room, allVoted } = gm.submitVote(code, socket.data.pid, targetId);
        io.to(code).emit('voteProgress', { votesIn: room.votes.size, totalPlayers: room.turnOrder.length });
        if (allVoted) {
          await finishRound(io, code);
        }
      })
    );

    socket.on(
      'readyForNextRound',
      safe(socket, async () => {
        const code = socket.data.roomCode;
        if (!code) throw new Error('คุณยังไม่ได้อยู่ในห้อง');
        const { room, allReady } = gm.markReady(code, socket.data.pid);
        io.to(code).emit('readyProgress', { readyCount: room.readyPlayers.size, totalPlayers: room.players.size });
        if (allReady) {
          clearReadyTimer(code);
          await gm.continueToNextRound(code);
          if (room.mode === 'whoami') {
            sendPersonalizedWhoamiStart(io, room);
          } else {
            sendPersonalizedGameStart(io, room);
          }
        }
      })
    );

    socket.on(
      'playAgain',
      safe(socket, () => {
        const code = socket.data.roomCode;
        if (!code) throw new Error('คุณยังไม่ได้อยู่ในห้อง');
        const room = gm.getRoom(code);
        if (!room) throw new Error('ไม่พบห้องนี้');
        if (socket.data.pid !== room.hostId) throw new Error('เฉพาะหัวห้องเท่านั้นที่จบรอบนี้ได้');
        clearClueTimer(code);
        clearReadyTimer(code);
        clearQuestionTimer(code);
        clearQuestionRevealTimer(code);
        clearWhoamiTurnTimer(code);
        gm.backToLobby(code);
        io.to(code).emit('backToLobby', { players: room.playerList() });
      })
    );

    socket.on(
      'leaveRoom',
      safe(socket, async () => {
        const code = socket.data.roomCode;
        const pid = socket.data.pid;
        if (!code || !pid) return;
        clearDisconnectTimer(code, pid);
        socket.leave(code);
        socket.data.roomCode = null;
        const outcome = gm.removePlayer(code, pid);
        await applyRemovalOutcome(io, code, outcome);
      })
    );

    socket.on('disconnect', () => {
      const code = socket.data.roomCode;
      const pid = socket.data.pid;
      if (!code || !pid) return;
      const room = gm.markDisconnected(code, pid);
      if (!room) return;
      io.to(room.code).emit('playerListUpdate', { players: room.playerList() });
      io.to(room.code).emit('playerDisconnected', { nickname: room.nicknameOf(pid) });
      scheduleDisconnectTimer(io, code, pid);
    });
  });
};

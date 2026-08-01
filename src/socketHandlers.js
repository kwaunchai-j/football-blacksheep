const { GameManager, MIN_PLAYERS, CLUE_TURN_TIMEOUT_MS, READY_TIMEOUT_MS } = require('./gameManager');

const gm = new GameManager();
const clueTimers = new Map(); // roomCode -> Timeout
const readyTimers = new Map(); // roomCode -> Timeout

function safe(socket, fn) {
  return async (...args) => {
    try {
      await fn(...args);
    } catch (err) {
      socket.emit('gameError', { message: err.message || 'เกิดข้อผิดพลาด' });
    }
  };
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

async function handleClueTimeout(io, code) {
  clueTimers.delete(code);
  const result = gm.skipClueTurn(code);
  if (!result) return;
  const { room, roundDone, skippedNickname } = result;
  io.to(code).emit('clueTimedOut', { skippedNickname });
  if (roundDone) {
    io.to(code).emit('cluePhaseComplete', { clues: room.clues, players: room.playerList() });
  } else {
    io.to(code).emit('clueSubmitted', {
      clues: room.clues,
      currentTurnNickname: room.nicknameOf(room.turnOrder[room.currentTurnIndex]),
      clueRoundNumber: room.clueRoundsCompleted + 1,
      clueRoundsRequired: room.clueRoundsRequired,
    });
    scheduleClueTimer(io, code);
  }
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
  if (!room || room.status !== 'reveal') return;
  gm.backToLobby(code);
  io.to(code).emit('roundAborted', {
    message: 'มีผู้เล่นไม่กดพร้อมทันเวลา กลับสู่ห้องรอ',
  });
  broadcastPlayers(io, room);
}

function sendPersonalizedGameStart(io, room) {
  for (const id of room.turnOrder) {
    const word = id === room.blacksheepId ? room.entityPair.blacksheep_word : room.entityPair.majority_word;
    io.to(id).emit('gameStarted', {
      category: room.entityPair.category,
      yourWord: word,
      turnOrder: room.turnOrder.map((pid) => room.nicknameOf(pid)),
      currentTurnNickname: room.nicknameOf(room.turnOrder[room.currentTurnIndex]),
      isYourTurn: room.turnOrder[room.currentTurnIndex] === id,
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

module.exports = function registerSocketHandlers(io) {
  io.on('connection', (socket) => {
    socket.on(
      'createRoom',
      safe(socket, (nicknameRaw) => {
        const nickname = String(nicknameRaw || '').trim().slice(0, 20);
        if (!nickname) throw new Error('กรุณาใส่ชื่อเล่น');
        const room = gm.createRoom(socket.id, nickname);
        socket.join(room.code);
        socket.data.roomCode = room.code;
        socket.emit('roomCreated', { code: room.code, players: room.playerList(), isHost: true });
      })
    );

    socket.on(
      'joinRoom',
      safe(socket, ({ code, nickname } = {}) => {
        const trimmedNickname = String(nickname || '').trim().slice(0, 20);
        if (!trimmedNickname) throw new Error('กรุณาใส่ชื่อเล่น');
        const room = gm.joinRoom(code, socket.id, trimmedNickname);
        socket.join(room.code);
        socket.data.roomCode = room.code;
        socket.emit('roomJoined', { code: room.code, players: room.playerList(), isHost: socket.id === room.hostId });
        socket.to(room.code).emit('playerListUpdate', { players: room.playerList() });
      })
    );

    socket.on(
      'startRound',
      safe(socket, async () => {
        const code = socket.data.roomCode;
        if (!code) throw new Error('คุณยังไม่ได้อยู่ในห้อง');
        const room = gm.getRoom(code);
        if (!room) throw new Error('ไม่พบห้องนี้');
        if (socket.id !== room.hostId) throw new Error('เฉพาะหัวห้องเท่านั้นที่เริ่มเกมได้');
        await gm.startRound(code);
        sendPersonalizedGameStart(io, room);
      })
    );

    socket.on(
      'submitClue',
      safe(socket, (clue) => {
        const code = socket.data.roomCode;
        if (!code) throw new Error('คุณยังไม่ได้อยู่ในห้อง');
        const { room, roundDone } = gm.submitClue(code, socket.id, clue);
        if (roundDone) {
          clearClueTimer(code);
          io.to(code).emit('cluePhaseComplete', { clues: room.clues, players: room.playerList() });
        } else {
          io.to(code).emit('clueSubmitted', {
            clues: room.clues,
            currentTurnNickname: room.nicknameOf(room.turnOrder[room.currentTurnIndex]),
            clueRoundNumber: room.clueRoundsCompleted + 1,
            clueRoundsRequired: room.clueRoundsRequired,
          });
          scheduleClueTimer(io, code);
        }
      })
    );

    socket.on(
      'submitVote',
      safe(socket, async (targetId) => {
        const code = socket.data.roomCode;
        if (!code) throw new Error('คุณยังไม่ได้อยู่ในห้อง');
        if (targetId === socket.id) throw new Error('โหวตตัวเองไม่ได้');
        const { room, allVoted } = gm.submitVote(code, socket.id, targetId);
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
        const { room, allReady } = gm.markReady(code, socket.id);
        io.to(code).emit('readyProgress', { readyCount: room.readyPlayers.size, totalPlayers: room.players.size });
        if (allReady) {
          clearReadyTimer(code);
          await gm.continueToNextRound(code);
          sendPersonalizedGameStart(io, room);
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
        if (socket.id !== room.hostId) throw new Error('เฉพาะหัวห้องเท่านั้นที่จบรอบนี้ได้');
        clearClueTimer(code);
        clearReadyTimer(code);
        gm.backToLobby(code);
        io.to(code).emit('backToLobby', { players: room.playerList() });
      })
    );

    socket.on('disconnect', async () => {
      const code = socket.data.roomCode;
      const outcome = gm.removePlayer(socket.id);
      if (!outcome || !outcome.room) return;
      const { room, roundAborted, cluePhaseUpdate, cluePhaseJustEnded, votingNowComplete, readyNowComplete } = outcome;

      if (roundAborted) {
        clearClueTimer(code);
        clearReadyTimer(code);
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
        sendPersonalizedGameStart(io, room);
      }

      broadcastPlayers(io, room);
    });
  });
};

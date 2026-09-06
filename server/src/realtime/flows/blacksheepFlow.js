const { SERVER_EVENTS } = require('../events');
const { TIMER } = require('../timers');
const { clueTurnPayload, gameStartedPayload } = require('../payloads');
const { scheduleReadyTimer } = require('./readyFlow');
const { blacksheepMode } = require('../../game/modes');
const { READY_TIMEOUT_MS, CLUE_TURN_TIMEOUT_MS } = require('../../game/constants');

// เชื่อมกติกาโหมดแกะดำ (game/modes/blacksheepMode.js) เข้ากับการกระจายข้อมูลผ่าน socket + ตัวจับเวลา

function scheduleClueTimer(ctx, code) {
  ctx.timers.schedule(TIMER.CLUE, code, CLUE_TURN_TIMEOUT_MS, () => handleClueTimeout(ctx, code));
}

// คำของแต่ละคนไม่เหมือนกัน จึงต้องส่งแยกรายบุคคลแทนการ broadcast ทั้งห้อง
function broadcastRoundStart(ctx, room) {
  for (const pid of room.turnOrder) {
    const socketId = room.socketIdOf(pid);
    if (!socketId) continue; // หลุดการเชื่อมต่ออยู่ในช่วง grace period จะได้ข้อมูลตอน rejoin แทน
    ctx.io.to(socketId).emit(SERVER_EVENTS.GAME_STARTED, gameStartedPayload(room, pid));
  }
  scheduleClueTimer(ctx, room.code);
}

// หลังจบตาหนึ่ง: ถ้าครบรอบแล้วไปเฟสโหวต ถ้ายังก็ประกาศว่าถึงตาใครต่อพร้อมตั้งเวลาใหม่
function broadcastAfterClueTurn(ctx, room, roundDone) {
  if (roundDone) {
    ctx.timers.clear(TIMER.CLUE, room.code);
    ctx.io.to(room.code).emit(SERVER_EVENTS.CLUE_PHASE_COMPLETE, {
      clues: room.clues,
      players: room.playerList(),
    });
    return;
  }
  ctx.io.to(room.code).emit(SERVER_EVENTS.CLUE_SUBMITTED, clueTurnPayload(room));
  scheduleClueTimer(ctx, room.code);
}

// ใช้ร่วมกันระหว่างหมดเวลาอัตโนมัติและกดข้ามตาเอง เพราะ broadcast เหมือนกันทุกอย่าง
// ต่างแค่ข้อความ toast (ดู voluntary flag ที่ client)
function broadcastSkip(ctx, room, result) {
  if (!result) return;
  ctx.io.to(room.code).emit(SERVER_EVENTS.CLUE_TIMED_OUT, {
    skippedNickname: result.skippedNickname,
    voluntary: result.voluntary,
  });
  broadcastAfterClueTurn(ctx, room, result.roundDone);
}

function handleClueTimeout(ctx, code) {
  const room = ctx.rooms.getRoom(code);
  if (!room) return;
  broadcastSkip(ctx, room, blacksheepMode.skipTurn(room, 'timeout'));
}

// ปิดการโหวตแล้วประกาศผล — โหวตไม่ชี้ขาดจะกลับไปให้คำใบ้ต่อแทนการเฉลย
async function finishRound(ctx, code) {
  const room = ctx.rooms.requireRoom(code);
  const result = await blacksheepMode.resolveRound(room);

  if (result.inconclusive) {
    ctx.io.to(code).emit(SERVER_EVENTS.VOTING_INCONCLUSIVE, {
      voteCounts: result.voteCounts,
      clues: result.clues,
      clueRoundNumber: result.clueRoundNumber,
      clueRoundsRequired: result.clueRoundsRequired,
      currentTurnNickname: result.currentTurnNickname,
      currentTurnId: result.currentTurnId,
    });
    scheduleClueTimer(ctx, code);
    return;
  }

  ctx.io.to(code).emit(SERVER_EVENTS.ROUND_RESULT, {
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
  scheduleReadyTimer(ctx, code);
}

module.exports = {
  broadcastRoundStart,
  broadcastAfterClueTurn,
  broadcastSkip,
  scheduleClueTimer,
  finishRound,
};

const { SERVER_EVENTS } = require('../events');
const { TIMER } = require('../timers');
const blacksheepFlow = require('./blacksheepFlow');
const quizFlow = require('./quizFlow');
const whoamiFlow = require('./whoamiFlow');
const { clearReadyTimer } = require('./readyFlow');
const { MIN_PLAYERS, RECONNECT_GRACE_MS } = require('../../game/constants');

// flow ที่ใช้ร่วมกันทุกโหมด: เริ่มรอบ, กระจายรายชื่อผู้เล่น, และจัดการผลกระทบตอนมีคนออกจากห้อง

function broadcastPlayers(ctx, room) {
  ctx.io.to(room.code).emit(SERVER_EVENTS.PLAYER_LIST_UPDATE, { players: room.playerList() });
}

// เลือกวิธีเปิดรอบตามโหมดของห้อง (เรียกหลัง rooms.startRound / rooms.continueToNextRound สำเร็จแล้ว)
function broadcastRoundStart(ctx, room) {
  if (room.mode === 'quiz') return quizFlow.broadcastQuestion(ctx, room);
  if (room.mode === 'whoami') return whoamiFlow.broadcastRoundStart(ctx, room);
  return blacksheepFlow.broadcastRoundStart(ctx, room);
}

function scheduleDisconnectTimer(ctx, code, pid) {
  ctx.timers.schedule(TIMER.DISCONNECT, code, RECONNECT_GRACE_MS, () => finalizeDisconnect(ctx, code, pid), pid);
}

// เรียกเมื่อผู้เล่นหลุดการเชื่อมต่อเกิน RECONNECT_GRACE_MS โดยไม่กลับมาทัน — ตัดออกจากห้องจริง
async function finalizeDisconnect(ctx, code, pid) {
  await applyRemovalOutcome(ctx, code, ctx.rooms.removePlayer(code, pid));
}

// ใช้ร่วมกันระหว่างหลุดการเชื่อมต่อเกิน grace period และผู้เล่นกดออกเอง
// ทั้งสองทางเรียก rooms.removePlayer มาก่อนแล้ว ฟังก์ชันนี้แค่จัดการ side effect ที่ตามมาให้เหมือนกัน
async function applyRemovalOutcome(ctx, code, outcome) {
  if (!outcome) return;

  // ห้องถูกทิ้ง (outcome.room === null) ไม่มี side effect ฝั่ง DB อีกแล้ว:
  // - สถิติผูกกับบัญชี (user_id) guest จึงไม่เคยถูกเขียนลง DB ตั้งแต่แรก ไม่มีอะไรให้เก็บกวาด
  // - สร้างห้องไม่เสียเหรียญ (design.md RC-2 · เคาะ 2026-09-12) จึงไม่มีเหรียญให้คืนตอนทิ้งห้อง
  if (!outcome.room) return;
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
    ctx.timers.clearRoundTimers(code);
    ctx.io.to(code).emit(SERVER_EVENTS.ROUND_ABORTED, {
      message: `ผู้เล่นออกจากห้องจนเหลือน้อยกว่า ${MIN_PLAYERS} คน รอบนี้ถูกยกเลิก`,
    });
  } else if (cluePhaseUpdate) {
    blacksheepFlow.broadcastAfterClueTurn(ctx, room, false);
  } else if (cluePhaseJustEnded) {
    blacksheepFlow.broadcastAfterClueTurn(ctx, room, true);
  }

  if (votingNowComplete) {
    ctx.io.to(code).emit(SERVER_EVENTS.VOTE_PROGRESS, {
      votesIn: room.votes.size,
      totalPlayers: room.turnOrder.length,
    });
    await blacksheepFlow.finishRound(ctx, code);
  }

  if (readyNowComplete) {
    clearReadyTimer(ctx, code);
    await ctx.rooms.continueToNextRound(code);
    broadcastRoundStart(ctx, room);
  }

  if (quizQuestionNowComplete) {
    ctx.io.to(code).emit(SERVER_EVENTS.ANSWER_PROGRESS, {
      answersIn: room.quizAnswers.size,
      totalPlayers: room.playerCount(),
    });
    quizFlow.resolveAndBroadcastQuestion(ctx, code);
  }

  if (whoamiRoundFinished || whoamiTurnUpdated) {
    await whoamiFlow.broadcastAfterTurn(ctx, room, whoamiRoundFinished, { type: 'player_left' });
  }

  broadcastPlayers(ctx, room);
}

module.exports = {
  broadcastPlayers,
  broadcastRoundStart,
  scheduleDisconnectTimer,
  applyRemovalOutcome,
};

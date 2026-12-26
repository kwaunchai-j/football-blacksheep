const { SERVER_EVENTS } = require('../events');
const { TIMER } = require('../timers');
const { quizQuestionPayload } = require('../payloads');
const { quizMode } = require('../../game/modes');
const { ROOM_STATUS, QUIZ_QUESTION_TIMEOUT_MS, QUIZ_REVEAL_DISPLAY_MS } = require('../../game/constants');

// เชื่อมกติกาโหมดทายคำถาม (game/modes/quizMode.js) เข้ากับ socket + ตัวจับเวลาต่อข้อ

function broadcastQuestion(ctx, room) {
  ctx.io.to(room.code).emit(SERVER_EVENTS.QUIZ_QUESTION, quizQuestionPayload(room));
  ctx.timers.schedule(TIMER.QUIZ_QUESTION, room.code, QUIZ_QUESTION_TIMEOUT_MS, () =>
    handleQuestionTimeout(ctx, room.code)
  );
}

// ปิดรับคำตอบข้อปัจจุบัน (เรียกทั้งตอนหมดเวลา และตอนทุกคนตอบครบก่อนเวลา) แล้วส่งเฉลยให้ทุกคน
function resolveAndBroadcastQuestion(ctx, code) {
  const room = ctx.rooms.requireRoom(code);
  ctx.timers.clear(TIMER.QUIZ_QUESTION, code);
  ctx.io.to(code).emit(SERVER_EVENTS.QUIZ_QUESTION_REVEAL, quizMode.resolveQuestion(room));
  ctx.timers.schedule(TIMER.QUIZ_REVEAL, code, QUIZ_REVEAL_DISPLAY_MS, () => handleRevealTimeout(ctx, code));
}

function handleQuestionTimeout(ctx, code) {
  const room = ctx.rooms.getRoom(code);
  if (!room || room.status !== ROOM_STATUS.QUESTION) return;
  resolveAndBroadcastQuestion(ctx, code);
}

// โชว์เฉลยครบเวลาแล้ว ไปข้อถัดไปเองอัตโนมัติ (ไม่ต้องรอ host กด)
async function handleRevealTimeout(ctx, code) {
  const room = ctx.rooms.getRoom(code);
  if (!room || room.status !== ROOM_STATUS.QUESTION_REVEAL) return;
  const { finished } = quizMode.advanceQuestion(room);
  if (finished) {
    room.quizFinalStandings = quizMode.finalStandings(room);
    ctx.io.to(code).emit(SERVER_EVENTS.QUIZ_FINISHED, room.quizFinalStandings);
    await quizMode.persistOutcome(room);
    return;
  }
  broadcastQuestion(ctx, room);
}

module.exports = { broadcastQuestion, resolveAndBroadcastQuestion };

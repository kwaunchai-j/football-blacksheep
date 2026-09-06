const { CLIENT_EVENTS, SERVER_EVENTS } = require('../events');
const quizFlow = require('../flows/quizFlow');
const { quizMode } = require('../../game/modes');
const { safeHandler, requireSocketSession } = require('../socketContext');

// event เฉพาะโหมดทายคำถามฟุตบอล: ตอบคำถามข้อปัจจุบัน
function registerQuizHandlers(ctx, socket) {
  socket.on(
    CLIENT_EVENTS.SUBMIT_ANSWER,
    safeHandler(socket, (choice) => {
      const { code, pid } = requireSocketSession(socket);
      const room = ctx.rooms.requireRoom(code);
      const { allAnswered } = quizMode.submitAnswer(room, pid, choice);
      ctx.io.to(code).emit(SERVER_EVENTS.ANSWER_PROGRESS, {
        answersIn: room.quizAnswers.size,
        totalPlayers: room.playerCount(),
      });
      // ทุกคนตอบครบก่อนหมดเวลา ไม่ต้องรอให้ครบ 15 วิ
      if (allAnswered) quizFlow.resolveAndBroadcastQuestion(ctx, code);
    })
  );
}

module.exports = registerQuizHandlers;

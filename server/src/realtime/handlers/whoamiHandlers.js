const { CLIENT_EVENTS } = require('../events');
const whoamiFlow = require('../flows/whoamiFlow');
const { whoamiMode } = require('../../game/modes');
const { safeHandler, requireSocketSession } = require('../socketContext');

// event เฉพาะโหมดใครคือใคร: ถามคำถาม / ตอบคำถาม / ทายตัวตนของตัวเอง
function registerWhoamiHandlers(ctx, socket) {
  socket.on(
    CLIENT_EVENTS.WHOAMI_ASK_QUESTION,
    safeHandler(socket, async ({ targetId, question } = /** @type {{ targetId?: string, question?: string }} */ ({})) => {
      const { code, pid } = requireSocketSession(socket);
      const room = ctx.rooms.requireRoom(code);
      whoamiMode.askQuestion(room, pid, targetId, question);
      // ยังไม่เดินตา — รอคนถูกถามตอบก่อน แต่ตั้งเวลาใหม่เพื่อไม่ให้ค้างถ้าเขาเงียบ
      await whoamiFlow.broadcastAfterTurn(ctx, room, false, { type: 'question' });
    })
  );

  socket.on(
    CLIENT_EVENTS.WHOAMI_ANSWER_QUESTION,
    safeHandler(socket, async (answer) => {
      const { code, pid } = requireSocketSession(socket);
      const room = ctx.rooms.requireRoom(code);
      const { roundFinished } = whoamiMode.answerQuestion(room, pid, answer);
      await whoamiFlow.broadcastAfterTurn(ctx, room, roundFinished, { type: 'answer' });
    })
  );

  socket.on(
    CLIENT_EVENTS.WHOAMI_SUBMIT_GUESS,
    safeHandler(socket, async (entityId) => {
      const { code, pid } = requireSocketSession(socket);
      const room = ctx.rooms.requireRoom(code);
      const { correct, points, finished } = whoamiMode.submitGuess(room, pid, entityId);
      await whoamiFlow.broadcastAfterTurn(ctx, room, finished, {
        type: correct ? 'guess_correct' : 'guess_wrong',
        pid,
        points,
      });
    })
  );
}

module.exports = registerWhoamiHandlers;

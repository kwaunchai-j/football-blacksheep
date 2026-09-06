const { CLIENT_EVENTS, SERVER_EVENTS } = require('../events');
const blacksheepFlow = require('../flows/blacksheepFlow');
const { blacksheepMode } = require('../../game/modes');
const { safeHandler, requireSocketSession } = require('../socketContext');

// event เฉพาะโหมดแกะดำ: ให้คำใบ้ / ข้ามตาเอง / โหวต
function registerBlacksheepHandlers(ctx, socket) {
  socket.on(
    CLIENT_EVENTS.SUBMIT_CLUE,
    safeHandler(socket, (clue) => {
      const { code, pid } = requireSocketSession(socket);
      const room = ctx.rooms.requireRoom(code);
      const { roundDone } = blacksheepMode.submitClue(room, pid, clue);
      blacksheepFlow.broadcastAfterClueTurn(ctx, room, roundDone);
    })
  );

  socket.on(
    CLIENT_EVENTS.SKIP_TURN,
    safeHandler(socket, () => {
      const { code, pid } = requireSocketSession(socket);
      const room = ctx.rooms.requireRoom(code);
      blacksheepFlow.broadcastSkip(ctx, room, blacksheepMode.skipOwnTurn(room, pid));
    })
  );

  socket.on(
    CLIENT_EVENTS.SUBMIT_VOTE,
    safeHandler(socket, async (targetId) => {
      const { code, pid } = requireSocketSession(socket);
      const room = ctx.rooms.requireRoom(code);
      const { allVoted } = blacksheepMode.submitVote(room, pid, targetId);
      ctx.io.to(code).emit(SERVER_EVENTS.VOTE_PROGRESS, {
        votesIn: room.votes.size,
        totalPlayers: room.turnOrder.length,
      });
      if (allVoted) await blacksheepFlow.finishRound(ctx, code);
    })
  );
}

module.exports = registerBlacksheepHandlers;

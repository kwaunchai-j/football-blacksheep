const { CLIENT_EVENTS } = require('../events');
const whoamiFlow = require('../flows/whoamiFlow');
const { whoamiMode } = require('../../game/modes');
const { awardBetaFrames } = require('../../game/eventFrames');
const { safeHandler, requireSocketSession } = require('../socketContext');

// event เฉพาะโหมดใครคือใคร: ดูชื่อของตัวเอง / หัวห้องสุ่มรอบใหม่
function registerWhoamiHandlers(ctx, socket) {
  socket.on(
    CLIENT_EVENTS.WHOAMI_REVEAL_MINE,
    safeHandler(socket, async () => {
      const { code, pid } = requireSocketSession(socket);
      const room = ctx.rooms.requireRoom(code);
      const first = whoamiMode.revealMine(room, pid);
      whoamiFlow.broadcastUpdate(ctx, room);
      // เปิดดูแล้ว = เล่นจบสำหรับคนนี้ → กรอบ beta (RM-17) · แจกซ้ำไม่ได้อยู่แล้วที่ฐานข้อมูล
      if (first) await awardBetaFrames(room, [pid]);
    })
  );

  socket.on(
    CLIENT_EVENTS.WHOAMI_NEXT_ROUND,
    safeHandler(socket, async () => {
      const { code, pid } = requireSocketSession(socket);
      const played = ctx.rooms.requireRoom(code).whoamiRevealed.size > 0; // ไม่มีใครเปิดดูเลย = สุ่มใหม่เฉย ๆ ไม่นับว่าเล่นจบ
      const room = await ctx.rooms.restartRound(code, pid);
      whoamiFlow.broadcastRoundStart(ctx, room);
      if (played) await whoamiMode.persistOutcome(room);
    })
  );
}

module.exports = registerWhoamiHandlers;

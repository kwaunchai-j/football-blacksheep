const { SERVER_EVENTS } = require('../events');
const { TIMER } = require('../timers');
const { whoamiTurnPayload, whoamiSecretPayload } = require('../payloads');
const { scheduleReadyTimer } = require('./readyFlow');
const { whoamiMode } = require('../../game/modes');
const { READY_TIMEOUT_MS, WHOAMI_TURN_TIMEOUT_MS } = require('../../game/constants');

// เชื่อมกติกาโหมดใครคือใคร (game/modes/whoamiMode.js) เข้ากับ socket + ตัวจับเวลาต่อตา

function scheduleTurnTimer(ctx, code) {
  ctx.timers.schedule(TIMER.WHOAMI_TURN, code, WHOAMI_TURN_TIMEOUT_MS, () => handleTurnTimeout(ctx, code));
}

// ตัวตนของคนอื่นเป็นข้อมูลเฉพาะบุคคล (ห้ามให้เจ้าตัวเห็นของตัวเอง) จึงส่งแยกทีละ socket
function broadcastRoundStart(ctx, room) {
  const turnPayload = whoamiTurnPayload(room);
  for (const pid of room.whoamiTurnOrder) {
    const socketId = room.socketIdOf(pid);
    if (!socketId) continue; // หลุดการเชื่อมต่ออยู่ในช่วง grace period จะได้ข้อมูลตอน rejoin แทน
    ctx.io.to(socketId).emit(SERVER_EVENTS.WHOAMI_ROUND_STARTED, {
      ...whoamiSecretPayload(room, pid),
      ...turnPayload,
    });
  }
  scheduleTurnTimer(ctx, room.code);
}

function broadcastTurnUpdate(ctx, room, meta = {}) {
  ctx.io.to(room.code).emit(SERVER_EVENTS.WHOAMI_TURN_UPDATE, { ...whoamiTurnPayload(room), meta });
}

// หลังทุก action ที่ทำให้ตาเดินไปข้างหน้า: จบรอบก็ไปเฉลย ไม่จบก็ประกาศตาถัดไปพร้อมตั้งเวลาใหม่
async function broadcastAfterTurn(ctx, room, finished, meta) {
  ctx.timers.clear(TIMER.WHOAMI_TURN, room.code);
  if (finished) {
    await finishRound(ctx, room.code);
    return;
  }
  broadcastTurnUpdate(ctx, room, meta);
  scheduleTurnTimer(ctx, room.code);
}

async function handleTurnTimeout(ctx, code) {
  const room = ctx.rooms.getRoom(code);
  if (!room) return;
  const result = whoamiMode.skipTurn(room);
  if (!result) return;
  await broadcastAfterTurn(ctx, room, result.finished, { type: 'timeout' });
}

async function finishRound(ctx, code) {
  const room = ctx.rooms.requireRoom(code);
  const result = whoamiMode.resolveRound(room);
  ctx.io.to(code).emit(SERVER_EVENTS.WHOAMI_REVEAL, { ...result, readyTimeoutMs: READY_TIMEOUT_MS });
  await whoamiMode.persistOutcome(room);
  scheduleReadyTimer(ctx, code);
}

module.exports = { broadcastRoundStart, broadcastTurnUpdate, broadcastAfterTurn, finishRound };

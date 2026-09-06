const { SERVER_EVENTS } = require('../events');
const { TIMER } = require('../timers');
const { getMode } = require('../../game/modes');
const { READY_TIMEOUT_MS } = require('../../game/constants');

// เฟส "กดพร้อมเล่นรอบถัดไป" ใช้ร่วมกันระหว่างโหมดแกะดำและโหมดใครคือใคร
// ถ้ามีคนไม่กดจนหมดเวลา ให้เตะทั้งห้องกลับไปห้องรอ เพื่อไม่ให้ค้างอยู่หน้าเฉลยตลอดไป

function scheduleReadyTimer(ctx, code) {
  ctx.timers.schedule(TIMER.READY, code, READY_TIMEOUT_MS, () => handleReadyTimeout(ctx, code));
}

function clearReadyTimer(ctx, code) {
  ctx.timers.clear(TIMER.READY, code);
}

function handleReadyTimeout(ctx, code) {
  const room = ctx.rooms.getRoom(code);
  if (!room || room.status !== getMode(room.mode).REVEAL_STATUS) return;
  ctx.rooms.backToLobby(code);
  ctx.io.to(code).emit(SERVER_EVENTS.ROUND_ABORTED, { message: 'มีผู้เล่นไม่กดพร้อมทันเวลา กลับสู่ห้องรอ' });
  ctx.io.to(code).emit(SERVER_EVENTS.PLAYER_LIST_UPDATE, { players: room.playerList() });
}

module.exports = { scheduleReadyTimer, clearReadyTimer };

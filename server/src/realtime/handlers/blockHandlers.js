const { CLIENT_EVENTS, SERVER_EVENTS } = require('../events');
const { safeHandler, requireSocketSession, sanitizePid } = require('../socketContext');
const { GameError } = require('../../shared/errors');
const blockRepository = require('../../db/repositories/blockRepository');
const userRepository = require('../../db/repositories/userRepository');
const blockNotifier = require('../blockNotifier');
const logger = require('../../shared/logger');

// blockPlayer { targetId } (design.md BL-1) — targetId = pid ของคนในห้องเดียวกัน · server แปลเป็นบัญชีจากที่นั่งเอง
// client ส่งรหัสบัญชีมาไม่ได้ · guest บล็อกได้ · คนถูกบล็อกไม่ได้รับ event ใด
function registerBlockHandlers(ctx, socket) {
  socket.on(
    CLIENT_EVENTS.BLOCK_PLAYER,
    safeHandler(socket, async (payload) => {
      const { targetId } = payload !== null && typeof payload === 'object' ? payload : {};
      const user = await socket.data.userReady;
      const { code, pid } = requireSocketSession(socket);
      const room = ctx.rooms.requireRoom(code);
      const targetPid = sanitizePid(targetId);
      if (!targetPid || targetPid === pid) throw new GameError('เลือกผู้เล่นที่ต้องการบล็อก');
      const target = room.players.get(targetPid);
      if (!target) throw new GameError('ไม่พบผู้เล่นคนนี้ในห้อง');
      if (target.userId === null || target.userId === undefined) throw new GameError('บล็อกผู้เล่นคนนี้ไม่ได้');

      let blockedId;
      let changed = false;
      try {
        blockedId = (await userRepository.findCurrentAccount(target.userId))?.id; // ที่นั่งของ guest ที่รวมแล้ว = บัญชีปลายทาง (GA-14)
        if (blockedId !== undefined && String(blockedId) !== String(user.id)) changed = await blockRepository.add(user.id, blockedId);
      } catch (err) {
        logger.error('บันทึกการบล็อกไม่สำเร็จ:', err.message);
        throw new GameError('บล็อกไม่สำเร็จ ลองอีกครั้ง'); // ไม่ส่งข้อความ error ของฐานให้ผู้เล่น
      }
      if (blockedId === undefined) throw new GameError('บล็อกผู้เล่นคนนี้ไม่ได้');
      if (String(blockedId) === String(user.id)) throw new GameError('เลือกผู้เล่นที่ต้องการบล็อก');
      socket.emit(SERVER_EVENTS.PLAYER_BLOCKED, { targetId: targetPid });
      await blockNotifier.afterBlockChange(user.id, blockedId, { changed });
    })
  );
}

module.exports = registerBlockHandlers;
